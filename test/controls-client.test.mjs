import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import vm from 'node:vm'
import { renderClient } from '../scripts/build.mjs'

const desktopBridge = { protocolVersion: 1, deviceInfo() {} }
const fallbackTranslation = (text, params) => text.replace(/\{(\w+)\}/g, (match, key) => params && key in params ? String(params[key]) : match)
/**
 * The seat reports its mount decisions to its own diagnostics route, which is
 * fire-and-forget traffic: stubs that assert on control-route requests must not
 * record it, or the newest POST stops being the one under test.
 */
const isSeatDiag = (url) => typeof url === 'string' && url.endsWith('/seat-diag')

/**
 * Exercise controls and the advanced model selector in the shipped renderer.
 */
const bundle = (() => {
  const fixture = mkdtempSync(join(tmpdir(), 'dshus-client-bundle-'))
  try {
    cpSync(new URL('../src', import.meta.url), join(fixture, 'src'), { recursive: true })
    cpSync(new URL('../package.json', import.meta.url), join(fixture, 'package.json'))
    mkdirSync(join(fixture, 'scripts'))
    cpSync(new URL('../scripts/build.mjs', import.meta.url), join(fixture, 'scripts', 'build.mjs'))
    execFileSync(process.execPath, [join(fixture, 'scripts', 'build.mjs')], { cwd: fixture, stdio: 'pipe' })
    return readFileSync(join(fixture, 'lib', 'client.js'), 'utf8')
  } finally {
    const resolvedFixture = resolve(fixture)
    assert.equal(dirname(resolvedFixture), resolve(tmpdir()))
    assert.ok(basename(resolvedFixture).startsWith('dshus-client-bundle-'))
    rmSync(resolvedFixture, { recursive: true, force: true })
  }
})()

function walk(node, predicate) {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = walk(child, predicate)
      if (found) return found
    }
    return null
  }
  if (!node || typeof node !== 'object') return null
  if (predicate(node)) return node
  return walk(node.props && node.props.children, predicate)
}

function walkAll(node, predicate, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) walkAll(child, predicate, found)
  } else if (node && typeof node === 'object') {
    if (predicate(node)) found.push(node)
    walkAll(node.props && node.props.children, predicate, found)
  }
  return found
}

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return node && node.props ? textOf(node.props.children) : ''
}

test('control page confirms automatic billing, persists visibility and validates templates before activation', async () => {
  let plugin, section, hookIndex = 0, hooks, effects = []
  const stores = new Map(), requests = []
  let settings = { autoQuota: false, intervalMinutes: 60, modelReasoning: true, customQueries: [] }
  const template = { url: 'https://api.deepseek.com/user/balance', method: 'GET', auth: 'provider', response: { rows: 'balance_infos', metrics: [{ label: '余额', kind: 'amount', remaining: 'total_balance', currency: 'CNY' }] } }
  const gatewayTemplate = { url: 'http://127.0.0.1:9000/balance', method: 'GET', auth: 'provider', response: { metrics: [{ label: '余额', kind: 'amount', remaining: 'data.balance' }] } }
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
    useState(initial) { const index = hookIndex++, current = hooks; if (!(index in current)) current[index] = initial; return [current[index], (value) => { current[index] = typeof value === 'function' ? value(current[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(callback) { effects.push(callback) },
  }
  const context = {
    window: { dshDesktop: desktopBridge, localStorage: { getItem: () => null }, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } } },
    document: { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
    console, URLSearchParams, setInterval: () => 0, clearInterval() {},
    fetch: async (url, options) => {
      if (isSeatDiag(url)) return { ok: true, json: async () => ({ ok: true }) }
      requests.push({ url, options })
      let body
      if (url.endsWith('/controls')) {
        if (options.method === 'POST') {
          const patch = JSON.parse(options.body)
          if (patch.action === 'save-query') settings.customQueries = settings.customQueries.filter((query) => query.provider !== patch.provider).concat({ provider: patch.provider, template: patch.template })
          else if (patch.action === 'remove-query') settings.customQueries = settings.customQueries.filter((query) => query.provider !== patch.provider)
          else for (const key of ['autoQuota', 'intervalMinutes', 'modelReasoning']) if (key in patch) settings[key] = patch[key]
        }
        body = { ok: true, settings: structuredClone(settings) }
      } else if (url.endsWith('/quota-providers')) body = { ok: true, providers: [
        { provider: 'deepseek', name: 'DeepSeek', template, hasBuiltinQuery: true },
        { provider: 'gateway', name: '本地网关', template: gatewayTemplate, hasBuiltinQuery: false },
        { provider: 'workbuddy', name: 'WorkBuddy', queryType: 'adapter', source: 'workbuddy', template: null, hasBuiltinQuery: true, description: '使用已启用的 WorkBuddy Connect 插件读取积分。' },
      ] }
      else if (url.endsWith('/quota-test')) body = { ok: true, testId: 'success', quota: { name: 'DeepSeek', metrics: [{ label: '余额', kind: 'amount', remaining: 3.5, currency: 'CNY' }] } }
      else if (url.endsWith('/workbuddy?fresh=1')) body = { ok: true, available: true, status: 'signed-in', credits: { total: 8 } }
      else body = { ok: true, totals: null, byDay: [], byHour: [], byModel: [] }
      return { ok: true, json: async () => body }
    },
  }
  vm.runInNewContext(bundle, context)
  plugin.apply({ get: () => ({ inject: (_name, callback) => callback(), register: (meta, render) => { if (meta.name === 'settings.section') section = render({}); return () => {} } }), effect: (callback) => callback() })
  const render = (type, props) => { hooks = stores.get(type) || []; stores.set(type, hooks); hookIndex = 0; effects = []; return type(props) }
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  let page = render(section.type, section.props)
  assert.match(textOf(page), /用量统计/)
  effects.forEach(effect => effect()) // Load controls without querying any account.
  await settle()
  page = render(section.type, section.props)
  const controlElement = () => walk(render(section.type, { ...section.props, embedded: true }), (node) => node.type?.name === 'ControlsPanel')
  const renderControl = () => { const element = controlElement(); return render(element.type, element.props) }
  let panel = renderControl()
  effects[0]()
  await settle()
  panel = renderControl()
  const auto = walk(panel, (node) => node.props?.role === 'switch' && node.props['aria-label'] === '自动获取剩余余额')
  assert.equal(auto.props['aria-checked'], false)
  assert.equal(walk(panel, node => node.props?.id === 'dshus-auto-interval'), null, 'the interval is hidden while automatic balance refresh is off')
  assert.doesNotMatch(textOf(panel), /当前设置：|下次获取：/)
  auto.props.onClick()
  panel = renderControl()
  assert.match(textOf(panel), /可能会消耗少量余额/)
  assert.equal(requests.filter((request) => request.options.method === 'POST').length, 0)
  walk(panel, (node) => node.type === 'button' && textOf(node) === '取消').props.onClick()
  assert.equal(walk(renderControl(), (node) => node.props?.['aria-label'] === '自动查询费用提醒'), null)
  walk(renderControl(), (node) => node.props?.['aria-label'] === '自动获取剩余余额').props.onClick()
  walk(renderControl(), (node) => node.type === 'button' && textOf(node) === '确认开启').props.onClick()
  await settle()
  assert.equal(settings.autoQuota, true)
  assert.equal(JSON.parse(requests.find((request) => request.options.method === 'POST').options.body).acknowledgeCost, true)
  panel = renderControl()
  const interval = walk(panel, (node) => node.props?.id === 'dshus-auto-interval')
  assert.deepEqual(Array.from(interval.props.options, (option) => option.name), ['10 分钟', '1 小时', '5 小时', '每天'])
  interval.props.onChange(300)
  await settle()
  assert.equal(settings.intervalMinutes, 300)
  panel = renderControl()
  // The explanatory小字 are gone from the 控制 tab, so the dropdown itself has to
  // carry the state: the chosen value is the one the user reads back.
  const settledInterval = walk(panel, (node) => node.props?.id === 'dshus-auto-interval')
  assert.equal(settledInterval.props.value, 300, 'the dropdown reflects the saved interval')
  assert.equal(
    settledInterval.props.options.find((option) => option.value === 300).name,
    '5 小时',
    'the selected option spells the interval out in words',
  )
  walk(panel, node => node.props?.['aria-label'] === '自动获取剩余余额').props.onClick()
  await settle()
  assert.equal(walk(renderControl(), node => node.props?.id === 'dshus-auto-interval'), null)
  assert.equal(settings.intervalMinutes, 300, 'hiding the interval preserves the saved selection')
  panel = renderControl()
  const renderPicker = () => { const element = walk(renderControl(), (node) => node.type?.name === 'ProviderPicker'); return render(element.type, element.props) }
  const providerOptionsOf = () => {
    let picker = renderPicker()
    const trigger = walk(picker, (node) => node.props?.role === 'combobox')
    if (!trigger.props['aria-expanded']) { trigger.props.onClick(); picker = renderPicker() }
    return walkAll(picker, (node) => node.props?.role === 'option')
  }
  const optionFor = (id) => providerOptionsOf().find((option) => option.props['data-value'] === id)
  const choose = (id) => optionFor(id).props.onClick({ stopPropagation() {} })
  const hasDot = (option) => !!walk(option, (node) => node.props?.className === 'dshus-provider-dot')
  choose('deepseek')
  panel = renderControl()
  // Each provider has one label, including when its display name equals its ID.
  const providerOptions = providerOptionsOf()
  assert.ok(providerOptions.length > 1, 'the provider select must list providers')
  for (const option of providerOptions) {
    const label = textOf(option)
    if (!label) continue // the "choose a provider" placeholder is intentionally blank-valued
    if (label === '选择已有供应商' || label === '正在加载供应商…') continue
    assert.doesNotMatch(label, /·/, 'the provider option must not repeat name and id: ' + label)
  }
  const selectedLabel = providerOptions.find((option) => option.props['data-value'] === 'deepseek')
  assert.ok(selectedLabel, 'the configured provider must be offered')
  assert.equal(textOf(selectedLabel).trim(), 'DeepSeek', 'the provider label has no emoji or repeated id')
  assert.equal(hasDot(selectedLabel), true, 'the built-in query has a separate status dot')
  assert.equal(selectedLabel.props.children[1].props.className, 'dshus-provider-dot', 'the dot follows the name at the end of the row')
  assert.equal(selectedLabel.props['data-dshus-tip'], '内置供应商查询')
  assert.equal(hasDot(providerOptions.find((option) => option.props['data-value'] === 'gateway')), false, 'a generic template is not marked as an existing query')
  assert.match(walk(panel, (node) => node.type === 'textarea').props.value, /api.deepseek.com/)
  assert.equal(walk(panel, (node) => node.type === 'button' && textOf(node) === '确认并显示').props.disabled, true)
  walk(panel, (node) => node.type === 'button' && textOf(node) === '测试查询').props.onClick()
  await settle()
  panel = renderControl()
  assert.match(textOf(panel), /测试成功.*DeepSeek.*¥3.5/s)
  assert.equal(walk(panel, (node) => node.type === 'button' && textOf(node) === '确认并显示').props.disabled, false)
  walk(panel, (node) => node.type === 'textarea').props.onChange({ target: { value: '{broken' } })
  panel = renderControl()
  assert.equal(walk(panel, (node) => node.type === 'button' && textOf(node) === '确认并显示').props.disabled, true)
  walk(panel, (node) => node.type === 'button' && textOf(node) === '测试查询').props.onClick()
  panel = renderControl()
  assert.match(textOf(panel), /模板不是有效 JSON/)
  // The failure must be reported inside the query module, not at the top of the
  // page, so it stays next to the controls that produced it while scrolling.
  const queryModule = walk(panel, (node) => node.props?.['aria-labelledby'] === 'dshus-control-query-heading')
  assert.ok(queryModule, 'the query module must be rendered')
  const alertInside = walkAll(queryModule, (node) => node.props && node.props.className === 'dshus-error')
  assert.equal(alertInside.length, 1, 'the query error belongs inside the query module')
  assert.match(textOf(alertInside[0]), /模板不是有效 JSON/)
  // And nowhere else: a query failure must not also appear above the modules.
  const allAlerts = walkAll(panel, (node) => node.props && node.props.className === 'dshus-error')
  assert.equal(allAlerts.length, 1, 'the query error must be rendered once, inside the module')
  assert.equal(textOf(allAlerts[0]), textOf(alertInside[0]))
  panel = renderControl()
  walk(panel, (node) => node.type === 'button' && textOf(node) === '重置模板').props.onClick()
  const customTemplate = structuredClone(template)
  customTemplate.response.metrics[0].label = '我的余额'
  walk(renderControl(), (node) => node.type === 'textarea').props.onChange({ target: { value: JSON.stringify(customTemplate, null, 2) } })
  walk(renderControl(), (node) => node.type === 'button' && textOf(node) === '测试查询').props.onClick()
  await settle()
  walk(renderControl(), (node) => node.type === 'button' && textOf(node) === '确认并显示').props.onClick()
  await settle()
  assert.equal(settings.customQueries[0].provider, 'deepseek')
  assert.match(textOf(renderControl()), /已启用的自定义查询/)
  assert.equal(walk(renderControl(), node => node.props?.id === 'dshus-saved-queries-dialog'), null, 'enabled queries start collapsed')
  const editor = () => walk(renderControl(), (node) => node.type === 'textarea')
  assert.equal(optionFor('deepseek').props['data-dshus-tip'], '已保存自定义查询')
  choose('gateway')
  assert.deepEqual(JSON.parse(editor().props.value), gatewayTemplate)
  choose('deepseek')
  assert.deepEqual(JSON.parse(editor().props.value), customTemplate, 'saved code takes priority over the built-in query')
  choose('gateway')
  const customGateway = { ...gatewayTemplate, url: 'http://127.0.0.1:9000/quota' }
  editor().props.onChange({ target: { value: JSON.stringify(customGateway, null, 2) } })
  assert.equal(hasDot(optionFor('gateway')), false, 'an unsaved draft has no marker')
  walk(renderControl(), (node) => node.type === 'button' && textOf(node) === '测试查询').props.onClick()
  await settle()
  walk(renderControl(), (node) => node.type === 'button' && textOf(node) === '确认并显示').props.onClick()
  await settle()
  assert.equal(hasDot(optionFor('gateway')), true, 'saving adds the marker immediately')
  choose('deepseek')
  choose('gateway')
  assert.deepEqual(JSON.parse(editor().props.value), customGateway)
  walk(renderControl(), node => node.props?.id === 'dshus-query-dialog').props.onClose()
  assert.equal(editor(), null, 'closing the editor removes it from the control grid')
  walk(renderControl(), node => node.props?.id === 'dshus-saved-queries-toggle').props.onClick()
  const remove = (id) => walk(walk(renderControl(), (node) => node.props?.className === 'dshus-saved-query' && node.props.key === id), (node) => node.type === 'button' && textOf(node) === '移除').props.onClick()
  remove('gateway')
  await settle()
  assert.equal(hasDot(optionFor('gateway')), false, 'removing the only existing query clears the marker')
  remove('deepseek')
  await settle()
  assert.equal(hasDot(optionFor('deepseek')), true, 'the built-in query stays marked after removing an override')
  assert.equal(optionFor('deepseek').props['data-dshus-tip'], '内置供应商查询')
  choose('deepseek')
  assert.deepEqual(JSON.parse(editor().props.value), template)
  choose('workbuddy')
  assert.equal(hasDot(optionFor('workbuddy')), true)
  assert.equal(optionFor('workbuddy').props['data-dshus-tip'], '内置扩展查询')
  panel = renderControl()
  // The adapter row is identified by its query action and picker status dot.
  assert.doesNotMatch(textOf(panel), /WorkBuddy Connect.*读取积分/, 'provider prose is not repeated under the picker')
  assert.equal(editor(), null, 'local adapters have a direct query action, with no pretend HTTP template')
  const before = requests.filter((request) => request.url.endsWith('/workbuddy?fresh=1')).length
  walk(panel, (node) => node.type === 'button' && textOf(node) === '查询配额').props.onClick()
  await settle()
  assert.equal(requests.filter((request) => request.url.endsWith('/workbuddy?fresh=1')).length, before + 1)
  assert.match(textOf(renderControl()), /查询已更新/)
  assert.equal(settings.customQueries.length, 0, 'querying an adapter must not save a custom HTTP query')
})

/**
 * Remove comments while preserving string-literal contents, so the token scan
 * below sees real style declarations only. Documentation legitimately names
 * tokens the client must NOT reference (e.g. the host-only
 * `--dsw-alias-menu-group-header-fill`, which the installed theme does not
 * declare); scanning raw prose would flag those warnings as usage.
 */
function stripJsComments(text) {
  let out = ''
  let i = 0
  let quote = null
  while (i < text.length) {
    const ch = text[i]
    const next = text[i + 1]
    if (quote) {
      out += ch
      if (ch === '\\') { out += next === undefined ? '' : next; i += 2; continue }
      if (ch === quote) quote = null
      i++
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; out += ch; i++; continue }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 2
      out += ' '
      continue
    }
    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
      out += ' '
      continue
    }
    out += ch
    i++
  }
  return out
}

test('control panel fields and switches follow the theme background', () => {
  const source = renderClient()
  // Inputs and textareas must resolve a themed surface, not a hard white one.
  assert.match(source, /\.dshus-field \{[^}]*background: var\(--dsw-alias-bg-layer-2/)
  assert.match(source, /\.dshus-dropdown-menu \{[^}]*background: var\(--dsw-alias-bg-layer-2/)
  // The native popup must be allowed to follow the active scheme.
  assert.match(source, /\.dshus-field \{[^}]*color-scheme: inherit/)
})

test('control rows use concise labels and theme the interval selector', () => {
  const source = renderClient()
  const rule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = source.match(new RegExp(escaped + '[^{}]*\\{([^}]*)\\}'))
    assert.ok(m, 'missing rule for ' + selector)
    return m[1]
  }

  // Setting rows render labels without a second help paragraph.
  const settingsModule = source.slice(source.indexOf('自动获取剩余余额'), source.indexOf('配额查询'))
  assert.doesNotMatch(settingsModule, /dshus-setting-help/, 'the 控制 rows carry no explanatory小字')
  for (const gone of ['默认关闭。配额页读取缓存', '每天为每 24 小时', '在用量页显示模型分布图', '用宽轨道滑条替换输入框']) {
    assert.ok(!source.includes(gone), 'removed help text must not come back: ' + gone)
  }

  // The interval control is a custom dropdown, not a restyled UA widget.
  const trigger = rule('.dshus-dropdown-trigger')
  assert.match(trigger, /display:\s*flex/)
  assert.match(trigger, /min-height:\s*34px/)
  assert.match(rule('.dshus-dropdown-inline'), /width:\s*auto/)
  // The list floats above the page with rounded corners and a soft shadow.
  assert.match(rule('.dshus-dropdown-menu'), /position:\s*absolute/)
  assert.match(rule('.dshus-dropdown-menu'), /border-radius:\s*12px/)
  assert.match(rule('.dshus-dropdown-option[aria-selected="true"]'), /font-weight:\s*600/)
  // Disabled swaps to a normal cursor rather than dimming a button.
  assert.match(rule('.dshus-dropdown-trigger:disabled'), /cursor:\s*default/)
  // The chevron flips while the list is open.
  assert.match(rule('.dshus-dropdown-trigger[aria-expanded="true"] .dshus-dropdown-chevron'), /rotate\(180deg\)/)
  // No native select is left in the renderer.
  assert.ok(!source.includes('.dshus-select'), 'native select styling must be gone')
  assert.match(rule('.dshus-query-select'), /min-height:\s*34px/)
})

test('the template editor offers a copyable AI prompt and keeps the cost warning last', async () => {
  const source = renderClient()
  const start = source.indexOf('function buildTemplatePrompt(')
  const end = source.indexOf('function ControlDialog(', start)
  assert.ok(start >= 0 && end > start, 'the prompt builder must exist')
  const buildTemplatePrompt = new Function('t', source.slice(start, end) + '; return buildTemplatePrompt')(fallbackTranslation)

  // The prompt has to describe the schema the host actually validates, or the
  // assistant produces a template that the 测试查询 button then rejects.
  const prompt = buildTemplatePrompt({ provider: 'sapi', name: 'SAPI', template: { url: 'https://sapi.nyro.lol/v1/balance', method: 'GET', auth: 'provider' } })
  for (const field of ['url', 'method', 'auth', 'headers', 'body', 'response.rows', 'response.metrics', 'label', 'kind', 'remaining', 'usedPercent', 'remainingPercent', 'currency']) {
    assert.match(prompt, new RegExp(field.replace('.', '\\.')), 'the prompt must document ' + field)
  }
  assert.match(prompt, /SAPI/, 'the prompt names the provider in view')
  assert.match(prompt, /sapi\.nyro\.lol/, 'an existing template is carried into the prompt so the assistant can correct it')
  assert.match(prompt, /只输出一个 JSON 对象/, 'the prompt constrains the reply to a paste-ready object')
  // Search first: the user must not be treated as the default source of the API
  // details. Asking is allowed only as the fallback.
  assert.match(prompt, /请先自己联网搜索「SAPI」/, 'the assistant is told to look the provider up itself')
  assert.match(prompt, /不要一上来就找我要资料/, 'the prompt rules out defaulting to a question')
  assert.match(prompt, /只有在确实查不到/, 'asking is kept as an explicit fallback')
  assert.ok(!/如需接口文档，可参考我提供/.test(prompt), 'the old passive "give me the docs" line must be gone')
  // Method guidance precedes the current-state block, so the assistant reads the
  // search instruction before it sees the provider details.
  assert.ok(prompt.indexOf('请先自己联网搜索') < prompt.indexOf('【当前情况】'), 'search guidance comes before the provider block')
  // With no template loaded the prompt still stands on its own.
  const bare = buildTemplatePrompt({ provider: 'x', name: 'X', template: null })
  assert.match(bare, /从零编写/)
  assert.doesNotMatch(bare, /现有模板/)
  assert.match(bare, /请先自己联网搜索「X」/, 'the search-first rule survives the no-template case')

  // The warning must sit after the buttons, since those are what spend balance.
  // Scope to the template block: both labels appear elsewhere in the file first.
  const templateStart = source.indexOf('dshus-query-template')
  const block = source.slice(templateStart, source.indexOf('已启用的自定义查询', templateStart))
  const testButton = block.indexOf("'测试查询'")
  const confirmButton = block.indexOf("'确认并显示'")
  const costNote = block.indexOf('dshus-cost-note')
  assert.ok(testButton >= 0 && confirmButton >= 0, 'both action buttons live in the template block')
  assert.ok(costNote > testButton && costNote > confirmButton, 'the cost warning follows both action buttons')
  assert.match(block, /测试会发起一次请求，可能消耗少量余额/)
  // The old prose block is gone for good: the schema is documented in the prompt.
  assert.ok(!source.includes('dshus-query-help'), 'the inline schema paragraph is replaced by the prompt')
  assert.ok(!source.includes('url 为查询地址'))

  // The prompt body must be selectable and must not be clipped, so it can be
  // copied by hand whenever the clipboard API is unavailable.
  const rule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = source.match(new RegExp(escaped + '[^{}]*\\{([^}]*)\\}'))
    assert.ok(m, 'missing rule for ' + selector)
    return m[1]
  }
  assert.match(rule('.dshus-prompt-body'), /user-select:\s*text/)
  assert.match(rule('.dshus-prompt-body'), /overflow:\s*auto/)
  assert.match(rule('.dshus-prompt-body'), /white-space:\s*pre-wrap/)
})

test('the saved model seat switch takes effect at startup without opening settings', async () => {
  for (const scenario of [
    { cached: null, host: true, immediate: false, settled: true },
    { cached: '1', host: false, immediate: true, settled: false },
    { cached: null, host: true, immediate: false, settled: false, retry: true },
  ]) {
    let plugin, resolveControls
    let modelsReady = !scenario.retry
    const scheduled = []
    const cache = new Map()
    if (scenario.cached !== null) cache.set('dsh-usage-stats-advanced-model-select', scenario.cached)
    const localStorage = { getItem: (key) => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) }
    const styles = new Map(), entries = []
    const slots = {
      inject: (_name, callback) => { callback(); return () => {} },
      register: (meta) => {
        entries.push(meta)
        return () => { const at = entries.indexOf(meta); if (at >= 0) entries.splice(at, 1) }
      },
    }
    const controls = new Promise((resolve) => { resolveControls = resolve })
    vm.runInNewContext(bundle, {
      window: { dshDesktop: desktopBridge, localStorage, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => ({ createElement() {} })) } } },
      localStorage,
      document: {
        getElementById: (id) => styles.get(id) || null,
        createElement: () => ({ dataset: {}, remove() { styles.delete(this.id) } }),
        head: { appendChild(style) { styles.set(style.id, style) } },
      },
      console: { warn() {} }, URLSearchParams,
      fetch: () => controls,
    })
    const ctx = {
      get: (name) => name === 'slots' ? slots : name === 'modelDirectories' ? (modelsReady ? { directoryFor: () => ({}) } : undefined) : name === 'sessions' ? { subagentAddress: () => undefined } : undefined,
      effect: (callback) => callback(),
      timeout: (callback) => { scheduled.push(callback); return () => {} },
      // Stand in for the seat's scoped fiber: its callback sees the same
      // services, so registration can be observed synchronously.
      inject: (_deps, callback) => { callback(ctx); return { dispose() {} } },
    }
    plugin.apply(ctx)
    const seatCount = () => entries.filter((entry) => entry.name === 'conversation.input.model').length
    assert.equal(seatCount(), Number(scenario.immediate), 'cached true mounts before the controls request settles')
    resolveControls({ ok: true, json: async () => ({ ok: true, settings: { advancedModelSelect: scenario.host } }) })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(seatCount(), Number(scenario.settled), 'the host setting corrects the startup hint without visiting settings')
    if (scenario.retry) {
      modelsReady = true
      assert.equal(scheduled.length, 1, 'the seat retries while the official model service is starting')
      scheduled.shift()()
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal(seatCount(), 1, 'the seat mounts when the model service becomes available')
    }
    assert.equal(cache.get('dsh-usage-stats-advanced-model-select'), scenario.host ? '1' : '0')
  }
})

test('the 高级模型选择器 switch preserves saved preferences and releases the slot when disabled', async () => {
  let plugin, hooks, hookIndex = 0, effects = []
  const stores = new Map(), requests = [], styles = new Map()
  let settings = { autoQuota: false, intervalMinutes: 60, showModelDetails: true, advancedModelSelect: false, modelSeatColor: 'blue', customQueries: [] }
  // A slot host honest enough to prove shadowing: entries are stored per slot
  // name and the returned disposer really removes them, so the test can observe
  // the seat appearing and disappearing as the switch flips.
  const seatEntries = []
  const slots = {
    inject: (_name, callback) => { callback(); return () => {} },
    register: (meta, render) => {
      seatEntries.push({ meta, render })
      return () => { const index = seatEntries.findIndex((entry) => entry.meta === meta); if (index >= 0) seatEntries.splice(index, 1) }
    },
  }
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
    useState(initial) { const index = hookIndex++, current = hooks; if (!(index in current)) current[index] = initial; return [current[index], (value) => { current[index] = typeof value === 'function' ? value(current[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(callback) { effects.push(callback) },
  }
  const directory = { store: {}, load: async () => {}, select: async () => {} }
  // A real session resolves to undefined; a subagent session resolves to its
  // parent address, which is what makes the official selector hide the seat.
  const parentSession = 'subagent-session'
  const pageDataset = {}
  vm.runInNewContext(bundle, { setInterval: () => 0, clearInterval() {},
    window: { dshDesktop: desktopBridge, localStorage: { getItem: () => null, setItem() {} }, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } } },
    document: {
      documentElement: { dataset: pageDataset },
      getElementById: (id) => styles.get(id) || null,
      createElement: () => ({ dataset: {}, remove() { styles.delete(this.id) } }),
      head: { appendChild(style) { styles.set(style.id, style) } },
    },
    console, URLSearchParams,
    fetch: async (url, options = {}) => {
      if (isSeatDiag(url)) return { ok: true, json: async () => ({ ok: true }) }
      requests.push({ url, options })
      if (url.endsWith('/controls')) {
        if (options.method === 'POST') {
          const patch = JSON.parse(options.body)
          for (const key of ['autoQuota', 'intervalMinutes', 'showModelDetails', 'advancedModelSelect', 'modelSeatColor']) if (key in patch) settings[key] = patch[key]
        }
        return { ok: true, json: async () => ({ ok: true, settings: structuredClone(settings) }) }
      }
      if (url.includes('/model-metadata')) {
        return { ok: true, json: async () => ({ ok: true, models: modelMetadata || {} }) }
      }
      return { ok: true, json: async () => ({ ok: true, totals: null, byDay: [], byHour: [], byModel: [] }) }
    },
  })
  const ctx = {
    get: (name) => (name === 'slots' ? slots : name === 'modelDirectories' ? { directoryFor: () => directory } : name === 'sessions' ? { subagentAddress: (sessionId) => (sessionId === parentSession ? 'session-root' : undefined) } : undefined),
    effect: (callback) => { const cleanup = callback(); effects.push(cleanup); return cleanup },
    timeout: (fn, ms) => setTimeout(fn, ms),
  }
  ctx.inject = (_deps, callback) => { callback(ctx); return { dispose() {} } }
  plugin.apply(ctx)
  const seatOf = () => seatEntries.filter((entry) => entry.meta.name === 'conversation.input.model')
  assert.equal(seatOf().length, 0, 'the seat must wait for the saved host preference')

  const render = (type, props) => { hooks = stores.get(type) || []; stores.set(type, hooks); hookIndex = 0; effects = []; return type(props) }
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  const section = seatEntries.find((entry) => entry.meta.name === 'settings.section')
  assert.ok(section, 'the settings section must still register through the same slot host')
  const sectionProps = section.render({})
  let page = render(sectionProps.type, { ...sectionProps.props, embedded: true })
  effects[1]() // The controls effect loads saved settings for the embedded panel.
  await settle()
  page = render(sectionProps.type, { ...sectionProps.props, embedded: true })
  assert.equal(seatOf().length, 0, 'loading controls with the switch off must not register the seat')
  const switchOf = (node) => walk(node, (child) => child.props?.role === 'switch' && child.props['aria-label'] === '高级模型选择器')
  const controlElement = () => walk(render(sectionProps.type, { ...sectionProps.props, embedded: true }), (node) => node.type?.name === 'ControlsPanel')
  const renderControl = () => { const element = controlElement(); return render(element.type, element.props) }
  let panel = renderControl()
  const swatchesOf = (node) => walkAll(node, (child) => child.type === 'button' && child.props?.className === 'dshus-seat-color')
  assert.match(textOf(panel), /高级模型选择器/, 'the switch must be reachable from the 控制 tab')
  assert.equal(switchOf(panel).props['aria-checked'], false, 'the switch reads the host value and starts off')
  assert.equal(swatchesOf(panel).length, 0, 'the palette stays hidden while the advanced selector is off')
  switchOf(panel).props.onClick()
  await settle()
  const post = requests.filter((request) => request.options?.method === 'POST').pop()
  assert.deepEqual(JSON.parse(post.options.body), { advancedModelSelect: true })
  assert.equal(settings.advancedModelSelect, true)
  // Now, and only now, exactly one shadowing registration exists.
  assert.equal(seatOf().length, 1, 'enabling the switch registers exactly one seat')
  assert.match(styles.get('dsh-usage-stats-seat-styles')?.textContent || '', /\.rs2-max \.rs2-fill/, 'enabling the seat injects its slider stylesheet')
  assert.equal(seatOf()[0].meta.priority, -1, 'the seat must outrank the official selector')
  assert.equal(seatOf()[0].meta.locale, 'model', 'the seat reuses the official model locale')
  const live = seatOf()[0].meta.inject('session-1')
  assert.equal(live.available, true)
  assert.deepEqual(Object.keys(live).sort(), ['available', 'load', 'select', 'store'])
  assert.equal((await live.select({ provider: 'p', model: 'm' })).ok, true,
    'a switch without a host result still reports success')
  live.load()
  // The row exposes the five palettes once the selector is on and paints the
  // saved choice on the page so every mounted seat picks it up.
  panel = renderControl()
  const swatches = swatchesOf(panel)
  assert.equal(swatches.length, 5, 'the advanced selector row offers five theme colors')
  assert.deepEqual(swatches.map((button) => button.props['aria-label']), ['红色', '绿色', '黄色', '蓝色', '紫色'])
  assert.deepEqual(swatches.map((button) => button.props['aria-pressed']), [false, false, false, true, false], 'blue is the saved default')
  assert.equal(pageDataset.dshusSeatColor, 'blue')
  const seatCss = styles.get('dsh-usage-stats-seat-styles')?.textContent || ''
  for (const name of ['red', 'green', 'yellow', 'blue', 'purple']) {
    assert.match(seatCss, new RegExp(':root\\[data-dshus-seat-color="' + name + '"\\] \\.rs2-root\\{--rs2-accent:'),
      name + ' must theme the mounted seat')
  }
  swatches[0].props.onClick()
  await settle()
  assert.deepEqual(JSON.parse(requests.filter((request) => request.options?.method === 'POST').pop().options.body), { modelSeatColor: 'red' })
  assert.equal(settings.modelSeatColor, 'red')
  panel = renderControl()
  assert.deepEqual(swatchesOf(panel).map((button) => button.props['aria-pressed']), [true, false, false, false, false])
  assert.equal(pageDataset.dshusSeatColor, 'red', 'the chosen palette retints the mounted seat without remounting it')
  // A subagent session must not render the seat at all. (assert.deepEqual would
  // compare prototypes across the vm realm, so assert the shape here.)
  const subagent = seatOf()[0].meta.inject(parentSession)
  assert.equal(subagent.available, false)
  assert.deepEqual(Object.keys(subagent), ['available'])
  // Turning it back off disposes the registration so the official seat returns.
  panel = renderControl()
  assert.equal(switchOf(panel).props['aria-checked'], true)
  switchOf(panel).props.onClick()
  await settle()
  assert.equal(JSON.parse(requests.filter((request) => request.options?.method === 'POST').pop().options.body).advancedModelSelect, false)
  assert.equal(settings.advancedModelSelect, false)
  assert.equal(seatOf().length, 0, 'disabling the switch must release the slot back to the official selector')
  assert.equal(styles.has('dsh-usage-stats-seat-styles'), false, 'disabling the seat removes its slider stylesheet')
  const mainCss = styles.get('dsh-usage-stats-styles')?.textContent || ''
  assert.match(mainCss, /\.dshus-bento-grid\b/, 'disabling the advanced selector must keep Bento overview grid styles intact')
  assert.match(mainCss, /\.dshus-theme-pills\b/, 'disabling the advanced selector must keep appearance skin pill styles intact')
  assert.match(mainCss, /\.dshus-accent-swatch\b/, 'disabling the advanced selector must keep accent swatch styles intact')
  assert.match(mainCss, /\.dshus-home-card\b/, 'disabling the advanced selector must keep new-session home card styles intact')
  assert.match(mainCss, /\.dshus-teams-card\b/, 'disabling the advanced selector must keep teams card styles intact')
  assert.equal(swatchesOf(renderControl()).length, 0, 'the palette hides with the selector it themes')
  assert.equal(pageDataset.dshusSeatColor, undefined, 'disabling clears the page theme')
})

/**
 * Mount the seat through the real bundle and hand back a painter.
 *
 * The official host renders `conversation.input.model` as a *single* slot of
 * scope `session`, passing the session id into the registration's `inject`.
 * The seat's own component then renders from the model directory store, so a
 * faithful test needs both halves: the injection result and a store snapshot
 * the test can move forward between paints.
 */
function mountSeat({ snapshot, directoryFor, select, catalogValue, defaultSelection, defaultModelReply, agentTeams, modelMetadata } = {}) {
  let plugin
  let hooks = [], hookIndex = 0, effects = []
  const stores = new Map(), entries = [], styles = new Map(), selections = [], warnings = [], defaultWrites = []
  let state = snapshot || { current: null, routable: null, groups: [], failures: [], status: 'ready', pending: null, error: null }
  let result = { ok: true }
  const directory = {
    store: { getSnapshot: () => state, subscribe: () => () => {} },
    load: async () => {},
    select: async (selection) => {
      selections.push(selection)
      return typeof select === 'function' ? select(selection) : result
    },
  }
  // `modelDirectories.directoryFor` is the per-session entry point; the shared
  // catalog lives on `remote.session.modelCatalog`, which a session that does
  // not exist yet can still reach.
  const remote = {
    session: {
      modelCatalog: async () => {
        if (catalogValue === undefined) return { ok: false, error: { code: 'gateway/internal', message: 'no catalog' } }
        if (typeof catalogValue === 'function') return catalogValue()
        return { ok: true, value: catalogValue }
      },
    },
  }
  const slots = {
    inject: (_name, callback) => { callback(); return () => {} },
    register: (meta, render) => {
      entries.push({ meta, render })
      return () => { const index = entries.findIndex((entry) => entry.meta === meta); if (index >= 0) entries.splice(index, 1) }
    },
  }
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = initial; return [hooks[index], (value) => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(callback) { effects.push(callback) },
    useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
  }
  const settings = { autoQuota: false, intervalMinutes: 60, showModelDetails: true, advancedModelSelect: true, customQueries: [] }
  vm.runInNewContext(bundle, {
    setInterval: () => 0, clearInterval() {}, URLSearchParams,
    // Move console.warn into the test so the seat's stand-down path can be
    // asserted without spraying expected stack traces into the test log.
    console: {
      log: (...args) => console.log(...args),
      info: (...args) => console.info(...args),
      error: (...args) => console.error(...args),
      warn: (...args) => warnings.push(args),
    },
    window: { dshDesktop: desktopBridge, localStorage: { getItem: () => null, setItem() {} }, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } } },
    document: {
      getElementById: (id) => styles.get(id) || null,
      createElement: () => ({ dataset: {}, remove() { styles.delete(this.id) } }),
      head: { appendChild(style) { styles.set(style.id, style) } },
      addEventListener() {}, removeEventListener() {},
    },
    fetch: async (url, options = {}) => {
      if (url.endsWith('/controls')) {
        if (options.method === 'POST') Object.assign(settings, JSON.parse(options.body))
        return { ok: true, json: async () => ({ ok: true, settings: structuredClone(settings) }) }
      }
      if (url.endsWith('/default-model')) {
        if (options.method === 'POST') {
          const selection = JSON.parse(options.body)
          defaultWrites.push(selection)
          if (typeof defaultModelReply === 'function') {
            const reply = defaultModelReply(selection)
            if (reply !== undefined) return { ok: true, json: async () => reply }
          }
          return { ok: true, json: async () => ({ ok: true, selection, persisted: true }) }
        }
        return { ok: true, json: async () => ({ ok: true, selection: defaultSelection || null, persisted: true }) }
      }
      if (url.includes('/model-metadata')) {
        return { ok: true, json: async () => ({ ok: true, models: modelMetadata || {} }) }
      }
      return { ok: true, json: async () => ({ ok: true, totals: null, byDay: [], byHour: [], byModel: [] }) }
    },
  })
  const ctx = {
    get: (name) => (name === 'slots' ? slots
      : name === 'modelDirectories' ? { directoryFor: directoryFor || (() => directory) }
        : name === 'sessions' ? { subagentAddress: () => undefined }
          : name === 'remote.agentTeams' ? agentTeams
            : name === 'remote' ? remote : undefined),
    effect: (callback) => { const cleanup = callback(); effects.push(cleanup); return cleanup },
    timeout: (fn, ms) => setTimeout(fn, ms),
  }
  ctx.inject = (_deps, callback) => { callback(ctx); return { dispose() {} } }
  plugin.apply(ctx)
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  const seatEntry = () => entries.filter((entry) => entry.meta.name === 'conversation.input.model')[0]
  return {
    entries, selections, warnings, defaultWrites, settle,
    setResult(next) { result = next },
    setSnapshot(next) { state = next },
    inject(sessionId) { return seatEntry().meta.inject(sessionId) },
    /** Paint the seat for `sessionId`; call again after a click to re-render. */
    paint(sessionId, extra = {}) {
      // Session-scoped slots receive `sessionId` alongside `useProjection`,
      // `useSession` and `useSessions`; mirror that runtime shape here.
      const element = seatEntry().render({ ...this.inject(sessionId), sessionId, t: fallbackTranslation, scheduleClear: () => () => {}, locked: false, ...extra })
      hooks = stores.get(element.type) || []
      stores.set(element.type, hooks)
      hookIndex = 0
      effects = []
      return element.type(element.props)
    },
  }
}

/**
 * Regression guard for the "新会话模型选择器失效" report.
 *
 * A brand-new session has no projected model, so `state.current` is null, no
 * effort levels can be derived, and the seat used to force the *effort* pane:
 * an empty slider plus a jump button, with the model list never shown. The
 * official selector opens the model list itself in exactly this state.
 */
test('the 高级模型选择器 opens on the model list for a session without a projected model', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } }] }]
  const harness = mountSeat({ snapshot: { current: null, routable: null, groups, failures: [], status: 'ready', pending: null, error: null } })
  await harness.settle()

  let tree = harness.paint('session-new')
  const trigger = walk(tree, (node) => node.props?.className === 'rs2-trigger')
  assert.ok(trigger, 'the seat renders its trigger for a normal session')
  assert.equal(trigger.props.disabled, false)
  assert.match(textOf(tree), /选择模型/, 'a session without a model invites a choice')

  trigger.props.onClick()
  tree = harness.paint('session-new')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-track'), null,
    'without a current model the effort rail must not be the first thing shown')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-back'), null,
    'with no effort pane there is nothing to go back from')
  const options = walkAll(tree, (node) => node.props?.className === 'rs2-option')
  assert.equal(options.length, 1, 'the model list is visible immediately')
  assert.match(textOf(tree), /Model One/)

  options[0].props.onClick()
  await harness.settle()
  // Objects handed back from the vm realm have foreign prototypes, so compare
  // the fields instead of deep-equal on the objects themselves.
  assert.equal(harness.selections.length, 1)
  assert.deepEqual(Object.keys(harness.selections[0]).sort(), ['model', 'provider', 'reasoningEffort'])
  assert.equal(harness.selections[0].provider, 'p')
  assert.equal(harness.selections[0].model, 'm1')
  assert.equal(harness.selections[0].reasoningEffort, 'low', 'the catalog default effort travels with the pick')
  tree = harness.paint('session-new')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-error'), null, 'a successful switch shows no error')
})

test('a rejected model switch keeps the menu open and shows the host error', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One' }] }]
  const harness = mountSeat({
    snapshot: { current: null, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
    select: async () => ({ ok: false, error: { code: 'model/unavailable', message: 'provider offline' } }),
  })
  await harness.settle()

  let tree = harness.paint('session-new')
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-new')
  walkAll(tree, (node) => node.props?.className === 'rs2-option')[0].props.onClick()
  await harness.settle()
  tree = harness.paint('session-new')

  const error = walk(tree, (node) => node.props?.className === 'rs2-error')
  assert.ok(error, 'a failed switch must not look like a dead selector')
  assert.match(textOf(error), /model\/unavailable: provider offline/, 'the host error text is surfaced verbatim')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-option'), 'the menu stays open so the user can retry')
  const retry = walk(tree, (node) => node.props?.className === 'rs2-retry')
  assert.equal(typeof retry.props.onClick, 'function', 'the error row offers a retry')
  retry.props.onClick()
  await harness.settle()
  assert.equal(harness.selections.length, 2, 'retrying re-attempts the rejected selection')
  tree = harness.paint('session-new')
  assert.equal(textOf(walk(tree, (node) => typeof node.props?.className === 'string' && node.props.className.startsWith('rs2-menu')).props.children).includes('provider offline'), true,
    'the retry that fails again keeps reporting the host error')
})

test('a session with a projected model opens unified popover with colored brand icons, hover/click provider flyout, search, vision pill and effort-row team badge', async () => {
  const groups = [
    { id: 'p1', name: 'DeepSeek', models: [
      { id: 'deepseek-r1', name: 'DeepSeek R1', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } },
      { id: 'deepseek-v3', name: 'DeepSeek V3' },
    ] },
    { id: 'hiyo2', name: 'hiyo2', models: [
      { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', reasoning: { efforts: [{ id: 'medium' }, { id: 'high' }], defaultEffort: 'medium' } },
      { id: 'gpt-6-astra', name: 'gpt-6-astra', capabilities: { vision: true } },
    ] },
  ]
  const harness = mountSeat({
    snapshot: { current: { provider: 'p1', model: 'deepseek-r1', reasoningEffort: 'high' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
  })
  await harness.settle()
  const extra = teamSlotProps(teamProjections({ enabled: false }))

  let tree = harness.paint('session-existing', extra)
  assert.match(textOf(tree), /DeepSeek R1/, 'the trigger names the current model')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-elem-chip'), null, 'element chip is removed from trigger per streamlined layout')
  const triggerBrand = walk(tree, (node) => typeof node.type === 'function' && node.type.name === 'ModelBrandIcon' && node.props?.className === 'rs2-trigger-brand')
  assert.ok(triggerBrand, 'trigger renders the real model brand icon')
  const triggerBrandEl = triggerBrand.type(triggerBrand.props)
  assert.equal(triggerBrandEl.props['data-brand'], 'model_deepseek')
  assert.match(walk(triggerBrandEl, (n) => n.type === 'img').props.src, /^data:image\/svg\+xml;base64,/)

  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-existing', extra)
  // Unified popover: top provider trigger + model search + same-provider model list + effort card with team badge + usage shortcut
  const effortCard = walk(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('rs2-effort-card'))
  assert.ok(effortCard, 'the slider lives inside the framed effort card')
  assert.ok(walk(effortCard, (node) => node.props?.className === 'rs2-sliderbox'), 'a projected model shows the embedded effort slider')
  assert.ok(findTeamComponent(effortCard, 'SeatTeamBadge'), 'team toggle sits inside the reasoning effort row')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-usage-link'), 'the popover footer links directly to usage breakdown')
  const initialOptions = walkAll(tree, (node) => node.props?.className === 'rs2-option')
  assert.equal(initialOptions.length, 2, 'opening defaults to same-provider models only')
  assert.doesNotMatch(textOf(initialOptions), /Claude Sonnet 4/, 'other providers stay filtered until switched')
  assert.equal(walk(initialOptions[0], (node) => node.props?.className === 'rs2-cap-pill'), null, 'non-vision deepseek model omits vision pill')

  // Top provider header opens floating side provider flyout on hover or click without an API kind badge
  const provTrigger = walk(tree, (node) => node.props?.className === 'rs2-prov-trigger')
  assert.ok(provTrigger, 'top provider trigger renders current provider header')
  assert.match(textOf(provTrigger), /DeepSeek/)
  assert.equal(walk(provTrigger, (node) => node.props?.className === 'rs2-prov-badge'), null, 'top provider header omits the redundant API badge')
  assert.doesNotMatch(textOf(provTrigger), /\bAPI\b/)
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-prov-flyout'), null, 'flyout stays closed until hovered or clicked')

  provTrigger.props.onMouseEnter()
  tree = harness.paint('session-existing', extra)
  const flyout = walk(tree, (node) => node.props?.className === 'rs2-prov-flyout')
  assert.ok(flyout, 'hovering top provider header opens side provider flyout')
  const provItems = walkAll(flyout, (node) => node.props?.className === 'rs2-prov-item')
  assert.equal(provItems.length, 2, 'flyout lists all configured providers')
  assert.equal(provItems[0].props['aria-pressed'], true)
  assert.ok(walk(flyout, (node) => node.props?.className === 'rs2-prov-footer-btn'), 'flyout footer offers quotas & settings shortcut')

  // Clicking a provider in the flyout switches active provider list, auto-selects its first model, and closes flyout
  provItems[1].props.onClick()
  await harness.settle()
  tree = harness.paint('session-existing', extra)
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-prov-flyout'), null, 'selecting a provider closes the flyout')
  assert.equal(harness.selections.length, 1, 'switching to another provider immediately selects a model')
  assert.equal(harness.selections[0].provider, 'hiyo2')
  assert.equal(harness.selections[0].model, 'claude-sonnet-4', 'unvisited provider defaults to its first model')
  assert.equal(harness.selections[0].reasoningEffort, 'medium', 'carries the first model default effort')
  const switchedOptions = walkAll(tree, (node) => node.props?.className === 'rs2-option')
  assert.equal(switchedOptions.length, 2, 'switching provider swaps the visible model list')
  assert.match(textOf(switchedOptions), /Claude Sonnet 4/)
  assert.ok(walk(switchedOptions[0], (node) => node.props?.className === 'rs2-cap-pill'), 'Claude Sonnet shows vision capability badge')
  assert.ok(walk(switchedOptions[1], (node) => node.props?.className === 'rs2-cap-pill'), 'explicit vision capability model shows vision badge')
  const claudeIcon = walk(switchedOptions[0], (node) => typeof node.type === 'function' && node.type.name === 'ModelBrandIcon')
  assert.equal(claudeIcon.type(claudeIcon.props).props['data-brand'], 'model_claude')
  const customProvIcon = walk(walk(tree, (node) => node.props?.className === 'rs2-prov-trigger'), (node) => typeof node.type === 'function' && node.type.name === 'ProviderBrandIcon')
  assert.match(customProvIcon.type(customProvIcon.props).props.className, /rs2-prov-icon-cube/, 'custom relay provider renders cube icon')

  // Inline model search filters models within active provider and supports cross-provider fallback
  const searchInput = walk(tree, (node) => node.props?.className === 'rs2-search-input')
  assert.ok(searchInput, 'model subheader includes inline search input')
  searchInput.props.onChange({ target: { value: 'astra' } })
  tree = harness.paint('session-existing', extra)
  const filteredOptions = walkAll(tree, (node) => node.props?.className === 'rs2-option')
  assert.equal(filteredOptions.length, 1, 'inline search narrows active provider models')
  assert.match(textOf(filteredOptions[0]), /gpt-6-astra/)

  walk(tree, (node) => node.props?.className === 'rs2-search-input').props.onChange({ target: { value: 'deepseek-v3' } })
  tree = harness.paint('session-existing', extra)
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-search-cross'), 'cross-provider fallback surfaces matches from other providers')
  assert.equal(walkAll(tree, (node) => node.props?.className === 'rs2-option').length, 1)

  // Hovering 查看用量明细 opens the compact Image-1 style usage summary thumbnail and closes the provider flyout
  const usageLink = walk(tree, (node) => node.props?.className === 'rs2-usage-link')
  assert.ok(usageLink, 'usage link sits at the footer of the popover')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-usage-flyout'), null, 'usage preview stays hidden until hovered')
  usageLink.props.onMouseEnter()
  await harness.settle()
  tree = harness.paint('session-existing', extra)
  const usageFlyout = walk(tree, (node) => node.props?.className === 'rs2-usage-flyout')
  assert.ok(usageFlyout, 'hovering 查看用量明细 opens the floating usage summary thumbnail')
  const thumbNode = walk(usageFlyout, (node) => typeof node.type === 'function' && node.type.name === 'SeatUsageThumbnail')
  assert.ok(thumbNode, 'usage flyout renders SeatUsageThumbnail')
  const thumbTree = thumbNode.type(thumbNode.props)
  const kpiCards = walkAll(thumbTree, (node) => node.props?.className === 'rs2-up-card')
  assert.equal(kpiCards.length, 4, 'thumbnail shows the four Bento KPI summary cards')
  assert.match(textOf(kpiCards), /总成本[\s\S]*总请求数[\s\S]*真实消耗 Tokens[\s\S]*缓存命中率/)
  assert.equal(walkAll(thumbTree, (node) => node.props?.className === 'rs2-up-bar-col').length, 24, 'thumbnail renders a 24-hour mini bar chart')
  assert.ok(walk(thumbTree, (node) => node.props?.className === 'rs2-up-open-btn'), 'thumbnail offers a direct shortcut to open the full dashboard')
  // Hovering top provider header dismisses usage preview so the two flyouts never overlap
  walk(tree, (node) => node.props?.className === 'rs2-prov-trigger').props.onMouseEnter()
  tree = harness.paint('session-existing', extra)
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-usage-flyout'), null, 'opening provider flyout closes usage preview')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-prov-flyout'), 'provider flyout opens cleanly')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-reset'), null, 'no reset control is offered')
})

test('side flyouts align top-flush for providers, bottom-flush for usage, clamp overflow and flip left on split pane', () => {
  const source = renderClient()
  assert.match(source, /\.rs2-prov-flyout\{[^}]*top:0;bottom:auto/, 'provider flyout anchors to top so tall menus sit flush beside the top provider trigger')
  assert.match(source, /\.rs2-usage-flyout\{[^}]*bottom:0;top:auto/, 'usage thumbnail flyout anchors to bottom alongside the footer trigger')

  const start = source.indexOf('function seatClipBounds(')
  const end = source.indexOf('var seatUsagePreviewCache', start)
  assert.ok(start > 0 && end > start, 'seatClipBounds and seatFlyoutLayout must be bundled')
  const splitTerminal = {
    getBoundingClientRect: () => ({ left: 1060, right: 1600, top: 40, bottom: 900, width: 540, height: 860 }),
  }
  const chatPane = {
    parentElement: null,
    nextElementSibling: splitTerminal,
    getBoundingClientRect: () => ({ left: 260, right: 1060, top: 40, bottom: 900, width: 800, height: 860 }),
  }
  // Tall menu (10 models, Image 3 scenario): plenty of room below menuRect.top -> top === 0 (flush with top provider trigger)
  const tallMenuEl = {
    parentElement: chatPane,
    getBoundingClientRect: () => ({ left: 710, right: 1030, top: 380, bottom: 860, width: 320, height: 480 }),
  }
  // Short menu near bottom (1 model, Image 1 scenario): shifts upward only enough to avoid clipping bottom while overlapping top header
  const shortMenuEl = {
    parentElement: chatPane,
    getBoundingClientRect: () => ({ left: 710, right: 1030, top: 650, bottom: 860, width: 320, height: 210 }),
  }
  const styles = new Map([
    [chatPane, { overflowX: 'hidden', overflowY: 'visible', overflow: 'hidden visible', contain: '', backgroundColor: 'rgba(0, 0, 0, 0)', zIndex: 'auto' }],
    [splitTerminal, { overflowX: 'hidden', overflowY: 'hidden', overflow: 'hidden', contain: '', backgroundColor: 'rgb(20, 20, 22)', zIndex: 'auto' }],
  ])
  const ctx = {
    window: { innerWidth: 1600, innerHeight: 900, getComputedStyle: (el) => styles.get(el) || {} },
    document: { body: {}, documentElement: {} },
  }
  const fn = vm.runInNewContext('(function(){ ' + source.slice(start, end) + '; return { seatClipBounds, seatFlyoutLayout } })()', ctx)

  const tallProvLayout = fn.seatFlyoutLayout(tallMenuEl, 238, 440, { anchor: 'top', itemCount: 15 })
  assert.equal(tallProvLayout.side, 'left', 'provider flyout flips to the left side instead of being clipped by the right split pane')
  assert.equal(tallProvLayout.width, 238)
  assert.equal(tallProvLayout.top, 0, 'tall menu aligns provider flyout flush with the top provider header (top: 0)')

  const shortProvLayout = fn.seatFlyoutLayout(shortMenuEl, 238, 440, { anchor: 'top', itemCount: 15 })
  assert.ok(shortProvLayout.top < 0, 'short menu near window bottom shifts provider flyout upward so it never clips past the bottom')
  assert.ok(650 + shortProvLayout.top + 440 <= 900 - 8, 'clamped flyout bottom stays inside viewport bounds')
  assert.ok(650 + shortProvLayout.top >= 40, 'clamped flyout top stays inside viewport bounds')

  const usageLayout = fn.seatFlyoutLayout(shortMenuEl, 476, 300, { anchor: 'bottom' })
  assert.equal(usageLayout.side, 'left', 'usage thumbnail flyout also flips left on split pane')
  assert.equal(usageLayout.top, 0)

  // Even if the chat pane is overflow:visible, an opaque right terminal sibling still triggers left flip
  styles.set(chatPane, { overflowX: 'visible', overflowY: 'visible', overflow: 'visible', contain: '', backgroundColor: 'rgba(0, 0, 0, 0)', zIndex: 'auto' })
  const opaqueSiblingLayout = fn.seatFlyoutLayout(tallMenuEl, 238, 440, { anchor: 'top', itemCount: 15 })
  assert.equal(opaqueSiblingLayout.side, 'left', 'opaque right split terminal sibling also causes flyout to flip left')

  // When no split pane blocks the right side and plenty of space exists, it opens on the right
  chatPane.nextElementSibling = null
  const wideRightLayout = fn.seatFlyoutLayout(tallMenuEl, 238, 440, { anchor: 'top', itemCount: 15 })
  assert.equal(wideRightLayout.side, 'right', 'opens on the right when space is available')
})

test('model selector persists last used model across new sessions and remembers per-provider model on switch', async () => {
  const groups = [
    { id: 'p1', name: 'DeepSeek', models: [
      { id: 'deepseek-r1', name: 'DeepSeek R1', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } },
      { id: 'deepseek-v3', name: 'DeepSeek V3' },
    ] },
    { id: 'hiyo2', name: 'hiyo2', models: [
      { id: 'claude-sonnet-4', name: 'Claude Sonnet 4', reasoning: { efforts: [{ id: 'medium' }, { id: 'high' }], defaultEffort: 'medium' } },
      { id: 'gpt-6-astra', name: 'gpt-6-astra' },
    ] },
  ]
  const storageMap = new Map()
  const storage = {
    getItem: (key) => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: (key, val) => storageMap.set(key, String(val)),
  }
  let plugin
  let hooks = [], hookIndex = 0, effects = []
  const stores = new Map(), entries = [], selections = []
  let snap = { current: { provider: 'p1', model: 'deepseek-r1', reasoningEffort: 'high' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null }
  const directory = {
    store: { getSnapshot: () => snap, subscribe: () => () => {} },
    load: async () => {},
    select: async (selection) => {
      selections.push(selection)
      snap = { ...snap, current: selection }
      return { ok: true }
    },
  }
  const remote = {
    session: {
      modelCatalog: async () => ({ ok: true, value: { groups, default: { provider: 'p1', model: 'deepseek-v3' }, failures: [] } }),
    },
  }
  const slots = {
    inject: (_name, cb) => { cb(); return () => {} },
    register: (meta, render) => { entries.push({ meta, render }); return () => {} },
  }
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial; return [hooks[index], (value) => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(cb) { effects.push(cb) },
    useLayoutEffect(cb) { effects.push(cb) },
    useSyncExternalStore(_sub, getSnap) { return getSnap() },
  }
  vm.runInNewContext(bundle, {
    setInterval: () => 0, clearInterval() {}, URLSearchParams, console, localStorage: storage,
    window: { dshDesktop: desktopBridge, localStorage: storage, __ModuleLoader__: { load(def) { plugin = def.factory(() => React) } } },
    document: { getElementById: () => null, createElement: () => ({ dataset: {} }), head: { appendChild() {} }, addEventListener() {}, removeEventListener() {} },
    fetch: async (url, options = {}) => {
      if (url.endsWith('/controls')) return { ok: true, json: async () => ({ ok: true, settings: { advancedModelSelect: true, showHomeCard: true } }) }
      if (url.endsWith('/default-model')) return { ok: true, json: async () => ({ ok: true, selection: JSON.parse(options.body), persisted: true }) }
      return { ok: true, json: async () => ({ ok: true }) }
    },
  })
  let newSessionMode = false
  const ctx = {
    get: (name) => (name === 'slots' ? slots
      : name === 'modelDirectories' ? { directoryFor: () => { if (newSessionMode) throw new Error('no binding'); return directory } }
        : name === 'sessions' ? { subagentAddress: () => undefined }
          : name === 'remote' ? remote : undefined),
    effect: (cb) => cb(),
    timeout: () => () => {},
  }
  ctx.inject = (_deps, cb) => { cb(ctx); return { dispose() {} } }
  plugin.apply(ctx)
  const settle = () => new Promise((r) => setImmediate(r))
  await settle()
  const seatEntry = entries.find((e) => e.meta.name === 'conversation.input.model')
  const paint = (sid) => {
    const el = seatEntry.render({ ...seatEntry.meta.inject(sid), sessionId: sid, locked: false })
    hooks = stores.get(el.type) || []
    stores.set(el.type, hooks)
    hookIndex = 0
    effects = []
    const out = el.type(el.props)
    effects.forEach((fn) => fn())
    return out
  }

  let tree = paint('s1')
  walk(tree, (n) => n.props?.className === 'rs2-trigger').props.onClick()
  tree = paint('s1')
  walk(tree, (n) => n.props?.className === 'rs2-prov-trigger').props.onMouseEnter()
  tree = paint('s1')
  // Switch to hiyo2 -> auto-selects its first model (claude-sonnet-4)
  walkAll(tree, (n) => n.props?.className === 'rs2-prov-item')[1].props.onClick()
  await settle()
  assert.equal(selections[0].provider, 'hiyo2')
  assert.equal(selections[0].model, 'claude-sonnet-4')

  // User manually picks second model (gpt-6-astra) on hiyo2
  tree = paint('s1')
  walkAll(tree, (n) => n.props?.className === 'rs2-option')[1].props.onClick()
  await settle()
  assert.equal(selections[1].model, 'gpt-6-astra')

  // Switch back to p1 -> restores remembered deepseek-r1 (high) instead of resetting
  tree = paint('s1')
  walk(tree, (n) => n.props?.className === 'rs2-prov-trigger').props.onMouseEnter()
  tree = paint('s1')
  walkAll(tree, (n) => n.props?.className === 'rs2-prov-item')[0].props.onClick()
  await settle()
  assert.equal(selections[2].provider, 'p1')
  assert.equal(selections[2].model, 'deepseek-r1')
  assert.equal(selections[2].reasoningEffort, 'high')

  // Switch back to hiyo2 -> restores gpt-6-astra!
  tree = paint('s1')
  walk(tree, (n) => n.props?.className === 'rs2-prov-trigger').props.onMouseEnter()
  tree = paint('s1')
  walkAll(tree, (n) => n.props?.className === 'rs2-prov-item')[1].props.onClick()
  await settle()
  assert.equal(selections[3].provider, 'hiyo2')
  assert.equal(selections[3].model, 'gpt-6-astra')

  // Brand-new session (fallbackSnapshot) remembers last global pick (hiyo2 / gpt-6-astra) over host default (deepseek-v3)
  newSessionMode = true
  const newInject = seatEntry.meta.inject('s-brand-new')
  await settle()
  const newSnap = newInject.store.getSnapshot()
  assert.equal(newSnap.defaultModel, true)
  assert.equal(newSnap.current.provider, 'hiyo2')
  assert.equal(newSnap.current.model, 'gpt-6-astra')
})

/** Projection stub matching the session-scoped slot runtime. */
function teamProjections({ enabled = false, lastUsed = null } = {}) {
  return (key) => key === 'agentTeam' ? { enabled } : key === 'modelSelection' ? { lastUsed } : undefined
}

function teamSlotProps(useProjection, extra = {}) {
  return {
    useProjection,
    useSession: () => false,
    useSessions: () => false,
    ...extra,
  }
}

function findTeamComponent(tree, name) {
  return walk(tree, (node) => typeof node.type === 'function' && node.type.name === name)
}

test('the seat team badge enables collaboration through the host remote', async () => {
  const calls = []
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } }] }]
  const harness = mountSeat({
    snapshot: { current: { provider: 'p', model: 'm1', reasoningEffort: 'high' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
    agentTeams: { setEnabled: async (sessionId, enabled) => { calls.push([sessionId, enabled]); return { ok: true } } },
  })
  await harness.settle()
  const extra = teamSlotProps(teamProjections({ enabled: false }))

  let tree = harness.paint('session-existing', extra)
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-existing', extra)
  const badgeNode = findTeamComponent(tree, 'SeatTeamBadge')
  assert.ok(badgeNode, 'the advanced pane exposes the team entry')
  const badge = badgeNode.type(badgeNode.props)
  assert.equal(badge.type, 'button')
  assert.equal(badge.props['aria-pressed'], 'false', 'the badge mirrors the saved off state')
  badge.props.onClick({ stopPropagation() {} })
  await harness.settle()
  assert.deepEqual(calls, [['session-existing', true]], 'clicking the badge enables collaboration for this session')
  assert.equal(harness.warnings.length, 0)
})

test('disabling team collaboration after a used model asks for confirmation', async () => {
  const calls = []
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } }] }]
  const harness = mountSeat({
    snapshot: { current: { provider: 'p', model: 'm1', reasoningEffort: 'high' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
    agentTeams: { setEnabled: async (sessionId, enabled) => { calls.push([sessionId, enabled]); return { ok: true } } },
  })
  await harness.settle()
  const extra = teamSlotProps(teamProjections({ enabled: true, lastUsed: { provider: 'p', model: 'm1' } }))

  let tree = harness.paint('session-existing', extra)
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-existing', extra)
  const badge = findTeamComponent(tree, 'SeatTeamBadge').type(findTeamComponent(tree, 'SeatTeamBadge').props)
  assert.equal(badge.props['aria-pressed'], 'true')

  badge.props.onClick({ stopPropagation() {} })
  await harness.settle()
  assert.equal(calls.length, 0, 'a used session is not disabled before confirmation')
  tree = harness.paint('session-existing', extra)
  const confirm = walk(tree, (node) => node.props?.className === 'rs2-teamconfirm')
  assert.ok(confirm, 'the confirmation row replaces an instant disable')
  const action = walk(confirm, (node) => typeof node.props?.className === 'string' && node.props.className.includes('rs2-teamconfirm-ok'))
  action.props.onClick()
  await harness.settle()
  assert.deepEqual(calls, [['session-existing', false]], 'confirming writes the disable')
})

test('subagent sessions never offer the team entry', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } }] }]
  const harness = mountSeat({
    snapshot: { current: { provider: 'p', model: 'm1', reasoningEffort: 'high' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
  })
  await harness.settle()
  const extra = teamSlotProps(teamProjections({ enabled: true }), { useSession: () => ({ subagent: {} }) })
  let tree = harness.paint('session-existing', extra)
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-existing', extra)
  const badgeNode = findTeamComponent(tree, 'SeatTeamBadge')
  assert.ok(badgeNode, 'the slot still renders; the badge decides visibility itself')
  assert.equal(badgeNode.type(badgeNode.props), null, 'subagent sessions cannot switch team mode')
})

test('the collapsed trigger shows the team mark only while collaboration is on', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } }] }]
  const harness = mountSeat({
    snapshot: { current: { provider: 'p', model: 'm1', reasoningEffort: 'high' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
  })
  await harness.settle()

  let tree = harness.paint('session-existing', teamSlotProps(teamProjections({ enabled: true })))
  const markNode = findTeamComponent(tree, 'SeatTeamMark')
  assert.ok(markNode, 'an enabled collaboration leaves a mark on the collapsed trigger')
  const mark = markNode.type(markNode.props)
  assert.equal(mark.props.role, 'img', 'the mark is named for assistive technology')
  assert.equal(mark.props['aria-label'], '智能体团队协作已开启')

  tree = harness.paint('session-existing', teamSlotProps(teamProjections({ enabled: false })))
  const offMarkNode = findTeamComponent(tree, 'SeatTeamMark')
  assert.ok(!offMarkNode || offMarkNode.type(offMarkNode.props) === null, 'a disabled collaboration stays quiet')
})

test('the model list exposes the team entry for models without an effort ladder', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One' }] }]
  const harness = mountSeat({
    snapshot: { current: null, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
  })
  await harness.settle()
  const extra = teamSlotProps(teamProjections({ enabled: false }))

  let tree = harness.paint('session-new', extra)
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-new', extra)
  assert.ok(walk(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('rs2-listhead')), 'the list owns a header row')
  assert.ok(findTeamComponent(tree, 'SeatTeamBadge'), 'models without an effort ladder can still reach the team switch')
})

/**
 * Regression guard for the "模型选择器直接看不到了" follow-up.
 *
 * A brand-new session paints the composer before its scope is retained, so
 * `directoryFor` throws `resolved no scope`. The host caches every inject result
 * per session binding and permanently abdicates an entry that throws, so the
 * seat must never let that error escape — and answering "unavailable" there is
 * just as fatal, because the seat wins the slot (priority -1) and would render
 * nothing for the rest of the session. It stays mounted on a pending store and
 * adopts the real directory once the session has a scope.
 */
test('a session whose model directory is not ready yet keeps its seat and adopts the directory later', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One' }] }]
  let failing = true
  const harness = mountSeat({
    snapshot: { current: null, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
    directoryFor: () => {
      if (failing) throw new Error('ui-model-selection: session "blank" resolved no scope')
      return { store: { getSnapshot: () => ({ current: null, routable: null, groups, failures: [], status: 'ready', pending: null, error: null }), subscribe: () => () => {} }, load: async () => {}, select: async () => ({ ok: true }) }
    },
  })
  await harness.settle()

  // inject() runs inside the host's slot machinery: throwing there abdicates
  // the registration for every session, not just the unprojected one.
  const live = harness.inject('session-blank')
  assert.equal(live.available, true, 'the seat never stands down, so the official selector is not shadowed by an empty cell')
  assert.deepEqual(Object.keys(live).sort(), ['available', 'load', 'select', 'store'])
  assert.equal(live.store.getSnapshot().status, 'loading', 'an unresolved directory paints the pending state')

  let tree = harness.paint('session-blank')
  const trigger = walk(tree, (node) => node.props?.className === 'rs2-trigger')
  assert.ok(trigger, 'the trigger is painted even while the directory is missing')
  assert.equal(trigger.props.disabled, false)
  trigger.props.onClick()
  tree = harness.paint('session-blank')
  assert.match(textOf(tree), /加载中/, 'the open menu explains that the catalog is still loading')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-error'), null, 'a missing directory is not an error state')
  assert.equal(harness.warnings.length, 0, 'the retry loop stays quiet while it waits for the scope')

  // The session gets its scope on a later frame; the fibre-owned retry picks the
  // directory up without any user action.
  failing = false
  await new Promise((resolve) => setTimeout(resolve, 220))
  assert.equal(live.store.getSnapshot().status, 'ready', 'the store adopts the real snapshot once the scope exists')
  // The menu was left open by the click above; the adopted catalog fills it in.
  tree = harness.paint('session-blank')
  assert.ok(walkAll(tree, (node) => node.props?.className === 'rs2-option').length >= 1, 'the model list is reachable after the directory arrives')
})

test('a switch attempted before the directory resolves writes the deployment default instead of failing', async () => {
  let failing = true
  const harness = mountSeat({
    directoryFor: () => {
      if (failing) throw new Error('ui-model-selection: session "blank" resolved no binding')
      return { store: { getSnapshot: () => ({ current: null, routable: null, groups: [], failures: [], status: 'ready', pending: null, error: null }), subscribe: () => () => {} }, load: async () => {}, select: async () => ({ ok: true }) }
    },
  })
  await harness.settle()

  const live = harness.inject('session-blank')
  const result = await live.select({ provider: 'p', model: 'm1' })
  // A composer without a session cannot reach `session.selectModel`, so the pick
  // lands on the deployment default that the new session will inherit.
  assert.equal(result.ok, true, 'a not-yet-created session still accepts a pick')
  assert.equal(harness.selections.length, 0, 'nothing reached the host directory')
  assert.equal(harness.defaultWrites.length, 1, 'the pick was written as the default model')
  assert.deepEqual(Object.keys(harness.defaultWrites[0]).sort(), ['model', 'provider'])
  failing = false
  await new Promise((resolve) => setTimeout(resolve, 220))
})

/**
 * Regression guard for "现在变成加载中了，不能显示出来，不能调节强度".
 *
 * A brand-new session owns no model directory, so the seat used to sit on its
 * pending snapshot forever. The shared catalog needs no session scope, so the
 * seat lists it and drives the deployment default instead of loading until the
 * user gives up.
 */
test('a session that does not exist yet lists the shared catalog and writes the deployment default', async () => {
  const groups = [{
    id: 'p',
    name: 'Provider',
    models: [
      { id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } },
      { id: 'm2', name: 'Model Two' },
    ],
  }]
  const catalogValue = { default: { provider: 'p', model: 'm1', reasoningEffort: 'low' }, routableProviders: ['p'], groups, failures: [] }
  const harness = mountSeat({
    directoryFor: () => { throw new Error('ui-model-selection: session "draft" resolved no scope') },
    catalogValue,
  })
  await harness.settle()

  let tree = harness.paint('session-draft')
  await harness.settle()
  tree = harness.paint('session-draft')
  const trigger = walk(tree, (node) => node.props?.className === 'rs2-trigger')
  assert.ok(trigger, 'the trigger is painted for a session that does not exist yet')
  assert.match(textOf(tree), /Model One/, 'the trigger names the model the new session will start with')

  trigger.props.onClick()
  tree = harness.paint('session-draft')
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-error'), null, 'a missing directory is not an error')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-hint'), 'the menu explains that the pick applies to the new session')
  assert.equal(textOf(tree).includes('加载中'), false, 'the catalog is listed instead of loading forever')

  const options = walkAll(tree, (node) => node.props?.className === 'rs2-option')
  assert.equal(options.length, 2, 'the shared catalog fills the list immediately in the unified popover')
  options[1].props.onClick()
  await harness.settle()
  tree = harness.paint('session-draft')

  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-error'), null, 'the default-model write reports success')
  assert.equal(harness.selections.length, 0, 'the session directory is never touched for a session that has none')
  assert.equal(harness.defaultWrites.length, 1)
  assert.deepEqual(Object.keys(harness.defaultWrites[0]).sort(), ['model', 'provider'])
  assert.equal(harness.defaultWrites[0].model, 'm2')
  assert.match(textOf(tree), /Model Two/, 'the trigger follows the accepted default')
})

/**
 * The seat stages the level: sliding keeps the popover open, and the value is
 * written when the picker is dismissed. Committing on every slide made the
 * readout under the card flip mid-gesture, which is what the reference UI avoids.
 */
test('the seat stages a level and writes it when the picker closes', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One', reasoning: { efforts: [{ id: 'low' }, { id: 'high' }], defaultEffort: 'low' } }] }]
  const harness = mountSeat({
    snapshot: { current: { provider: 'p', model: 'm1', reasoningEffort: 'low' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
  })
  await harness.settle()

  let tree = harness.paint('session-effort')
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-effort')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-sliderbox'), 'the trigger opens on the effort slider')
  assert.match(textOf(tree), /选择推理强度/, 'the readout asks for a level while the picker is open')

  const trigger = walk(tree, (node) => node.props?.className === 'rs2-trigger')
  const slider = walk(tree, (node) => typeof node.props?.onCommit === 'function' && typeof node.props?.onPreview === 'function')
  assert.ok(slider, 'the slider exposes a commit callback')
  slider.props.onCommit(1)
  await harness.settle()
  tree = harness.paint('session-effort')

  assert.equal(harness.selections.length, 0, 'sliding only stages the level')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-sliderbox'), 'the picker stays open after a slide')
  assert.match(textOf(tree), /选择推理强度/, 'the readout still asks for a level until the picker closes')

  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  await harness.settle()
  tree = harness.paint('session-effort')

  assert.equal(harness.selections.length, 1, 'dismissing the picker writes the staged level')
  assert.equal(harness.selections[0].reasoningEffort, 'high')
  assert.equal(walk(tree, (node) => typeof node.props?.className === 'string' && node.props.className.startsWith('rs2-menu')), null,
    'the popover is gone once the choice is written')
  assert.doesNotMatch(textOf(tree), /选择推理强度/, 'the readout shows the model and its level again')
  assert.match(textOf(tree), /Model One/, 'the model name is back in the trigger')
  assert.ok(trigger, 'the trigger is the control that dismisses the picker')
})

test('a rejected default-model write keeps the menu open and shows the reason', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One' }] }]
  const harness = mountSeat({
    directoryFor: () => { throw new Error('ui-model-selection: session "draft" resolved no scope') },
    catalogValue: { default: null, routableProviders: ['p'], groups, failures: [] },
    defaultModelReply: () => ({ ok: false, error: '当前部署未挂载默认模型服务。' }),
  })
  await harness.settle()

  let tree = harness.paint('session-draft')
  await harness.settle()
  tree = harness.paint('session-draft')
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-draft')
  walkAll(tree, (node) => node.props?.className === 'rs2-option')[0].props.onClick()
  await harness.settle()
  tree = harness.paint('session-draft')

  const error = walk(tree, (node) => node.props?.className === 'rs2-error')
  assert.ok(error, 'a refused write must not look like a dead selector')
  assert.match(textOf(error), /未挂载默认模型服务/, 'the control route error is surfaced verbatim')
  assert.ok(walk(tree, (node) => node.props?.className === 'rs2-option'), 'the menu stays open so the user can retry')
})

test('an accepted default-model write that never reached the config is reported', async () => {
  const groups = [{ id: 'p', name: 'Provider', models: [{ id: 'm1', name: 'Model One' }] }]
  const harness = mountSeat({
    directoryFor: () => { throw new Error('ui-model-selection: session "draft" resolved no scope') },
    catalogValue: { default: null, routableProviders: ['p'], groups, failures: [] },
    defaultModelReply: (selection) => ({ ok: true, selection, persisted: false }),
  })
  await harness.settle()

  harness.paint('session-draft')
  await harness.settle()
  let tree = harness.paint('session-draft')
  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-draft')
  walkAll(tree, (node) => node.props?.className === 'rs2-option')[0].props.onClick()
  await harness.settle()
  tree = harness.paint('session-draft')

  const error = walk(tree, (node) => node.props?.className === 'rs2-error')
  assert.ok(error, 'a write the deployment dropped must not look like a switch')
  assert.match(textOf(error), /未能写入配置/)
  assert.equal(harness.defaultWrites.length, 1)
})

test('the slider removes Auto and keeps only concrete effort stops', () => {
  const source = renderClient()
  const at = source.indexOf('function seatEffortStops(')
  const end = source.indexOf('\n    }', at)
  assert.ok(at >= 0 && end > at)
  const stopsFor = new Function('seatEffortLabel', 't', source.slice(at, end + 6) + '; return seatEffortStops')((id) => id, fallbackTranslation)
  const reasoning = { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }] }

  assert.deepEqual(stopsFor(reasoning).map((stop) => stop.id), ['low', 'medium', 'high'])
  assert.deepEqual(stopsFor({ efforts: [{ id: 'auto' }, ...reasoning.efforts] }).map((stop) => stop.id), ['low', 'medium', 'high'])
  assert.deepEqual(stopsFor({ ...reasoning, defaultEffort: 'high' }).map((stop) => stop.id), ['low', 'medium', 'high'])
})

test('every reasoning stop animates particles with progressive speed, density and color trend', () => {
  const source = renderClient()
  const start = source.indexOf('function SeatSlider(props)')
  const end = source.indexOf('function ModelSeat(props)', start)
  assert.ok(start >= 0 && end > start)
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
    useRef(value) { return { current: value } },
    useState(value) { return [value, function () {}] },
  }
  const SeatSlider = new Function('React', 'seatPrand', 't', source.slice(start, end) + '; return SeatSlider')(React, (i, salt) => ((i * 37 + salt * 13) % 97) / 97, fallbackTranslation)
  const render = (value) => SeatSlider({ count: 4, value, onPreview() {}, onCommit() {} })
  const marks = (tree) => walkAll(tree, (node) => node.props?.className?.split(' ').includes('rs2-tick'))
  const shells = (tree) => walkAll(tree, (node) => node.props?.className === 'rs2-tick-shell')
  const streams = (tree) => walkAll(tree, (node) => typeof node.props?.className === 'string' && node.props.className.split(' ').includes('rs2-stream'))
  const particles = (tree) => walkAll(tree, (node) => node.props?.className === 'rs2-stream-dot')
  const avgDuration = (tree) => {
    const nodes = streams(tree)
    return nodes.reduce((sum, node) => sum + parseFloat(node.props.style['--rs2-duration']), 0) / nodes.length
  }

  const low = render(0)
  const mid = render(1)
  const high = render(2)
  const highest = render(3)

  assert.equal(low.props['data-tier'], 'low')
  assert.equal(mid.props['data-tier'], 'mid')
  assert.equal(high.props['data-tier'], 'high')
  assert.equal(highest.props['data-tier'], 'max')
  assert.equal(low.props.style['--rs2-pct'], '0%')
  assert.equal(mid.props.style['--rs2-pct'], '33%')
  assert.equal(high.props.style['--rs2-pct'], '67%')
  assert.equal(highest.props.style['--rs2-pct'], '100%')
  assert.equal(highest.props.className, 'rs2-track rs2-max')

  for (const tree of [low, mid, high, highest]) {
    assert.equal(marks(tree).length, 4)
    assert.equal(shells(tree).length, 4)
    assert.ok(particles(tree).length > 0, 'every effort stop renders animated particles')
    assert.equal(walkAll(tree, (node) => node.props?.className === 'rs2-rail').length, 1)
  }
  assert.ok(particles(low).length < particles(mid).length && particles(mid).length < particles(high).length && particles(high).length < particles(highest).length,
    'higher effort stops progressively increase particle density')
  // Screen-space velocity (fillSpan / duration) must strictly increase with level.
  const velocity = (ratio, tree) => (ratio === 0 ? 1 : Math.max(0.24, 0.12 + 0.88 * ratio)) / avgDuration(tree)
  assert.ok(velocity(0, low) < velocity(1 / 3, mid) && velocity(1 / 3, mid) < velocity(2 / 3, high) && velocity(2 / 3, high) < velocity(1, highest),
    'higher effort stops strictly accelerate particle velocity')

  const previews = [], commits = []
  const pointerTrack = SeatSlider({ count: 5, value: 2, onPreview: (value) => previews.push(value), onCommit: (value) => commits.push(value) })
  let measurements = 0
  pointerTrack.props.ref.current = { getBoundingClientRect: () => { measurements++; return { left: 100, width: 380 } } }
  const currentTarget = { setPointerCapture() {}, releasePointerCapture() {} }
  for (const clientX of [114, 466]) {
    const event = { clientX, pointerId: 1, currentTarget, preventDefault() {} }
    pointerTrack.props.onPointerDown(event)
    pointerTrack.props.onPointerMove(event)
    pointerTrack.props.onPointerMove(event)
    pointerTrack.props.onPointerUp(event)
  }
  assert.deepEqual(previews, [0, 4], 'the thumb centers align with the two end stops')
  assert.deepEqual(commits, [0, 4])
  assert.equal(measurements, 2, 'each drag measures the track once and skips duplicate previews')
})

test('model selector renders context length badges in list and grid views without showing Auto', async () => {
  const groups = [
    {
      id: 'xingchiapi',
      name: 'xingchiapi',
      models: [
        { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', reasoning: { efforts: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }, { id: 'max' }] } },
        { id: 'claude-4', name: 'Claude 4', context: { contextWindow: 200000 }, reasoning: { efforts: [{ id: 'low' }, { id: 'high' }] } },
      ],
    },
  ]
  const harness = mountSeat({
    snapshot: { current: { provider: 'xingchiapi', model: 'gpt-6.3-astra' }, routable: null, groups, failures: [], status: 'ready', pending: null, error: null },
    modelMetadata: {
      'xingchiapi:gpt-6.3-astra': { contextWindow: 262144, inputModalities: ['text', 'image'] },
    },
  })
  await harness.settle()

  let tree = harness.paint('session-ctx')
  assert.doesNotMatch(textOf(tree), /\bAuto\b/, 'collapsed trigger never displays Auto')
  assert.match(textOf(tree), /Low/, 'unspecified effort falls back to the first concrete stop')

  walk(tree, (node) => node.props?.className === 'rs2-trigger').props.onClick()
  tree = harness.paint('session-ctx')
  await harness.settle()
  tree = harness.paint('session-ctx')

  // List view shows 256K from /model-metadata and 200K from inline entry.context
  const listCtxPills = walkAll(tree, (node) => node.props?.className === 'rs2-ctx-pill')
  assert.deepEqual(listCtxPills.map((node) => textOf(node).trim()), ['256K', '200K'])
  assert.doesNotMatch(textOf(tree), /\bAuto\b/, 'open list view never renders Auto')

  // Switch to grid view (Image 4 layout) and confirm badges still render cleanly
  walk(tree, (node) => node.props?.className === 'rs2-view-toggle').props.onClick()
  tree = harness.paint('session-ctx')
  const gridTiles = walkAll(tree, (node) => node.props?.className === 'rs2-tile')
  assert.equal(gridTiles.length, 2)
  assert.deepEqual(walkAll(tree, (node) => node.props?.className === 'rs2-ctx-pill').map((node) => textOf(node).trim()), ['256K', '200K'])
  assert.equal(walk(tree, (node) => node.props?.className === 'rs2-prov-badge'), null, 'grid view provider header omits API badge')
})

/**
 * Regression guard for the "slider has no color" bug and the max-level palette.
 *
 * The seat's stylesheet used `--dsw-alias-brand-primary` as the slider accent.
 * In this host that alias is a MONOCHROME FOREGROUND token, defined in both
 * themes as a near-neutral:
 *   light -> --dsw-static-neutral-bluish-1000 (#0f1115)
 *   dark  -> --dsw-static-neutral-bluish-50   (#f9fafb)
 * Because it always resolves, the blue fallback beside it is dead code and the
 * fill painted near-white over #6e7174 against a #61666b rest track — an 8/255
 * difference that renders as a flat grey bar. The real accent is
 * `--dsw-alias-brand-primary-new-colorprimary-new-color`.
 */
test('the seat slider paints its fill with the real accent token, never the monochrome brand-primary alias', () => {
  const source = renderClient()

  // The accent must be the -new-color token, and must carry a literal blue
  // fallback: an undefined var() would void the whole gradient.
  const accent = source.match(/var SEAT_ACCENT = '([^']+)'/)
  assert.ok(accent, 'SEAT_ACCENT must be defined as a single-quoted constant')
  assert.match(accent[1], /--dsw-alias-brand-primary-new-colorprimary-new-color/,
    'the accent must use the real brand token')
  assert.match(accent[1], /#4176e6/, 'the accent must keep a literal fallback for hosts without the token')
  assert.match(source, /var SEAT_BLUE = 'color-mix\(in srgb, ' \+ SEAT_ACCENT \+ ' 20%, #0068c8\)'/,
    'the reference blue is mixed with the real host accent')

  // `brand-primary` must not appear with a closing paren (i.e. used as a value)
  // anywhere in the stylesheet. `-brand-primary-new-color...` is a different
  // token and is the only permitted mention.
  const cssStart = source.indexOf('var SEAT_CSS = [')
  const cssEnd = source.indexOf("].join('\\n')", cssStart)
  assert.ok(cssStart > 0 && cssEnd > cssStart, 'SEAT_CSS array literal must be locatable')
  const cssLiteral = source.slice(cssStart, cssEnd)

  const monochromeUses = [...cssLiteral.matchAll(/var\(--dsw-alias-brand-primary\)/g)]
  assert.equal(monochromeUses.length, 0,
    'SEAT_CSS must not use --dsw-alias-brand-primary as a color value: it resolves to a near-neutral in both themes')

  assert.match(cssLiteral, /\.rs2-rail\{[^\n]*border-radius:999px[^\n]*SEAT_TRACK_REST/,
    'the rail keeps rounded ends and a theme-aware neutral rest')
  assert.match(cssLiteral, /\.rs2-fill\{[^\n]*SEAT_BLUE/,
    'the ordinary fill uses the reference blue')
  assert.match(cssLiteral, /\.rs2-fill\{[^\n]*width:calc\(11px \+ \(100% - 22px\) \* var\(--rs2-p,0\)\)/,
    'the lowest fill ends beneath the thumb without a visible blue overflow')
  assert.match(cssLiteral, /\.rs2-fill\{[^\n]*border-radius:999px[^\n]*var\(--rs2-fill,/,
    'below the top stop the fill is one flat colour, with no speckle texture')
  assert.doesNotMatch(cssLiteral, /\.rs2-fill\{[^\n]*radial-gradient/,
    'the white speckles belong to the max stop only, not to every level')
  assert.match(cssLiteral, /\.rs2-knob\{[^\n]*box-sizing:border-box;width:22px;height:22px[^\n]*border-radius:50%/,
    'the white thumb is a 22px circle with its rim inside the box')
  assert.match(cssLiteral, /\.rs2-rail\{[^\n]*inset:2px 0/,
    'the rail and the 22px thumb must keep the same thickness (26px track minus 2px insets)')
  assert.match(cssLiteral, /\.rs2-knob\{[^\n]*border:1px solid/,
    'a crisp rim keeps the round thumb visible against the pale full-strength fill')
  assert.match(cssLiteral, /\.rs2-stream\{[^\n]*animation:rs2-stream-flight[^\n]*linear infinite/,
    'incoming particles fly continuously across the track')
  assert.doesNotMatch(cssLiteral, /\.rs2-menu\{[^\n]*animation:rs2-pop-in/,
    'the menu must not run an opacity<1 pop-in animation that disables backdrop-filter on open')
  assert.match(cssLiteral, /\.rs2-menu\.rs2-menu-unified::before\{background:color-mix\(in srgb,' \+ SEAT_SURFACE \+ ' 90%,' \+ SEAT_MATERIAL \+ '\)\}/,
    'the unified menu backdrop keeps high-opacity frosted coverage so underlying text never flashes through')
  assert.match(cssLiteral, /\.rs2-menu\.rs2-menu-unified\{width:min\(368px,calc\(100vw - 32px\)\)/,
    'list and grid views share the 368px width so model names with vision/context/effort badges stay single-line')
  assert.match(cssLiteral, /\.rs2-option\{position:relative;min-height:36px;padding:6px 32px 6px 10px/,
    'list rows reserve a fixed right lane for the checkmark so selecting a row never shifts or wraps its name')
  assert.match(cssLiteral, /\.rs2-option > \.rs2-check\{position:absolute;right:8px;top:50%;transform:translateY\(-50%\)/,
    'the selected checkmark sits in the reserved right lane without shrinking row content')
})

/**
 * The popover uses the host's translucent menu surface and backdrop blur.
 * SEAT_SURFACE provides an opaque fallback when backdrop filters are unsupported.
 */
test('the advanced selector exposes five page-level themes while blue keeps the brand accent', () => {
  const source = renderClient()
  const palettes = source.match(/var SEAT_PALETTES = \{([\s\S]*?)\n\}/)
  assert.ok(palettes, 'SEAT_PALETTES must be defined as an object literal')
  for (const name of ['red', 'green', 'yellow', 'blue', 'purple']) {
    assert.match(palettes[1], new RegExp(name + ': \\{ swatch: \'#[0-9a-f]{6}\'', 'i'), name + ' needs a swatch color')
  }
  assert.match(source, /var SEAT_COLOR_NAMES = \['red', 'green', 'yellow', 'blue', 'purple'\]/)
  assert.match(source, /var SEAT_THEME_CSS = SEAT_COLOR_NAMES\.map\(function \(name\) \{[\s\S]*?:root\[data-dshus-seat-color="' \+ name \+ '"\] \.rs2-root\{--rs2-accent:/,
    'every palette must generate a page-level theme rule')
  assert.match(palettes[1], /blue: \{ swatch: '#4176e6', accent: SEAT_ACCENT, fill: SEAT_BLUE, mid: '#6569ef', max: SEAT_MAX_ACCENT \}/,
    'the blue theme is the untouched host-brand palette')
  // The themed slots read from the page variables, with the original tokens as
  // fallbacks so a selector mounted before its settings arrive stays branded.
  assert.match(source, /\.rs2-trigger-icon\{[^\n]*var\(--rs2-accent,[^\n]*SEAT_ACCENT/)
  assert.match(source, /\.rs2-curlevel\{[^\n]*var\(--rs2-accent,[^\n]*SEAT_ACCENT/,
    'every level keeps the palette accent, not just the top stop')
  assert.match(source, /\.rs2-curlevel-max\{[^\n]*var\(--rs2-max,[^\n]*SEAT_MAX_ACCENT/,
    'only the top stop tints the headline with the palette max colour')
  assert.match(source, /\.rs2-check\{[^\n]*var\(--rs2-accent,[^\n]*SEAT_ACCENT/)
  assert.match(source, /\.rs2-fill\{[^\n]*var\(--rs2-fill,[^\n]*SEAT_BLUE/)
  assert.match(source, /\.rs2-fill\{[^\n]*var\(--rs2-max,[^\n]*SEAT_MAX_ACCENT/)
  assert.match(source, /seatColors: SEAT_COLOR_NAMES\.map/)
  assert.match(source, /\.dshus-seat-color \{[^\n]*background: var\(--dshus-seat-swatch\)/)
  assert.match(source, /\.dshus-seat-color\[aria-pressed="true"\]/)
})

test('the seat popover paints the theme material, never the mid-grey bg-overlay alias', () => {
  const source = renderClient()

  const material = source.match(/var SEAT_MATERIAL = '([^']+)'/)
  assert.ok(material, 'SEAT_MATERIAL must be defined as a single-quoted constant')
  assert.match(material[1], /--dsw-menu-surface-fill/,
    'the pane must use the host menu-surface fill token')
  assert.match(material[1], /rgba\(67,69,74,\.45\)/,
    'the pane must keep the measured dark literal as a fallback')

  const blur = source.match(/var SEAT_MATERIAL_BLUR = '([^']+)'/)
  assert.ok(blur, 'SEAT_MATERIAL_BLUR must be defined')
  assert.match(blur[1], /--dsw-menu-backdrop-filter/,
    'the pane must use the host backdrop-filter token')

  const cssStart = source.indexOf('var SEAT_CSS = [')
  const cssEnd = source.indexOf("].join('\\n')", cssStart)
  assert.ok(cssStart > 0 && cssEnd > cssStart, 'SEAT_CSS array literal must be locatable')
  const cssLiteral = source.slice(cssStart, cssEnd)

  // The overlay alias is a badge colour and must not paint a menu surface.
  const overlayUses = [...cssLiteral.matchAll(/var\(--dsw-alias-bg-overlay/g)]
  assert.equal(overlayUses.length, 0,
    'SEAT_CSS must not paint with --dsw-alias-bg-overlay: it is #61666b in the dark theme')

  // Both custom properties must be live: the fallback-only case means the pane
  // is not actually translucent in this host.
  assert.ok(/#2c2c2e/.test(source.match(/var SEAT_SURFACE = '([^']+)'/)[1]),
    'SEAT_SURFACE must keep the dark literal for hosts without the layer token')

  // The menu itself must be transparent (the ::before pane paints) and must
  // carry the frosted layer.
  const menuAt = cssLiteral.indexOf('.rs2-menu{')
  assert.ok(menuAt >= 0, 'the .rs2-menu rule must exist')
  const menuRule = cssLiteral.slice(menuAt, cssLiteral.indexOf('\n', menuAt))
  assert.doesNotMatch(menuRule, /background:/,
    'the .rs2-menu box must stay transparent; the ::before layer paints the pane')

  const paneAt = cssLiteral.indexOf('.rs2-menu::before')
  assert.ok(paneAt >= 0, 'the .rs2-menu::before pane rule must exist')
  const paneRule = cssLiteral.slice(paneAt, cssLiteral.indexOf('\n', paneAt))
  assert.match(paneRule, /background:\s*' \+ SEAT_MATERIAL/,
    'the pane must take its fill from SEAT_MATERIAL')
  assert.match(paneRule, /backdrop-filter:\s*' \+ SEAT_MATERIAL_BLUR/,
    'the pane must apply the host backdrop blur')
  // z-index:-1 only stays behind the content if the menu builds a stacking
  // context; without it the pane would cover the rows.
  assert.match(menuRule, /position:absolute/, 'the menu must be positioned')
  assert.match(menuRule, /z-index:\d+/, 'the menu must create a stacking context for the pane')

  // A 45%-alpha pane over nothing is milky, so an opaque fallback is mandatory.
  assert.match(cssLiteral, /@supports not \([\s\S]{0,120}backdrop-filter[\s\S]{0,200}SEAT_SURFACE/,
    'a @supports fallback must restore the opaque surface where blur is unavailable')
})

/**
 * Narrow-screen layout guard.
 *
 * The host composer row measures its children and, when they cannot share a
 * line, sets `data-model-compact`, which flips two inherited custom properties.
 * The official seat collapses to an icon by reading exactly those two variables,
 * so the seat does the same instead of guessing with a viewport breakpoint —
 * a media query cannot know the row also shrinks when the sidebar is open.
 *
 * The popover centers on the complete trigger and is clamped at viewport edges.
 */
test('the seat collapses with the host compact mode and clamps its popover on narrow screens', () => {
  const source = renderClient()

  // The two variables the official model seat consumes.
  assert.match(source, /var SEAT_ICON_DISPLAY = 'var\(--dsh-composer-model-icon-display/,
    'the compact icon must follow the host display variable')
  assert.match(source, /var SEAT_TEXT_DISPLAY = 'var\(--dsh-composer-model-text-display/,
    'the trigger text must follow the host display variable')

  const cssStart = source.indexOf('var SEAT_CSS = [')
  const cssEnd = source.indexOf("].join('\\n')", cssStart)
  const cssLiteral = source.slice(cssStart, cssEnd)
  const rule = (selector) => {
    const at = cssLiteral.indexOf(selector)
    assert.ok(at >= 0, `the ${selector} rule must exist`)
    return cssLiteral.slice(at, cssLiteral.indexOf('\n', at))
  }

  // Compact mode: icon hidden by default, text shown by default.
  assert.match(rule('.rs2-trigger-icon{'), /display:\s*' \+ SEAT_ICON_DISPLAY/,
    'the icon must be driven by the compact variable')
  assert.match(rule('.rs2-trigger-name{'), /display:\s*' \+ SEAT_TEXT_DISPLAY/,
    'the label must be driven by the compact variable')
  assert.match(rule('.rs2-trigger-effort{'), /display:\s*' \+ SEAT_TEXT_DISPLAY/,
    'the effort label must hide with the label, not linger alone')
  assert.match(rule('.rs2-trigger{'), /width:max-content/, 'the trigger must fit the full model name')
  assert.doesNotMatch(rule('.rs2-trigger-name{'), /text-overflow:ellipsis|overflow:hidden/,
    'the model name must never be truncated')
  assert.doesNotMatch(rule('.rs2-optname{'), /text-overflow:ellipsis|overflow:hidden/,
    'model names in the list must wrap instead of showing an ellipsis')
  // The advanced pane is a narrow bubble, so its breadcrumb line clips instead
  // of wrapping (a wrapped two-line header looked broken under a short trigger).
  assert.match(rule('.rs2-menu.rs2-menu-adv .rs2-modeljump-name{'), /text-overflow:ellipsis/,
    'the advanced pane keeps its header on one line inside the narrow card')
  // The level rides directly behind the model name: no hidden sizer, so no dead
  // space between the two texts (and the chevron follows the level).
  assert.doesNotMatch(rule('.rs2-trigger-effort{'), /min-width/,
    'the badge sizes itself from its own text instead of a guessed fixed width')
  assert.doesNotMatch(source, /longestLabel/,
    'no hidden sizer reserves width between the model name and the level')
  assert.match(rule('.rs2-trigger-effort{'), /margin-left:4px/,
    'the level sits a hair behind the model name')
  assert.match(rule('.rs2-trigger-effort{'), /color:var\(--rs2-accent,/,
    'every level is tinted, not just the high stop')
  assert.doesNotMatch(rule('.rs2-trigger-effort{'), /label-caption/,
    'the collapsed badge is not the neutral caption colour')
  assert.match(rule('.rs2-trigger-effort.rs2-effort-max{'), /var\(--rs2-max,/,
    'the top stop leans into the max colour like the card headline')

  // The trigger must still be reachable when it collapses to a bare icon.
  assert.match(rule('.rs2-trigger{'), /min-width/, 'the collapsed trigger needs a hit target')

  // Width follows the official `width:max-content` + viewport clamp pattern so
  // the popover never exceeds the window it is clamped to.
  const menu = rule('.rs2-menu{')
  assert.match(menu, /width:max-content/, 'the menu sizes to its content like the host menu')
  assert.match(menu, /min-width:min\(200px,calc\(100vw - 32px\)\)/,
    'the menu keeps a narrow floor that still clamps to the viewport')
  assert.match(menu, /max-width:min\(300px,calc\(100vw - 32px\)\)/,
    'the model list never grows past the host cap or the viewport')
  assert.match(rule('.rs2-menu.rs2-menu-adv{'), /max-width:min\(224px,calc\(100vw - 32px\)\)/,
    'the advanced pane is a compact bubble: 224px instead of a 300px panel')
  assert.match(rule('.rs2-sliderbox{'), /width:208px/,
    'the slider row gives the advanced pane its floor so the menu cannot collapse')
  assert.match(menu, /box-sizing:border-box/,
    'the viewport width limit must include menu padding')
  assert.match(menu, /left:50%;transform:translateX\(-50%\)/,
    'the menu must open around the trigger center')
  assert.doesNotMatch(menu, /right:0/, 'the menu must not anchor to the trigger right edge')

  // The inline clamp must exist and be wired to the open state.
  assert.match(source, /querySelector\('\.rs2-menu'\)/, 'the popover must be measured for clamping')
  assert.match(source, /translateX\(calc\(-50% \+ /, 'edge clamping must preserve centering around the trigger')
  assert.match(source, /addEventListener\('resize', apply\)/, 'clamping must re-run on resize')
  assert.match(source, /removeEventListener\('resize', apply\)/, 'the resize listener must be cleaned up')
})

/**
 * Behavioural test for the viewport-clamp math. `seatClamp` is pure and lives at
 * module scope, so it is extracted and evaluated directly rather than driven
 * through the frozen React mock.
 */
test('the popover clamp keeps the panel inside the viewport at every width', () => {
  const source = renderClient()
  const at = source.indexOf('function seatClamp')
  assert.ok(at >= 0, 'seatClamp must be defined')
  // The function ends at the first line that is exactly two spaces + }.
  const end = source.indexOf('\n    }', at)
  assert.ok(end > at, 'seatClamp body must be locatable')
  const seatClamp = new Function(source.slice(at, end + 6) + '; return seatClamp')()

  const box = (left, right, top, height) => ({ left, right, width: right - left, top, height })
  const M = 12

  // Fits: no correction at all, so the caller leaves both styles unset.
  assert.deepEqual(seatClamp(box(100, 340, 100, 300), 1000, 800, M), { shift: 0, maxHeight: null })

  // A left-edge overflow shifts the panel right.
  {
    const fix = seatClamp(box(-40, 200, 100, 300), 400, 800, M)
    assert.equal(fix.shift, 52, 'a panel past the left margin must slide right by the overflow')
    assert.equal(200 + fix.shift <= 400 - M, true, 'the corrected panel must clear the right margin')
  }

  // Overflows the RIGHT edge: slide left.
  {
    const fix = seatClamp(box(300, 380, 100, 300), 360, 800, M)
    assert.equal(fix.shift, (360 - M) - 380, 'a panel past the right margin must slide left')
    assert.equal(300 + fix.shift >= M, true, 'the corrected panel must clear the left margin')
  }

  // Wider than the usable width: pin the left edge (no oscillation).
  {
    const fix = seatClamp(box(50, 500, 100, 300), 320, 800, M)
    assert.equal(fix.shift, M - 50, 'an oversized panel must pin to the left margin')
  }

  // Grows upward past the top edge: cap the height by exactly the overflow.
  {
    const fix = seatClamp(box(100, 340, -30, 300), 1000, 800, M)
    assert.equal(fix.shift, 0, 'a vertical overflow must not move the panel sideways')
    assert.equal(fix.maxHeight, 300 - (M - (-30)), 'the height cap must cancel the top overflow')
  }

  // A hostile measurement must not throw or emit NaN/Infinity.
  for (const bad of [[null, 800, 600], [box(0, 0, 0, 0), 800, 600], [box(10, 200, 10, 100), 0, 0], [box(10, 200, 10, 100), NaN, 600]]) {
    const fix = seatClamp(bad[0], bad[1], bad[2], M)
    assert.equal(Number.isFinite(fix.shift), true, 'shift must stay finite for ' + JSON.stringify(bad.slice(1)))
    assert.equal(fix.maxHeight === null || Number.isFinite(fix.maxHeight), true, 'maxHeight must stay finite')
  }

  // A tiny viewport must still leave a usable (non-negative) panel.
  {
    const fix = seatClamp(box(0, 90, 5, 40), 100, 120, M)
    assert.equal(fix.shift, M, 'a tiny viewport still pins to the margin')
    assert.equal(fix.maxHeight === null || fix.maxHeight >= 120, true, 'a tiny viewport keeps a usable height')
  }
})


/**
 * The request log is one table reused in two panels (dashboard section and the
 * usage module). Its column alignment therefore lives on the table class, not on
 * the hosting panel, and it centres every column so the header sits over the
 * middle of its values.
 */
test('the request log centres a column header over its cells', () => {
  const source = renderClient()

  assert.match(source,
    /\.dshus-table\.dshus-logs-table th, \.dshus-table\.dshus-logs-table td \{ text-align: center; \}/,
    'one table-level rule centres both the header and its cells')
  assert.doesNotMatch(source, /\.dshus-table\.dshus-logs-table th\.dshus-log-col-num[^}]*text-align: right/,
    'numeric columns must not fall back to a right edge while the rest is centred')
  assert.doesNotMatch(source, /\.dshus-dash-logs \.dshus-table th\.dshus-log-col/,
    'alignment must not be re-declared per panel: one table-level rule has to win')
  assert.doesNotMatch(source, /\.dshus-logs-module \.dshus-table th\.dshus-log-col/,
    'alignment must not be re-declared per panel: one table-level rule has to win')
})

/**
 * The stylesheet rule is not enough on its own: the host styles `th` too, and a
 * panel CSS surprise once left the header offset from its values. Every cell of
 * the request log must carry the alignment inline so header and value share one
 * axis no matter which stylesheet wins.
 */
test('the request log cells carry their alignment inline, header and value alike', () => {
  const source = renderClient()
  const alignAt = source.indexOf('var LOG_CELL_ALIGN = ')
  assert.ok(alignAt >= 0, 'LOG_CELL_ALIGN must be defined')
  const alignLine = source.slice(alignAt, source.indexOf('\n', alignAt))

  const headAt = source.indexOf('function logTableHead')
  const rowAt = source.indexOf('function logRowElement')
  assert.ok(headAt >= 0 && rowAt >= 0, 'both request-log renderers must be locatable')
  const headEnd = source.indexOf('\n    }', headAt)
  const rowEnd = source.indexOf('\n    }', rowAt)

  const scope = [
    alignLine,
    source.slice(headAt, headEnd + 6),
    source.slice(rowAt, rowEnd + 6),
    'return { logTableHead: logTableHead, logRowElement: logRowElement }',
  ].join('\n')
  const identity = (value) => String(value)
  const React = { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) }
  const render = new Function('React', 't', 'fmt', 'fmtExact', 'fmtInTz', 'fmtCost', 'LOCAL_TZ', scope)
  const log = render(React, (key) => key, identity, identity, identity, identity, 'UTC')

  const headers = log.logTableHead().children[0].children[0]
  const row = log.logRowElement({
    time: 0, title: 'Session', provider: 'p', model: 'm', cost: 0.1,
    inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, tokensPerSecond: 40, ttftMs: 500,
  }, 0)

  assert.equal(headers.length, 10, 'every column has a header')
  assert.equal(row.children.length, 10, 'every column has a value')
  ;[headers, row.children].forEach((cells, side) => {
    cells.forEach((cell, index) => {
      assert.equal(cell.props.style?.textAlign, 'center',
        (side === 0 ? 'header ' : 'value ') + index + ' must be centred like the rest of its column')
    })
  })
})

test('model provider picker keeps keyboard focus and scrolling local', () => {
  let plugin, section, hooks, hookIndex = 0, effects = []
  const stores = new Map(), documentEvents = new Map(), windowEvents = new Map()
  const port = { parentElement: null, style: { scrollbarGutter: 'auto' }, scrollTop: 275, getBoundingClientRect: () => ({ top: 0, bottom: 420 }) }
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
    useState(initial) { const index = hookIndex++, current = hooks; if (!(index in current)) current[index] = initial; return [current[index], value => { current[index] = typeof value === 'function' ? value(current[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(callback) { effects.push(callback) },
  }
  vm.runInNewContext(bundle, {
    window: {
      dshDesktop: desktopBridge,
      innerHeight: 420, localStorage: { getItem: () => null },
      getComputedStyle: node => ({ overflowY: node === port ? 'auto' : 'visible' }),
      __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } },
      addEventListener: (name, callback) => windowEvents.set(name, callback),
      removeEventListener: name => windowEvents.delete(name),
    },
    document: {
      getElementById: () => null, createElement: () => ({}), head: { appendChild() {} },
      addEventListener: (name, callback) => documentEvents.set(name, callback),
      removeEventListener: name => documentEvents.delete(name),
    }, console, URLSearchParams,
  })
  plugin.apply({ get: () => ({ inject: (_name, callback) => callback(), register: (meta, render) => { if (meta.name === 'settings.section') section = render({}); return () => {} } }), effect: callback => callback() })
  const render = (type, props) => { hooks = stores.get(type) || []; stores.set(type, hooks); hookIndex = 0; effects = []; return type(props) }
  const pickerElement = { type: plugin.__components.ProviderPicker }
  const options = [
    { value: '', name: '选择已有供应商' }, { value: 'google', name: 'Google' }, { value: 'gorouter', name: 'Gorouter' },
    { value: 'tokenbom', name: 'Tokenbom', source: '已保存自定义查询' }, { value: 'tokenbom2', name: 'Tokenbom2' },
    ...Array.from({ length: 15 }, (_, i) => ({ value: 'other-' + i, name: 'Other ' + i })),
  ]
  const chosen = []
  const props = { id: 'picker', labelId: 'label', value: '', disabled: false, options, onChange(value) { chosen.push(value); props.value = value } }
  const renderPicker = () => render(pickerElement.type, props)
  let tree = renderPicker()
  tree.props.ref.current = { parentElement: port, getBoundingClientRect: () => ({ top: 280, bottom: 314 }), closest: () => null, contains: target => target === 'inside' }
  const trigger = () => walk(tree, node => node.props?.role === 'combobox')
  const key = value => {
    const event = { key: value, prevented: false, stopped: false, preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true } }
    trigger().props.onKeyDown(event); tree = renderPicker(); return event
  }
  trigger().props.onClick(); tree = renderPicker()
  const list = walk(tree, node => node.props?.role === 'listbox')
  assert.match(list.props.className, /above/, 'the menu flips above near the scrollport bottom')
  const menu = { scrollTop: 0, clientHeight: 70, children: options.map((_, i) => ({ offsetTop: 4 + i * 34, offsetHeight: 34 })), contains: target => target === menu }
  list.props.ref.current = menu
  port.scrollTop = 135
  assert.equal(key('End').prevented, true)
  assert.equal(trigger().props['aria-activedescendant'], 'picker-list-19')
  effects[1]()
  assert.ok(menu.scrollTop > 0, 'keyboard navigation reveals the last row within the menu')
  assert.equal(port.scrollTop, 135, 'keyboard navigation must not scroll the settings pane')
  assert.equal(key('Escape').stopped, true, 'Escape closes the menu without closing the host modal')
  assert.equal(trigger().props['aria-expanded'], false)
  assert.deepEqual(chosen, [], 'navigation and Escape do not change the provider')
  key('t'); assert.equal(trigger().props['aria-activedescendant'], 'picker-list-3')
  key('o'); assert.equal(trigger().props['aria-activedescendant'], 'picker-list-3', 'continuing a prefix keeps its current match')
  key('Enter'); assert.deepEqual(chosen, ['tokenbom'])
  key('g'); assert.equal(trigger().props['aria-activedescendant'], 'picker-list-1', 'a new selection starts a fresh typeahead search')
  key('g'); assert.equal(trigger().props['aria-activedescendant'], 'picker-list-2', 'repeated initials cycle through matching providers')
  key('Tab'); assert.equal(trigger().props['aria-expanded'], false)
  key('ArrowDown')
  const removeListeners = effects[0]()
  documentEvents.get('scroll')({ target: menu }); tree = renderPicker()
  assert.equal(trigger().props['aria-expanded'], true, 'scrolling the menu leaves it open')
  documentEvents.get('pointerdown')({ target: 'outside' }); tree = renderPicker()
  assert.equal(trigger().props['aria-expanded'], false, 'clicking outside dismisses the menu')
  removeListeners()
  assert.equal(documentEvents.size + windowEvents.size, 0, 'dismissal listeners are cleaned up')
  key('ArrowDown'); props.disabled = true; tree = renderPicker()
  walk(tree, node => node.props?.role === 'option' && node.props['data-value'] === 'google').props.onClick({ stopPropagation() {} })
  assert.deepEqual(chosen, ['tokenbom'], 'disabled rows cannot select while their menu is closing')
  effects[2](); tree = renderPicker(); key('ArrowDown')
  assert.equal(trigger().props['aria-expanded'], false)

  assert.equal(port.style.scrollbarGutter, 'auto', 'unmounting restores the host scrollbar setting')
})

/**
 * `dsh.client.inject` in package.json is what makes the host wait for the slot
 * service, but a host that activates this plugin early (no inject gate, or a
 * slot service created a frame later) must not leave the user with no seat and
 * no settings section: mounting is retried instead of abandoned.
 */
test('the client half mounts once the slot service appears instead of giving up on an early activation', () => {
  let plugin
  const timers = [], metas = [], styles = new Map()
  const React = {
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
    useState: (value) => [value, () => {}], useRef: (value) => ({ current: value }), useEffect() {},
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  vm.runInNewContext(bundle, {
    setInterval: () => 0, clearInterval() {}, URLSearchParams, console,
    window: { dshDesktop: desktopBridge, localStorage: { getItem: () => null, setItem() {} }, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } } },
    document: {
      getElementById: (id) => styles.get(id) || null,
      createElement: () => ({ dataset: {}, remove() { styles.delete(this.id) } }),
      head: { appendChild(style) { styles.set(style.id, style) } },
      addEventListener() {}, removeEventListener() {},
    },
    fetch: async () => ({ ok: true, json: async () => ({ ok: true }) }),
  })
  const slots = {
    inject: (_name, callback) => { callback(); return () => {} },
    register: (meta) => { metas.push(meta); return () => {} },
  }
  let available = false
  plugin.apply({
    get: (name) => (name === 'slots' ? available ? slots : undefined : undefined),
    effect: (callback) => callback(),
    timeout: (fn) => { timers.push(fn); return () => {} },
  })
  assert.equal(metas.length, 0, 'nothing mounts while the slot service is still missing')
  assert.ok(timers.length > 0, 'the mount is retried on a timer rather than abandoned')
  available = true
  for (const fire of timers.splice(0)) fire()
  assert.deepEqual(metas.map((meta) => meta.name), ['settings.section', 'sidebar.footer.action', 'shell.overlay', 'conversation.hero.brand.mark'], 'the UI mounts as soon as the service appears')
})

/**
 * The official `modelDirectories.directoryFor()` runs on its caller's context
 * and reads `ctx.sessions` / `ctx.remote.session` there. The cordis guard
 * denies undeclared services, and a throw inside the slot's `inject` callback
 * retires the seat from its cell — the official selector then keeps the
 * composer with no visible error. The seat therefore registers on a child
 * fiber that declares those services. `modelDirectories` itself stays scoped:
 * hard-injecting it would keep the settings section from mounting on hosts
 * without the official selector.
 */
test('the composer seat declares every service directoryFor reads without hard-injecting modelDirectories', () => {
  let plugin
  const React = {
    Fragment: 'Fragment',
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
    useState: (value) => [value, () => {}], useRef: (value) => ({ current: value }), useEffect() {},
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  const cache = new Map([['dsh-usage-stats-advanced-model-select', '1']])
  const localStorage = { getItem: (key) => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) }
  vm.runInNewContext(bundle, {
    setInterval: () => 0, clearInterval() {}, URLSearchParams, console,
    window: { dshDesktop: desktopBridge, localStorage, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } } },
    localStorage,
    document: { getElementById: () => null, createElement: () => ({ dataset: {} }), head: { appendChild() {} }, addEventListener() {}, removeEventListener() {} },
    fetch: (url) => isSeatDiag(url) ? Promise.resolve({ ok: true, json: async () => ({ ok: true }) }) : new Promise(() => {}),
  })
  const entries = []
  const slots = {
    inject: (_name, callback) => { callback(); return () => {} },
    register: (meta) => { entries.push(meta); return () => {} },
  }
  const models = { directoryFor: () => ({ store: {}, load() {}, select() {} }) }
  const sessions = { subagentAddress: () => undefined }
  const remote = { session: {} }
  const scopedCalls = []
  const ctx = {
    get: (name) => (name === 'slots' ? slots
      : name === 'modelDirectories' ? models
        : name === 'sessions' ? sessions
          : name === 'remote' ? remote : undefined),
    remote,
    effect: (callback) => callback(),
    timeout: () => () => {},
    inject: (deps, callback) => { scopedCalls.push(deps); callback(ctx); return { dispose() {} } },
  }
  plugin.apply(ctx)
  const scopedDeps = scopedCalls.find((deps) => deps.includes('modelDirectories'))
  assert.ok(scopedDeps, 'the seat registers on a scoped fiber once its services exist')
  for (const service of ['modelDirectories', 'sessions', 'remote', 'remote.session']) {
    assert.ok(scopedDeps.includes(service), `the seat's fiber must declare "${service}" or directoryFor abdicates to the official selector`)
  }
  assert.ok(entries.some((entry) => entry.name === 'conversation.input.model'), 'the seat takes the composer cell')
  for (const service of ['slots', 'sessions', 'remote', 'remote.session', 'locale', 'timer']) {
    assert.ok(plugin.inject.includes(service), `the client must inject "${service}" for directoryFor callers on its own fiber`)
  }
  assert.ok(!plugin.inject.includes('modelDirectories'),
    'modelDirectories must stay optional so the settings section mounts without the official selector')
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const dependency of ['@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-client-ui-model-selection', '@deepseek-ai/dsh-client-ui-renderer', '@deepseek-ai/dsh-client-ui-session']) {
    assert.ok(pkg.dsh.client.inject.includes(dependency), `dsh.client.inject must load ${dependency} before this bundle`)
  }
})

test('optical UI ships four skins, six accents, liquid vial, usage insights and 2D model grid', async () => {
  const source = renderClient()
  for (const theme of ['obsidian', 'warm', 'crystal']) {
    assert.match(source, new RegExp(`data-dshus-theme="${theme}"`), `missing CSS skin for ${theme}`)
  }
  for (const accent of ['cobalt', 'iris', 'emerald', 'amber', 'mono']) {
    assert.match(source, new RegExp(`data-dshus-accent="${accent}"`), `missing CSS accent for ${accent}`)
  }
  assert.match(source, /\.dshus-vial-wrap\s*\{/, 'optical liquid vial styles must exist')
  assert.match(source, /\.dshus-insights\s*\{/, 'usage insights ribbon styles must exist')
  assert.match(source, /\.dshus-health-pill\s*\{/, 'quota health pill styles must exist')
  assert.doesNotMatch(source, /\.rs2-auto \.rs2-rail\{/, 'auto stop style is removed along with the Auto effort stop')
  assert.match(source, /\.rs2-ctx-pill\{/, 'model context length pill style must exist')
  assert.match(source, /\.rs2-grid\{/, '2D compact tile grid style must exist')

  let plugin, section, hookIndex = 0, hooks, effects = []
  const stores = new Map(), requests = [], pageDataset = {}
  const settings = { autoQuota: false, intervalMinutes: 60, uiTheme: 'host', uiAccent: 'auto', customQueries: [] }
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
    useState(initial) { const index = hookIndex++, current = hooks; if (!(index in current)) current[index] = typeof initial === 'function' ? initial() : initial; return [current[index], (value) => { current[index] = typeof value === 'function' ? value(current[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(callback) { effects.push(callback) },
  }
  vm.runInNewContext(bundle, {
    window: { dshDesktop: desktopBridge, localStorage: { getItem: () => null, setItem() {} }, __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } } },
    document: { documentElement: { dataset: pageDataset }, getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
    console, URLSearchParams, setInterval: () => 0, clearInterval() {},
    fetch: async (url, options = {}) => {
      if (isSeatDiag(url)) return { ok: true, json: async () => ({ ok: true }) }
      requests.push({ url, options })
      if (url.endsWith('/controls')) {
        if (options.method === 'POST') Object.assign(settings, JSON.parse(options.body))
        return { ok: true, json: async () => ({ ok: true, settings: structuredClone(settings) }) }
      }
      if (url.endsWith('/quota-providers')) return { ok: true, json: async () => ({ ok: true, providers: [] }) }
      if (url.includes('/model-metadata')) {
        return { ok: true, json: async () => ({ ok: true, models: modelMetadata || {} }) }
      }
      return { ok: true, json: async () => ({ ok: true, totals: null, byDay: [], byHour: [], byModel: [] }) }
    },
  })
  plugin.apply({ get: () => ({ inject: (_name, callback) => callback(), register: (meta, render) => { if (meta.name === 'settings.section') section = render({}); return () => {} } }), effect: (callback) => callback() })
  const render = (type, props) => { hooks = stores.get(type) || []; stores.set(type, hooks); hookIndex = 0; effects = []; return type(props) }
  const settle = () => new Promise((resolve) => setImmediate(resolve))
  render(section.type, { ...section.props, embedded: true })
  effects[1]()
  await settle()
  const renderControl = () => {
    const el = walk(render(section.type, { ...section.props, embedded: true }), (node) => node.type?.name === 'ControlsPanel')
    return render(el.type, el.props)
  }
  let panel = renderControl()
  const skinPills = walkAll(panel, (node) => node.type === 'button' && node.props?.className === 'dshus-theme-pill')
  const accentSwatches = walkAll(panel, (node) => node.type === 'button' && node.props?.className === 'dshus-accent-swatch')
  assert.equal(skinPills.length, 4, 'four appearance skins are offered')
  assert.equal(accentSwatches.length, 6, 'six accent presets are offered')
  skinPills[1].props.onClick() // 深空黑曜
  await settle()
  assert.equal(settings.uiTheme, 'obsidian')
  assert.equal(pageDataset.dshusTheme, 'obsidian')
  accentSwatches[2].props.onClick() // 鸢尾紫
  await settle()
  assert.equal(settings.uiAccent, 'iris')
  assert.equal(pageDataset.dshusAccent, 'iris')
})

test('new-session home overview card renders Image-5 layout with 3 tabs, 6 KPIs, heatmap and lazy cached quotas', async () => {
  let plugin
  let hooks = [], hookIndex = 0, effects = []
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial; return [hooks[index], (value) => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(cb) { effects.push(cb) },
  }
  vm.runInNewContext(bundle, {
    window: { dshDesktop: desktopBridge, localStorage: { getItem: () => null, setItem() {} }, __ModuleLoader__: { load(def) { plugin = def.factory(() => React) } } },
    document: { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
    console, URLSearchParams, setInterval: () => 0, clearInterval() {},
  })
  const calls = { stats: [], providerQuotas: [], accountQuotas: [] }
  const api = {
    stats: async (opts) => {
      calls.stats.push(opts)
      return {
        ok: true,
        sessions: 13,
        sessionsWithUsage: 12,
        totals: { billed: 29_000_000, calls: 287, inputTokens: 1_500_000, outputTokens: 500_000, cacheReadTokens: 27_000_000, cacheWriteTokens: 0 },
        overview: { usedDays: 9, currentStreak: 4, cacheHitRate: 0.947, recentModel: { model: 'deepseek-v4.1-flash', calls: 120, providers: ['deepseek'] } },
        byDay: [{ date: '2026-12-10', billed: 5_000_000, calls: 40 }],
        byModel: [
          { key: 'deepseek:deepseek-v4.1-flash', provider: 'deepseek', model: 'deepseek-v4.1-flash', billed: 20_000_000, calls: 200 },
          { key: 'hiyo2:claude-sonnet-4', provider: 'hiyo2', model: 'claude-sonnet-4', billed: 9_000_000, calls: 87 },
        ],
      }
    },
    providerQuotas: async (opts) => {
      calls.providerQuotas.push(opts)
      return { ok: true, quotas: [{ provider: 'deepseek', name: 'DeepSeek', metrics: [{ kind: 'amount', label: '账户可用余额', remaining: 42.5, currency: 'CNY' }] }] }
    },
    accountQuotas: async (opts) => {
      calls.accountQuotas.push(opts)
      return { ok: true, accounts: [], channels: [], quotas: [] }
    },
  }
  const { NewSessionHomeCard } = plugin.__components
  const renderCard = () => {
    hookIndex = 0
    effects = []
    const tree = NewSessionHomeCard({ api, appearance: { theme: 'host', accent: 'auto' }, maxHeight: 480 })
    const run = effects.slice()
    effects = []
    for (const fn of run) fn()
    return tree
  }
  const settle = () => new Promise((r) => setImmediate(r))
  renderCard()
  await settle()
  let tree = renderCard()

  // 3 tabs + 3 time filter buttons
  const tabs = walkAll(tree, (n) => n.props?.role === 'tab')
  assert.deepEqual(tabs.map((n) => textOf(n).trim()), ['概览', '模型', '模型配额'])
  const ranges = walkAll(tree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('dshus-home-range-btn'))
  assert.deepEqual(ranges.map((n) => textOf(n).trim()), ['全部', '30 天', '7 天'])

  // 6 Bento KPIs + 20-week heatmap + literary metaphor + local-only note
  const kpis = walkAll(tree, (n) => n.props?.className === 'dshus-home-kpi')
  assert.equal(kpis.length, 6, 'overview tab displays 6 Bento KPI cards matching Image 5')
  assert.match(textOf(kpis), /会话数[\s\S]*13[\s\S]*调用数[\s\S]*287[\s\S]*Token 总量[\s\S]*活跃天数[\s\S]*9[\s\S]*缓存命中率[\s\S]*最常用模型[\s\S]*deepseek-v4\.1-flash/)
  assert.equal(walkAll(tree, (n) => n.props?.className === 'dshus-home-heat-col').length, 24, 'compact heatmap shows 24 weeks')
  assert.equal(walkAll(tree, (n) => n.props?.className === 'dshus-home-heat-cell').length, 168, 'compact heatmap shows 24x7 day cells')
  assert.ok(walk(tree, (n) => typeof n.type === 'function' && n.type.name === 'TokenMetaphorLine'), 'renders literary token metaphor line')
  assert.match(textOf(tree), /仅统计本机已保存会话（不含云端）/)

  // Privacy/cost safety: mounting the overview card NEVER calls providerQuotas or accountQuotas
  assert.equal(calls.providerQuotas.length, 0, 'mounting home overview must not query quotas')
  assert.equal(calls.accountQuotas.length, 0, 'mounting home overview must not query account quotas')

  // Switch to 模型 tab
  tabs[1].props.onClick()
  tree = renderCard()
  const modelRows = walkAll(tree, (n) => n.props?.className === 'dshus-home-model-row')
  assert.equal(modelRows.length, 2, '模型 tab lists merged model breakdown')
  assert.match(textOf(modelRows[0]), /deepseek-v4\.1-flash/)

  // Switch to 模型配额 tab -> lazily reads cached snapshots ONLY (fresh: false)
  walkAll(tree, (n) => n.props?.role === 'tab')[2].props.onClick()
  renderCard()
  await settle()
  tree = renderCard()
  assert.equal(calls.providerQuotas.length, 1)
  assert.equal(calls.providerQuotas[0].fresh, false, 'opening 模型配额 reads cached quotas without triggering upstream billing probes')
  assert.match(textOf(tree), /DeepSeek[\s\S]*¥42\.50/)

  // When archived history exceeds currently open sessions (e.g. 49 open, 896 total with usage), display total + active/archived split
  const { NewSessionHomeOverlay } = plugin.__components
  assert.equal(NewSessionHomeOverlay({ api }), null, 'overlay stays hidden until hero stage bounds are measured so it never flashes at top-left (0,0)')
  const archivedApi = {
    stats: async () => ({
      ok: true,
      sessions: 49,
      sessionsWithUsage: 896,
      totals: { billed: 11_250_000_000, calls: 67874, inputTokens: 1_000_000_000, outputTokens: 100_000_000, cacheReadTokens: 10_150_000_000, cacheWriteTokens: 0 },
      overview: { usedDays: 101, currentStreak: 1, cacheHitRate: 0.914 },
      byDay: [],
      byModel: [{ key: 'ds:deepseek-v4.1-flash', provider: 'ds', model: 'deepseek-v4.1-flash', billed: 11_250_000_000, calls: 25387 }],
    }),
  }
  hooks = []
  const renderArchived = () => {
    hookIndex = 0
    effects = []
    const out = NewSessionHomeCard({ api: archivedApi, appearance: { theme: 'host', accent: 'auto' }, maxHeight: 460 })
    const run = effects.slice()
    effects = []
    for (const fn of run) fn()
    return out
  }
  renderArchived()
  await settle()
  const archivedTree = renderArchived()
  const firstKpi = walkAll(archivedTree, (n) => n.props?.className === 'dshus-home-kpi')[0]
  assert.match(textOf(firstKpi), /896/, 'total sessions count reflects all saved sessions rather than only active ones')
  assert.match(textOf(firstKpi), /当前 49 · 归档 847/, 'subtext cleanly splits active vs archived sessions like Image 5')
  const metaphorEl = walk(archivedTree, (n) => typeof n.type === 'function' && n.type.name === 'TokenMetaphorLine')
  assert.match(textOf(metaphorEl.type(metaphorEl.props)), /11\.3 套《四库全书》/, 'billion-scale token metaphor cites Siku Quanshu')
})

test('hero swimming whale canvas mounts behind hero UI, spawns ripples on blank canvas clicks, and respects disabled state', () => {
  const source = renderClient()
  assert.match(source, /\.dshus-whale-stage\s*\{[^}]*z-index:\s*-1;[^}]*pointer-events:\s*none/, 'whale stage sits behind hero text and never intercepts clicks')
  assert.match(source, /\[data-dshus-hero-watermark="1"\]\s*\{[^}]*opacity:\s*0\s*!important/, 'static host watermark fades out while swimming whale is active')

  let plugin
  let hooks = [], hookIndex = 0, effects = []
  const listeners = new Map()
  const drawCalls = { arc: 0, stroke: 0, fill: 0, fillText: 0, clearRect: 0 }
  const fakeCtx2d = {
    setTransform() {},
    clearRect() { drawCalls.clearRect++ },
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() { drawCalls.arc++ },
    fill() { drawCalls.fill++ },
    fillText() { drawCalls.fillText++ },
    stroke() { drawCalls.stroke++ },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }
  const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx2d }
  const rafQueue = []
  const timers = []
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial; return [hooks[index], (value) => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value }] },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(cb) { effects.push(cb) },
  }
  vm.runInNewContext(bundle, {
    window: {
      dshDesktop: desktopBridge,
      devicePixelRatio: 1,
      innerWidth: 1440,
      innerHeight: 860,
      localStorage: { getItem: () => null, setItem() {} },
      requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length },
      cancelAnimationFrame() {},
      __ModuleLoader__: { load(def) { plugin = def.factory(() => React) } },
    },
    document: {
      hidden: false,
      body: {},
      getElementById: () => null,
      createElement: () => ({}),
      head: { appendChild() {} },
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: (type) => listeners.delete(type),
    },
    setTimeout: (fn) => { timers.push(fn); return timers.length },
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    console,
    URLSearchParams,
  })

  const { HeroWhaleCanvas } = plugin.__components
  const box = { left: 250, width: 1190, stageTop: 40, stageBottom: 860, whaleLeft: 250, whaleTop: 40, whaleWidth: 1190, whaleHeight: 820, whaleViewLeft: 250, whaleViewTop: 40 }
  assert.equal(HeroWhaleCanvas({ box, enabled: false }), null, 'disabled whale renders nothing')

  hookIndex = 0
  effects = []
  const tree = HeroWhaleCanvas({ box, enabled: true })
  assert.equal(tree.props.className, 'dshus-whale-stage')
  const canvasNode = walk(tree, (n) => n.type === 'canvas')
  assert.ok(canvasNode, 'whale stage renders a full-pane canvas')
  canvasNode.props.ref.current = fakeCanvas

  const cleanups = effects.map((fn) => fn()).filter((fn) => typeof fn === 'function')
  assert.ok(listeners.has('pointerdown'), 'attaches passive document pointerdown listener for canvas click ripples')

  // Clicking on a button inside the Home Card is ignored (does not spawn ripples)
  listeners.get('pointerdown')({ button: 0, clientX: 600, clientY: 300, target: { closest: () => ({}) } })
  assert.equal(rafQueue.length, 0, 'clicks on interactive controls do not spawn background ripples')

  // Clicking on the blank conversation canvas spawns a code-matrix ripple and wakes the rAF draw loop
  listeners.get('pointerdown')({ button: 0, clientX: 600, clientY: 300, target: { closest: () => null } })
  assert.equal(rafQueue.length, 1, 'blank canvas click triggers interactive water ripple animation')
  rafQueue.shift()(100)
  rafQueue.shift()(132)
  assert.ok(drawCalls.clearRect >= 2 && drawCalls.fillText > 0 && drawCalls.arc > 0 && drawCalls.stroke > 0, 'ripple frames illuminate code-matrix glyphs and draw hairline concentric rings')

  // Waking the periodic swim timer renders the code-matrix side-profile whale onto the canvas
  const beforeSwimFillText = drawCalls.fillText
  const wakeFn = timers.pop()
  assert.equal(typeof wakeFn, 'function', 'periodic wake timer is scheduled for the swimming whale')
  wakeFn()
  for (let i = 0; i < 6 && rafQueue.length > 0; i++) {
    rafQueue.shift()(200 + i * 40)
  }
  assert.ok(drawCalls.fillText > beforeSwimFillText, 'swimming code-matrix whale renders monospace code characters')

  for (const dispose of cleanups) dispose()
  assert.equal(listeners.has('pointerdown'), false, 'unmounting cleans up pointerdown listener cleanly')

  // Also verify the full offscreen GPU-composited code-sheet + 3D humpback whale sprite pipeline
  let compPlugin
  const compListeners = new Map()
  const compRaf = []
  const compTimers = []
  const compStats = { putImageData: 0, sheetLines: 0, drawImage: 0, sourceIn: 0, hairlines: 0 }
  const makeOffscreenCtx = () => {
    const c = {
      globalCompositeOperation: 'source-over',
      globalAlpha: 1,
      setTransform() {},
      clearRect() {},
      save() {},
      restore() {},
      translate() {},
      rotate() {},
      scale() {},
      beginPath() {},
      arc() { compStats.hairlines++ },
      fill() {},
      fillRect() {},
      stroke() { compStats.hairlines++ },
      fillText() { compStats.sheetLines++ },
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData(img) {
        let nonZero = 0
        for (let i = 3; i < img.data.length; i += 4) if (img.data[i] > 0) nonZero++
        assert.ok(nonZero > 2500, 'baked 3D humpback whale sprite has rich sculptural alpha coverage')
        compStats.putImageData++
      },
      createRadialGradient: () => ({ addColorStop() {} }),
      drawImage() {
        compStats.drawImage++
        if (c.globalCompositeOperation === 'source-in') compStats.sourceIn++
      },
    }
    return c
  }
  const compMainCtx = makeOffscreenCtx()
  const compMainCanvas = { width: 0, height: 0, getContext: () => compMainCtx }
  let compHooks = [], compHookIdx = 0, compEffects = []
  const CompReact = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) { const i = compHookIdx++; if (!(i in compHooks)) compHooks[i] = typeof initial === 'function' ? initial() : initial; return [compHooks[i], (v) => { compHooks[i] = typeof v === 'function' ? v(compHooks[i]) : v }] },
    useRef(initial) { const i = compHookIdx++; if (!(i in compHooks)) compHooks[i] = { current: initial }; return compHooks[i] },
    useEffect(cb) { compEffects.push(cb) },
  }
  vm.runInNewContext(bundle, {
    window: {
      dshDesktop: desktopBridge,
      devicePixelRatio: 1.5,
      innerWidth: 1440,
      innerHeight: 860,
      localStorage: { getItem: () => null, setItem() {} },
      requestAnimationFrame: (fn) => { compRaf.push(fn); return compRaf.length },
      cancelAnimationFrame() {},
      __ModuleLoader__: { load(def) { compPlugin = def.factory(() => CompReact) } },
    },
    document: {
      hidden: false,
      body: {},
      getElementById: () => null,
      createElement: () => { const ctx = makeOffscreenCtx(); return { width: 0, height: 0, getContext: () => ctx } },
      head: { appendChild() {} },
      addEventListener: (type, fn) => compListeners.set(type, fn),
      removeEventListener: (type) => compListeners.delete(type),
    },
    setTimeout: (fn) => { compTimers.push(fn); return compTimers.length },
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    console,
    URLSearchParams,
  })
  const compTree = compPlugin.__components.HeroWhaleCanvas({ box, enabled: true })
  walk(compTree, (n) => n.type === 'canvas').props.ref.current = compMainCanvas
  const compCleanups = compEffects.map((fn) => fn()).filter((fn) => typeof fn === 'function')
  compTimers.pop()()
  compListeners.get('pointerdown')({ button: 0, clientX: 600, clientY: 320, target: { closest: () => null } })
  for (let i = 0; i < 4 && compRaf.length > 0; i++) compRaf.shift()(100 + i * 32)
  assert.equal(compStats.putImageData, 1, 'bakes 3D humpback whale sprite once')
  assert.ok(compStats.sheetLines > 50, 'renders full-pane monospace code sheet offscreen once')
  assert.ok(compStats.sourceIn >= 2 && compStats.drawImage > 40, 'composites 24-strip undulating whale and click ripples through code sheet')
  for (const dispose of compCleanups) dispose()
})

test('hero overview card and whale stage stay centered across sidebar and rightbar toggles through display:contents slots', () => {
  function runScenario(initialSidebar) {
    let plugin
    let hooks = [], hookIndex = 0, effects = []
    const rafQueue = []
    const resizeObservers = []
    const mutationObservers = []
    const listeners = new Map()
    const winW = 1705
    const winH = 1020
    const layout = { sidebar: initialSidebar, rightbar: 0, animating: false }

    function makeNode(name, opts = {}) {
      const attrs = new Map(Object.entries(opts.attrs || {}))
      const node = {
        name,
        tagName: (opts.tag || 'DIV').toUpperCase(),
        style: {
          display: opts.display || 'block',
          setProperty() {},
          removeProperty() {},
        },
        children: [],
        parentElement: null,
        isConnected: true,
        addEventListener(type, fn) { listeners.set(`${name}:${type}`, fn) },
        removeEventListener(type) { listeners.delete(`${name}:${type}`) },
        setAttribute(k, v) { attrs.set(k, String(v)) },
        removeAttribute(k) { attrs.delete(k) },
        hasAttribute(k) { return attrs.has(k) },
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null },
        contains(target) {
          let cur = target
          while (cur) {
            if (cur === node) return true
            cur = cur.parentElement
          }
          return false
        },
        querySelector(selector) {
          if (opts.queryMatch && opts.queryMatch(selector)) return {}
          for (const child of node.children) {
            if (child.querySelector && child.querySelector(selector)) return {}
          }
          return null
        },
        getBoundingClientRect() {
          if (opts.display === 'contents') return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }
          return opts.rect()
        },
      }
      return node
    }
    function append(parent, child) {
      child.parentElement = parent
      parent.children.push(child)
      return child
    }

    const centerLeft = () => layout.sidebar
    const centerWidth = () => winW - layout.sidebar - layout.rightbar
    const heroWidth = () => Math.min(1092, centerWidth())
    const heroLeft = () => centerLeft() + Math.round((centerWidth() - heroWidth()) / 2)

    const body = makeNode('body', { rect: () => ({ left: 0, top: 0, right: winW, bottom: winH, width: winW, height: winH }) })
    const frame = append(body, makeNode('frame', {
      attrs: initialSidebar === 0 ? { 'data-sidebar-collapsed': '' } : {},
      queryMatch: (sel) => sel.includes('[data-rightbar-col]') || (layout.sidebar > 0 && sel.includes('aside')),
      rect: () => ({ left: 0, top: 0, right: winW, bottom: winH, width: winW, height: winH }),
    }))
    const centerCol = append(frame, makeNode('centerCol', {
      rect: () => ({ left: centerLeft(), top: 40, right: centerLeft() + centerWidth(), bottom: winH, width: centerWidth(), height: winH - 40 }),
    }))
    const mainSlot = append(centerCol, makeNode('slot-main', { display: 'contents', attrs: { 'data-slot': 'main' } }))
    const convSlot = append(mainSlot, makeNode('slot-main-conv', { display: 'contents', attrs: { 'data-slot': 'main.conversation' } }))
    const convRoot = append(convSlot, makeNode('convRoot', {
      attrs: { 'data-phase': 'hero' },
      rect: () => ({ left: centerLeft(), top: 40, right: centerLeft() + centerWidth(), bottom: winH, width: centerWidth(), height: winH - 40 }),
    }))
    const contentSlot = append(convRoot, makeNode('slot-content', { display: 'contents', attrs: { 'data-slot': 'conversation.content' } }))
    const convBody = append(contentSlot, makeNode('convBody', {
      attrs: { 'data-conversation-content': '' },
      rect: () => ({ left: centerLeft(), top: 40, right: centerLeft() + centerWidth(), bottom: winH, width: centerWidth(), height: winH - 40 }),
    }))
    const scrollBody = append(convBody, makeNode('scrollBody', {
      attrs: { 'data-conversation-scroll': '' },
      rect: () => ({ left: centerLeft(), top: 40, right: centerLeft() + centerWidth() - 2, bottom: winH, width: centerWidth() - 2, height: winH - 40 }),
    }))
    const composerSeat = append(scrollBody, makeNode('composerSeat', {
      attrs: { 'data-composer-seat': '' },
      rect: () => ({ left: centerLeft(), top: 80, right: centerLeft() + centerWidth() - 2, bottom: 960, width: centerWidth() - 2, height: 880 }),
    }))
    const composerSlot = append(composerSeat, makeNode('slot-composer', { display: 'contents', attrs: { 'data-slot': 'conversation.composer' } }))
    const composerHero = append(composerSlot, makeNode('composerHero', {
      queryMatch: (sel) => sel.includes('textarea'),
      rect: () => ({ left: heroLeft(), top: 80, right: heroLeft() + heroWidth(), bottom: 960, width: heroWidth(), height: 880 }),
    }))
    const headline = append(composerHero, makeNode('headline', {
      rect: () => ({ left: heroLeft(), top: 80, right: heroLeft() + heroWidth(), bottom: 120, width: heroWidth(), height: 40 }),
    }))
    const markEl = append(headline, makeNode('mark', {
      rect: () => ({ left: heroLeft() + Math.round(heroWidth() / 2) - 80, top: 86, right: heroLeft() + Math.round(heroWidth() / 2) - 46, bottom: 116, width: 34, height: 30 }),
    }))
    append(composerHero, makeNode('workspaceRow', {
      rect: () => ({ left: heroLeft(), top: 800, right: heroLeft() + heroWidth(), bottom: 950, width: heroWidth(), height: 150 }),
    }))

    class FakeResizeObserver {
      constructor(cb) { this.cb = cb; this.targets = []; resizeObservers.push(this) }
      observe(el) { this.targets.push(el) }
      disconnect() { this.disconnected = true }
    }
    class FakeMutationObserver {
      constructor(cb) { this.cb = cb; this.targets = []; mutationObservers.push(this) }
      observe(el, opts) { this.targets.push({ el, opts }) }
      disconnect() { this.disconnected = true }
    }
    const React = {
      Fragment: 'Fragment',
      createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
      useState(initial) { const i = hookIndex++; if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial; return [hooks[i], (v) => { hooks[i] = typeof v === 'function' ? v(hooks[i]) : v }] },
      useRef(initial) { const i = hookIndex++; if (!(i in hooks)) hooks[i] = { current: initial }; return hooks[i] },
      useEffect(cb) { effects.push(cb) },
    }
    vm.runInNewContext(bundle, {
      window: {
        dshDesktop: desktopBridge,
        innerWidth: winW,
        innerHeight: winH,
        localStorage: { getItem: () => null, setItem() {} },
        getComputedStyle: (el) => ({ display: el?.style?.display || 'block', position: 'static', transform: 'none', perspective: 'none', filter: 'none', backdropFilter: 'none', contain: 'none' }),
        ResizeObserver: FakeResizeObserver,
        MutationObserver: FakeMutationObserver,
        requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length },
        cancelAnimationFrame() {},
        addEventListener() {},
        removeEventListener() {},
        __ModuleLoader__: { load(def) { plugin = def.factory(() => React) } },
      },
      document: { body, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 0,
      clearInterval() {},
      console,
      URLSearchParams,
    })

    const api = { stats: async () => ({ ok: true }) }
    const { HeroBrandAnchor, NewSessionHomeOverlay } = plugin.__components
    const renderAnchor = () => {
      hookIndex = 0
      effects = []
      return HeroBrandAnchor({ size: 34, api })
    }
    const anchorTree = renderAnchor()
    const markNode = walk(anchorTree, (n) => n.props?.className === 'dshus-hero-mark')
    markNode.props.ref.current = markEl
    const cleanups = effects.map((fn) => fn()).filter((fn) => typeof fn === 'function')
    while (rafQueue.length > 0) rafQueue.shift()(16)

    // Mount NewSessionHomeOverlay once so its useHomeHeroState subscription stays live like real React
    hookIndex = 100
    effects = []
    NewSessionHomeOverlay({ api })
    for (const fn of effects) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
    }

    const readOverlay = () => {
      hookIndex = 100
      effects = []
      const ov = NewSessionHomeOverlay({ api })
      const left = Number.parseFloat(ov.props.style.left)
      const width = Number.parseFloat(ov.props.style.width)
      hookIndex = 0
      effects = []
      const tree = HeroBrandAnchor({ size: 34, api })
      const whaleNode = walk(tree, (n) => n.type === plugin.__components.HeroWhaleCanvas)
      return { left, width, center: left + width / 2, box: whaleNode.props.box }
    }

    return { layout, frame, centerCol, resizeObservers, mutationObservers, rafQueue, readOverlay, cleanups }
  }

  // Case 1: mounted with sidebar open (280px), then collapsed to 0px while composerHero width stays constant (1092px)
  const openRun = runScenario(280)
  assert.ok(openRun.resizeObservers[0].targets.includes(openRun.centerCol), 'skips display:contents slot wrappers and observes centerCol directly')
  assert.ok(openRun.mutationObservers.some((m) => m.targets.some((t) => t.el === openRun.frame)), 'observes AppFrame layout attribute mutations')
  let snap = openRun.readOverlay()
  assert.equal(snap.center, 280 + Math.round((1425 - 1092) / 2) + 546, 'centers on hero column while sidebar is open')
  assert.equal(snap.box.whaleLeft, 280)
  assert.equal(snap.box.whaleWidth, 1425)

  // Collapse sidebar -> centerCol grows from 1425 to 1705 while composerHero width stays 1092
  openRun.layout.sidebar = 0
  openRun.frame.setAttribute('data-sidebar-collapsed', '')
  openRun.resizeObservers[0].cb()
  while (openRun.rafQueue.length > 0) openRun.rafQueue.shift()(32)
  snap = openRun.readOverlay()
  assert.equal(snap.center, Math.round((1705 - 1092) / 2) + 546, 're-centers card immediately when sidebar collapses even though composerHero width is unchanged')
  assert.equal(snap.box.whaleLeft, 0)
  assert.equal(snap.box.whaleWidth, 1705)

  // Open right panel (400px) -> AppFrame mutation re-centers card and shrinks whale stage
  openRun.layout.rightbar = 400
  openRun.mutationObservers.find((m) => m.targets.some((t) => t.el === openRun.frame)).cb()
  snap = openRun.readOverlay()
  assert.equal(snap.center, Math.round((1305 - 1092) / 2) + 546, 're-centers card when right panel opens')
  assert.equal(snap.box.whaleWidth, 1305)
  for (const dispose of openRun.cleanups) dispose()

  // Case 2: mounted while sidebar is ALREADY collapsed (no <aside> in DOM) -> still binds centerCol (not composerHero and not frame)
  const closedRun = runScenario(0)
  assert.ok(closedRun.resizeObservers[0].targets.includes(closedRun.centerCol), 'binds centerCol cleanly even when sidebar starts collapsed')
  assert.ok(!closedRun.resizeObservers[0].targets.includes(closedRun.frame), 'never overshoots past centerCol into AppFrame when sidebar starts collapsed')
  snap = closedRun.readOverlay()
  assert.equal(snap.center, Math.round((1705 - 1092) / 2) + 546)
  closedRun.layout.sidebar = 280
  closedRun.frame.removeAttribute('data-sidebar-collapsed')
  closedRun.resizeObservers[0].cb()
  while (closedRun.rafQueue.length > 0) closedRun.rafQueue.shift()(48)
  snap = closedRun.readOverlay()
  assert.equal(snap.center, 280 + Math.round((1425 - 1092) / 2) + 546, 'tracks reopening sidebar cleanly from initially collapsed mount')
  assert.equal(snap.box.whaleLeft, 280)
  assert.equal(snap.box.whaleWidth, 1425)
  for (const dispose of closedRun.cleanups) dispose()
})

test('hero gap shrinks dynamically when composer grows with image attachments so headline stays visible', () => {
  let plugin
  let hooks = [], hookIndex = 0, effects = []
  const rafQueue = []
  const resizeObservers = []
  const winW = 1440
  const winH = 980
  const titlebarH = 36
  const headerH = 44
  const scrollTopY = titlebarH + headerH // 80px: real top of an3WzG_scrollBody below ConversationHeader
  const headH = 48
  const heroExtraPaddingAndGaps = 48 // padding-bottom: 32px + flex gap: 8px * 2
  const state = { compH: 145, gap: 0 }

  // Simulate DSH's flex `justify-content: center` scrollBody geometry:
  // total hero stack height = headH + state.gap + state.compH + heroExtraPaddingAndGaps,
  // centered inside [scrollTopY..winH] below ConversationHeader.
  const heroTotalH = () => headH + state.gap + state.compH + heroExtraPaddingAndGaps
  const stackTop = () => scrollTopY + Math.round(((winH - scrollTopY) - heroTotalH()) / 2)

  function makeNode(name, opts = {}) {
    const attrs = new Map(Object.entries(opts.attrs || {}))
    const node = {
      name,
      tagName: opts.tagName || 'DIV',
      style: {
        display: opts.display || 'block',
        setProperty(k, v) { if (k === '--dshus-hero-gap') state.gap = Number.parseFloat(v) || 0 },
        removeProperty() {},
      },
      children: [],
      parentElement: null,
      isConnected: true,
      scrollTop: 0,
      addEventListener() {},
      removeEventListener() {},
      setAttribute(k, v) { attrs.set(k, String(v)) },
      removeAttribute(k) { attrs.delete(k) },
      hasAttribute(k) { return attrs.has(k) },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null },
      contains(target) {
        let cur = target
        while (cur) { if (cur === node) return true; cur = cur.parentElement }
        return false
      },
      querySelector(sel) {
        if (opts.queryMatch && opts.queryMatch(sel)) return {}
        for (const c of node.children) { if (c.querySelector && c.querySelector(sel)) return {} }
        return null
      },
      getBoundingClientRect() { return opts.rect() },
    }
    if (opts.scrollMetrics) {
      Object.defineProperty(node, 'clientHeight', { get: () => opts.scrollMetrics().clientHeight })
      Object.defineProperty(node, 'scrollHeight', { get: () => opts.scrollMetrics().scrollHeight })
    }
    return node
  }
  const append = (p, c) => { c.parentElement = p; p.children.push(c); return c }

  const body = makeNode('body', { rect: () => ({ left: 0, top: 0, right: winW, bottom: winH, width: winW, height: winH }) })
  const frame = append(body, makeNode('frame', {
    queryMatch: (sel) => sel.includes('[data-rightbar-col]'),
    rect: () => ({ left: 0, top: 0, right: winW, bottom: winH, width: winW, height: winH }),
  }))
  const centerCol = append(frame, makeNode('centerCol', {
    rect: () => ({ left: 260, top: titlebarH, right: winW, bottom: winH, width: winW - 260, height: winH - titlebarH }),
  }))
  append(centerCol, makeNode('conversationHeader', {
    tagName: 'HEADER',
    rect: () => ({ left: 260, top: titlebarH, right: winW, bottom: scrollTopY, width: winW - 260, height: headerH }),
  }))
  const scrollBody = append(centerCol, makeNode('scrollBody', {
    attrs: { 'data-conversation-scroll': '' },
    rect: () => ({ left: 260, top: scrollTopY, right: winW, bottom: winH, width: winW - 260, height: winH - scrollTopY }),
    scrollMetrics: () => ({ clientHeight: winH - scrollTopY, scrollHeight: Math.max(winH - scrollTopY, heroTotalH()) }),
  }))
  const composerHero = append(scrollBody, makeNode('composerHero', {
    queryMatch: (sel) => sel.includes('textarea'),
    rect: () => {
      const top = stackTop()
      const h = heroTotalH()
      return { left: 420, top, right: 1280, bottom: top + h, width: 860, height: h }
    },
  }))
  const headline = append(composerHero, makeNode('headline', {
    rect: () => ({ left: 420, top: stackTop(), right: 1280, bottom: stackTop() + headH, width: 860, height: headH }),
  }))
  const markEl = append(headline, makeNode('mark', {
    rect: () => ({ left: 760, top: stackTop() + 8, right: 794, bottom: stackTop() + 40, width: 34, height: 32 }),
  }))
  const workspaceRow = append(composerHero, makeNode('workspaceRow', {
    rect: () => {
      const top = stackTop() + headH + state.gap + 8
      return { left: 420, top, right: 1280, bottom: top + 28, width: 860, height: 28 }
    },
  }))
  const inputBar = append(composerHero, makeNode('inputBar', {
    rect: () => {
      const top = stackTop() + headH + state.gap + 8 + 28 + 8
      const h = state.compH - 28
      return { left: 420, top, right: 1280, bottom: top + h, width: 860, height: h }
    },
  }))

  class FakeResizeObserver {
    constructor(cb) { this.cb = cb; this.targets = []; resizeObservers.push(this) }
    observe(el) { this.targets.push(el) }
    disconnect() {}
  }
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) { const i = hookIndex++; if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? initial() : initial; return [hooks[i], (v) => { hooks[i] = typeof v === 'function' ? v(hooks[i]) : v }] },
    useRef(initial) { const i = hookIndex++; if (!(i in hooks)) hooks[i] = { current: initial }; return hooks[i] },
    useEffect(cb) { effects.push(cb) },
  }
  vm.runInNewContext(bundle, {
    window: {
      dshDesktop: desktopBridge,
      innerWidth: winW,
      innerHeight: winH,
      localStorage: { getItem: () => null, setItem() {} },
      getComputedStyle: (el) => ({
        display: 'block',
        position: 'static',
        overflowY: el === scrollBody ? 'auto' : 'visible',
        transform: 'none',
        perspective: 'none',
        filter: 'none',
        backdropFilter: 'none',
        contain: 'none',
      }),
      ResizeObserver: FakeResizeObserver,
      requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length },
      cancelAnimationFrame() {},
      addEventListener() {},
      removeEventListener() {},
      __ModuleLoader__: { load(def) { plugin = def.factory(() => React) } },
    },
    document: { body, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    console,
    URLSearchParams,
  })

  const api = { stats: async () => ({ ok: true }) }
  const { HeroBrandAnchor, NewSessionHomeOverlay } = plugin.__components
  const tree = HeroBrandAnchor({ size: 34, api })
  walk(tree, (n) => n.props?.className === 'dshus-hero-mark').props.ref.current = markEl
  const cleanups = effects.map((fn) => fn()).filter((fn) => typeof fn === 'function')
  const drainRaf = () => { let guard = 0; while (rafQueue.length > 0 && guard++ < 10) rafQueue.shift()(16 * guard) }
  drainRaf()

  hookIndex = 100
  effects = []
  NewSessionHomeOverlay({ api })
  for (const fn of effects) { const d = fn(); if (typeof d === 'function') cleanups.push(d) }
  const readCard = () => {
    hookIndex = 100
    effects = []
    const ov = NewSessionHomeOverlay({ api })
    return { top: Number.parseFloat(ov.props.style.top), height: Number.parseFloat(ov.props.style.height) }
  }

  assert.ok(resizeObservers[0].targets.includes(inputBar), 'observes composer inputBar so pasting images triggers re-measurement')
  const initialGap = state.gap
  assert.ok(initialGap <= 520, 'hero gap is capped near natural card height so tall screens do not leave an awkward void')
  assert.ok(stackTop() >= scrollTopY + 16, 'headline starts comfortably below ConversationHeader (scrollBody.top)')
  assert.equal(scrollBody.scrollHeight, scrollBody.clientHeight, 'hero stack fits inside scrollBody without overflowing')

  // User pastes an image -> composer grows by +135px (145 -> 280)
  state.compH = 280
  resizeObservers[0].cb()
  drainRaf()
  assert.ok(state.gap < initialGap, 'hero gap shrinks when an image expands the composer')
  assert.ok(stackTop() >= scrollTopY + 16, 'headline stays fully visible below ConversationHeader after image paste')
  assert.equal(scrollBody.scrollHeight, scrollBody.clientHeight, 'scrollBody stays un-scrolled after image paste')
  const afterImg = readCard()
  assert.ok(afterImg.top >= headline.getBoundingClientRect().bottom, 'card stays cleanly below the headline')
  assert.ok(afterImg.top + afterImg.height <= workspaceRow.getBoundingClientRect().top, 'card stays cleanly above the composer')

  // User adds a second image + multi-line prompt -> composer grows to 440px
  state.compH = 440
  resizeObservers[0].cb()
  drainRaf()
  assert.ok(stackTop() >= scrollTopY + 16, 'headline remains unclipped below ConversationHeader even with tall multi-attachment composer')
  assert.equal(scrollBody.scrollHeight, scrollBody.clientHeight, 'scrollBody still does not clip or overflow with tall composer')

  // User removes the images -> composer shrinks back to 145px and gap restores
  state.compH = 145
  resizeObservers[0].cb()
  drainRaf()
  assert.equal(state.gap, initialGap, 'hero gap expands smoothly back once attachments are removed')

  for (const dispose of cleanups) dispose()
})

test('new session hero card and whale survive overlapping session unmount, lazy composer mount, and intermediate watermarks', () => {
  let plugin
  const hookStores = new Map()
  let activeStore = []
  let hookIndex = 0
  let effects = []
  const rafQueue = []
  const timers = []
  const mutationObservers = []
  const winW = 1440
  const winH = 860
  const sim = { hasInput: false, heroWidth: 0 }

  function makeNode(name, opts = {}) {
    const attrs = new Map(Object.entries(opts.attrs || {}))
    const styleProps = new Map()
    const node = {
      name,
      tagName: (opts.tag || 'DIV').toUpperCase(),
      textContent: opts.textContent || '',
      style: {
        display: opts.display || 'block',
        setProperty(k, v) { styleProps.set(k, String(v)) },
        removeProperty(k) { styleProps.delete(k) },
        getPropertyValue(k) { return styleProps.get(k) || '' },
      },
      children: [],
      parentElement: null,
      isConnected: true,
      addEventListener() {},
      removeEventListener() {},
      setAttribute(k, v) { attrs.set(k, String(v)) },
      removeAttribute(k) { attrs.delete(k) },
      hasAttribute(k) { return attrs.has(k) },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null },
      closest(sel) {
        let cur = node
        while (cur) {
          if (sel.includes('[data-conversation-content]') && cur.hasAttribute('data-conversation-content')) return cur
          if (sel.includes('[data-rightbar-col]') && cur.hasAttribute('data-rightbar-col')) return cur
          cur = cur.parentElement
        }
        return null
      },
      contains(target) {
        let cur = target
        while (cur) { if (cur === node) return true; cur = cur.parentElement }
        return false
      },
      querySelector(sel) {
        if (opts.queryMatch && opts.queryMatch(sel)) return {}
        for (const c of node.children) { if (c.querySelector && c.querySelector(sel)) return {} }
        return null
      },
      getBoundingClientRect() { return opts.rect() },
    }
    return node
  }
  const append = (p, c) => { c.parentElement = p; p.children.push(c); return c }

  const body = makeNode('body', { rect: () => ({ left: 0, top: 0, right: winW, bottom: winH, width: winW, height: winH }) })
  const frame = append(body, makeNode('frame', {
    queryMatch: (sel) => sel.includes('[data-rightbar-col]'),
    rect: () => ({ left: 0, top: 0, right: winW, bottom: winH, width: winW, height: winH }),
  }))
  const centerCol = append(frame, makeNode('centerCol', {
    rect: () => ({ left: 260, top: 40, right: winW, bottom: winH, width: winW - 260, height: winH - 40 }),
  }))
  const convBody = append(centerCol, makeNode('convBody', {
    attrs: { 'data-conversation-content': '' },
    rect: () => ({ left: 260, top: 40, right: winW, bottom: winH, width: winW - 260, height: winH - 40 }),
  }))
  // Static ASCII whale watermark lives inside an intermediate wrapper (convBody), NOT hero or centerCol!
  const watermark = append(convBody, makeNode('watermark', {
    tag: 'PRE',
    attrs: { 'aria-hidden': 'true' },
    textContent: 'const [ skills ] = ctx.use(session) // Everything is a plugin',
    rect: () => ({ left: 500, top: 180, right: 1100, bottom: 560, width: 600, height: 380 }),
  }))
  const composerHero = append(convBody, makeNode('composerHero', {
    queryMatch: (sel) => sim.hasInput && sel.includes('textarea'),
    rect: () => ({ left: 420, top: 120, right: 420 + sim.heroWidth, bottom: 760, width: sim.heroWidth, height: 640 }),
  }))
  const headline = append(composerHero, makeNode('headline', {
    rect: () => ({ left: 420, top: 120, right: 1280, bottom: 164, width: sim.heroWidth, height: 44 }),
  }))
  const markEl = append(headline, makeNode('mark', {
    rect: () => ({ left: 760, top: 126, right: 794, bottom: 158, width: 34, height: 32 }),
  }))
  append(composerHero, makeNode('workspaceRow', {
    rect: () => ({ left: 420, top: 610, right: 1280, bottom: 760, width: sim.heroWidth, height: 150 }),
  }))

  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; this.targets = []; mutationObservers.push(this) }
    observe(el, opts) { this.targets.push({ el, opts }) }
    disconnect() { this.disconnected = true }
  }
  const React = {
    Fragment: 'Fragment',
    createElement(type, props, ...children) { return { type, props: { ...(props || {}), children } } },
    useState(initial) {
      const store = activeStore, i = hookIndex++
      if (!(i in store)) store[i] = typeof initial === 'function' ? initial() : initial
      return [store[i], (v) => { store[i] = typeof v === 'function' ? v(store[i]) : v }]
    },
    useRef(initial) {
      const store = activeStore, i = hookIndex++
      if (!(i in store)) store[i] = { current: initial }
      return store[i]
    },
    useEffect(cb) { effects.push(cb) },
  }
  vm.runInNewContext(bundle, {
    window: {
      dshDesktop: desktopBridge,
      innerWidth: winW,
      innerHeight: winH,
      localStorage: { getItem: () => null, setItem() {} },
      getComputedStyle: (el) => ({ display: 'block', position: el === watermark ? 'absolute' : 'static', pointerEvents: el === watermark ? 'none' : 'auto', transform: 'none', perspective: 'none', filter: 'none', backdropFilter: 'none', contain: 'none' }),
      MutationObserver: FakeMutationObserver,
      requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length },
      cancelAnimationFrame() {},
      addEventListener() {},
      removeEventListener() {},
      __ModuleLoader__: { load(def) { plugin = def.factory(() => React) } },
    },
    document: { body, documentElement: {}, getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } },
    setTimeout: (fn) => { timers.push(fn); return timers.length },
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    console,
    URLSearchParams,
  })

  const api = { stats: async () => ({ ok: true }) }
  const { HeroBrandAnchor, HeroWhaleCanvas, NewSessionHomeOverlay } = plugin.__components
  const renderInstance = (key) => {
    if (!hookStores.has(key)) hookStores.set(key, [])
    activeStore = hookStores.get(key)
    hookIndex = 0
    effects = []
    return HeroBrandAnchor({ size: 34, api })
  }
  const drainRaf = () => { let g = 0; while (rafQueue.length > 0 && g++ < 10) rafQueue.shift()(16 * g) }

  // 1. Mount Instance A while composer inputBar is NOT mounted yet AND width is 0 (settling)
  const treeA = renderInstance('A')
  walk(treeA, (n) => n.props?.className === 'dshus-hero-mark').props.ref.current = markEl
  const cleanupsA = effects.map((fn) => fn()).filter((fn) => typeof fn === 'function')
  assert.ok(mutationObservers.length >= 1, 'attaches MutationObserver to catch lazy composer mount')

  // Composer mounts lazily, still settling at width=0 -> schedules zero-width retry
  sim.hasInput = true
  mutationObservers[0].cb()
  drainRaf()
  assert.equal(watermark.getAttribute('data-dshus-hero-watermark'), '1', 'hides host ASCII watermark even inside intermediate convBody wrapper')
  assert.equal(headline.getAttribute('data-dshus-hero-head'), '1')

  // Layout becomes visible (width=860) -> zero-width retry measures localBox
  sim.heroWidth = 860
  while (timers.length > 0) timers.shift()()
  drainRaf()
  let viewA = renderInstance('A')
  assert.ok(walk(viewA, (n) => n.type === HeroWhaleCanvas), 'Instance A renders swimming whale once visible')
  assert.ok(walk(viewA, (n) => n.type === NewSessionHomeOverlay)?.props.box, 'Instance A passes local box to overlay')

  // 2. Overlapping session switch: Instance B mounts BEFORE Instance A unmounts!
  const treeB = renderInstance('B')
  walk(treeB, (n) => n.props?.className === 'dshus-hero-mark').props.ref.current = markEl
  const cleanupsB = effects.map((fn) => fn()).filter((fn) => typeof fn === 'function')
  drainRaf()

  // Now old Instance A unmounts AFTER Instance B already took ownership!
  for (const dispose of cleanupsA) dispose()
  assert.equal(headline.getAttribute('data-dshus-hero-head'), '1', 'old session unmount must NOT strip new session hero gap')
  assert.equal(watermark.getAttribute('data-dshus-hero-watermark'), '1', 'old session unmount must NOT unhide static watermark owned by new session')
  const viewB = renderInstance('B')
  assert.ok(walk(viewB, (n) => n.type === HeroWhaleCanvas), 'new session keeps swimming whale after old session unmounts')
  assert.ok(walk(viewB, (n) => n.type === NewSessionHomeOverlay)?.props.box, 'new session keeps home overview card after old session unmounts')

  for (const dispose of cleanupsB) dispose()
  assert.equal(headline.getAttribute('data-dshus-hero-head'), null, 'final owner unmount cleans up hero gap cleanly')
  assert.equal(watermark.getAttribute('data-dshus-hero-watermark'), null, 'final owner unmount restores host watermark cleanly')
})
