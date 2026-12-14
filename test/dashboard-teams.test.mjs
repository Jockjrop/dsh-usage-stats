import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { renderClient } from '../scripts/build.mjs'
import { foldTeams, foldAgentTeams } from '../src/index.js'

const bundle = renderClient()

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

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return node && node.props ? textOf(node.props.children) : ''
}

/** Mount the shipped bundle with a stub React and expose the dashboard teams
 * block the same way the host overlay does (sidebar shortcut dialog). */
function mount() {
  let plugin
  const stores = new Map()
  let hooks = [], hookIndex = 0, effects = []
  const React = {
    createElement(type, props, ...children) { return { type, props: { ...props, children } } },
    useState(initial) {
      const index = hookIndex++, current = hooks
      if (!(index in current)) current[index] = typeof initial === 'function' ? initial() : initial
      return [current[index], value => { current[index] = typeof value === 'function' ? value(current[index]) : value }]
    },
    useRef(initial) { const index = hookIndex++; if (!(index in hooks)) hooks[index] = { current: initial }; return hooks[index] },
    useEffect(callback) { effects.push(callback) },
  }
  vm.runInNewContext(bundle, {
    window: {
      localStorage: { getItem: () => null, setItem() {} },
      __ModuleLoader__: { load(definition) { plugin = definition.factory(() => React) } },
      addEventListener() {}, removeEventListener() {},
    },
    document: {
      getElementById: () => null, createElement: () => ({ style: {} }), head: { appendChild() {} },
      addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
    },
    console, URLSearchParams,
  })
  const render = (type, props) => { hooks = stores.get(type) || []; stores.set(type, hooks); hookIndex = 0; effects = []; return type(props) }
  const runEffects = () => { const list = effects.slice(); effects = []; for (const callback of list) callback() }
  return { Component: plugin.__components.DashboardTeamsSection, components: plugin.__components, render, runEffects }
}

const NOW = Date.now()
const event = (input, output) => [NOW, 'p1', 'm1', input, output, 0, 0, 0, 1000]

function sampleState() {
  return {
    tz: -480,
    sessions: {
      'session-a': { title: 'Agent A', cwd: 'D:/proj', usageEvents: [event(10, 20)], ttftEvents: [] },
      'session-b': { title: 'Agent B', cwd: 'D:/proj', usageEvents: [event(5, 7)], ttftEvents: [] },
      'session-c': { title: 'Solo', cwd: 'D:/other', usageEvents: [event(1, 1)], ttftEvents: [] },
    },
  }
}

const flush = () => new Promise(resolve => setImmediate(resolve))

test('dashboard teams block ranks workspaces and expands to real members', async () => {
  const data = foldTeams(sampleState(), { days: 7 })
  const api = { teams: () => Promise.resolve({ ok: true, ...data }) }
  const { Component, render, runEffects } = mount()
  const props = { api, open: true, live: { preset: '7d', from: NOW - 6 * 86400000, to: NOW }, tick: 0 }
  render(Component, props)
  runEffects()
  await flush()
  let el = render(Component, props)
  const text = textOf(el)
  assert.ok(text.includes('工作区用量'))
  assert.ok(text.includes('proj'), 'workspace directory name is the headline')
  assert.ok(text.includes('2 个会话'))
  assert.ok(!text.includes('Agent B'), 'members stay collapsed until the row is opened')
  const head = walk(el, node => node.props && node.props.className === 'dshus-dash-team-head')
  assert.ok(head)
  head.props.onClick()
  el = render(Component, props)
  const opened = textOf(el)
  assert.ok(opened.includes('Agent A') && opened.includes('Agent B'), 'expanding lists the distinct sessions')
})

test('dashboard teams block shows the empty state without data', async () => {
  const api = { teams: () => Promise.resolve({ ok: true, rows: [], total: 0, totals: { teamCount: 0, calls: 0, billed: 0, cost: null } }) }
  const { Component, render, runEffects } = mount()
  const props = { api, open: true, live: { preset: 'today', from: NOW, to: NOW }, tick: 0 }
  render(Component, props)
  runEffects()
  await flush()
  const el = render(Component, props)
  assert.ok(textOf(el).includes('暂无工作区用量数据'))
})

test('dashboard teams block forwards the dialog window to the teams API', async () => {
  let seen = null
  const empty = { ok: true, rows: [], total: 0, totals: { teamCount: 0, calls: 0, billed: 0, cost: null } }
  const api = { teams: opts => { seen = opts; return Promise.resolve(empty) } }
  const { Component, render, runEffects } = mount()
  const props = { api, open: true, live: { preset: '7d', from: NOW - 6 * 86400000, to: NOW }, tick: 0 }
  render(Component, props)
  runEffects()
  await flush()
  assert.ok(seen && /^\d{4}-\d{2}-\d{2}$/.test(seen.from) && /^\d{4}-\d{2}-\d{2}$/.test(seen.to))
  const allProps = { api, open: true, live: { preset: 'all', from: 0, to: 0 }, tick: 0 }
  render(Component, allProps)
  runEffects()
  await flush()
  assert.equal(seen.days, 0)
})

function sampleTeamRows() {
  return [{
    key: 'session-root', core: 'root', title: 'Root 任务', cwd: 'D:/proj', createdAt: NOW, lastTime: NOW, mode: 'on',
    tasks: [{ id: 'task-1', revision: 2, subject: '审查差异', status: 'in-progress', ownerId: 'child-uuid', ownerName: 'reviewer', blockedBy: [] }],
    taskCounts: { pending: 0, inProgress: 1, completed: 0, deleted: 0 },
    members: [
      { id: 'session-root', core: 'root', title: 'Root 任务', name: '', role: 'lead', depth: 0, lastTime: NOW },
      { id: 'child-uuid', core: 'child-uuid', title: '', name: 'reviewer', role: 'teammate', depth: 1, lastTime: NOW },
    ],
  }]
}

test('agent teams tab shows the task board and teammate roster', async () => {
  const state = { tz: -480, sessions: { 'session-root': { usageEvents: [event(10, 20)] }, 'child-uuid': { usageEvents: [event(5, 7)] } } }
  const data = foldAgentTeams(state, sampleTeamRows(), { days: 7 })
  const api = { agentTeams: () => Promise.resolve({ ok: true, ...data }) }
  const { components, render, runEffects } = mount()
  const props = { api, active: true }
  render(components.AgentTeamsPanel, props)
  runEffects()
  await flush()
  const text = textOf(render(components.AgentTeamsPanel, props))
  assert.ok(text.includes('智能体团队'))
  assert.ok(text.includes('已开启'))
  assert.ok(text.includes('任务板'))
  assert.ok(text.includes('审查差异'))
  assert.ok(text.includes('reviewer'))
  assert.ok(text.includes('主导') && text.includes('队友'))
})

test('sidebar agent teams card hides without teams and renders with them', async () => {
  const empty = { ok: true, rows: [], total: 0, totals: { teamCount: 0, modeOnCount: 0, taskCount: 0, calls: 0, billed: 0, cost: null } }
  let payload = empty
  const api = { agentTeams: () => Promise.resolve(payload) }
  const { components, render, runEffects } = mount()
  const props = { api, open: true, live: { preset: '7d', from: NOW - 6 * 86400000, to: NOW }, tick: 0 }
  render(components.DashboardAgentTeamsSection, props)
  runEffects()
  await flush()
  assert.equal(render(components.DashboardAgentTeamsSection, props), null, 'no teams means no card')
  payload = { ok: true, ...foldAgentTeams({ tz: -480, sessions: {} }, sampleTeamRows(), { days: 7 }) }
  const { components: c2, render: r2, runEffects: e2 } = mount()
  r2(c2.DashboardAgentTeamsSection, props)
  e2()
  await flush()
  const text = textOf(r2(c2.DashboardAgentTeamsSection, props))
  assert.ok(text.includes('智能体团队'))
  assert.ok(text.includes('Root 任务'))
})

test('TeamsPanel, AgentTeamsPanel and LogsPanel support sorting, filtering, tree indentation and cross-tab drill-down', async () => {
  const wsData = foldTeams(sampleState(), { days: 7, agentTeamCounts: new Map([['d:/proj', 2]]) })
  let lastTeamOpts = null
  const jumpedTeams = []
  const jumpedLogs = []
  const { components, render, runEffects } = mount()
  const wsApi = { teams: (opts) => { lastTeamOpts = opts; return Promise.resolve({ ok: true, ...wsData }) } }
  const wsProps = {
    api: wsApi, active: true,
    onOpenWorkspaceTeams: (cwd, label) => jumpedTeams.push({ cwd, label }),
    onOpenSessionLogs: (id, label) => jumpedLogs.push({ id, label }),
  }
  render(components.TeamsPanel, wsProps)
  runEffects()
  await flush()
  let el = render(components.TeamsPanel, wsProps)
  const linkPill = walk(el, (n) => n.props && n.props.className === 'dshus-teams-link-pill')
  assert.ok(linkPill, 'workspace card displays clickable agent team count pill')
  assert.ok(textOf(linkPill).includes('2 个智能体团队'))
  linkPill.props.onClick()
  assert.deepEqual(jumpedTeams, [{ cwd: 'D:/proj', label: 'proj' }])
  const drillBtn = walk(el, (n) => n.props && n.props.className === 'dshus-teams-drill')
  assert.ok(drillBtn, 'workspace member offers request-log drill-down button')
  drillBtn.props.onClick()
  assert.equal(jumpedLogs.length, 1)
  assert.equal(jumpedLogs[0].id, 'session-a')
  assert.equal(lastTeamOpts.sort, 'billed')

  // AgentTeamsPanel: search, status pills, workspace chip, collapsible task board, indented child row
  const teamState = { tz: -480, sessions: { 'session-root': { usageEvents: [event(10, 20)] }, 'child-uuid': { usageEvents: [event(5, 7)] } } }
  const teamData = foldAgentTeams(teamState, sampleTeamRows(), { days: 7 })
  let lastAgentOpts = null
  let clearedWs = false
  const { components: ac, render: ar, runEffects: ae } = mount()
  const agentProps = {
    api: { agentTeams: (opts) => { lastAgentOpts = opts; return Promise.resolve({ ok: true, ...teamData }) } },
    active: true,
    workspaceFilter: { cwd: 'D:/proj', label: 'proj' },
    onClearWorkspaceFilter: () => { clearedWs = true },
    onOpenSessionLogs: (id, label) => jumpedLogs.push({ id, label }),
  }
  ar(ac.AgentTeamsPanel, agentProps)
  ae()
  await flush()
  let aEl = ar(ac.AgentTeamsPanel, agentProps)
  assert.equal(lastAgentOpts.cwd, 'D:/proj')
  assert.ok(textOf(aEl).includes('工作区筛选：proj'))
  const childRow = walk(aEl, (n) => typeof n.props?.className === 'string' && n.props.className.includes('dshus-agent-member-child'))
  assert.ok(childRow, 'subagent renders with indented tree row class')
  const clearBtn = walk(aEl, (n) => n.props && n.props.className === 'dshus-filter-chip-x')
  clearBtn.props.onClick()
  assert.equal(clearedWs, true)

  // LogsPanel: forwards sessionFilter and renders removable session chip
  let lastLogOpts = null
  let clearedSession = false
  const { components: lc, render: lr, runEffects: le } = mount()
  const logProps = {
    api: { logs: (opts) => { lastLogOpts = opts; return Promise.resolve({ ok: true, rows: [], total: 0, page: 1, pages: 1, providers: [], models: [] }) } },
    active: true,
    sessionFilter: { id: 'session-a', label: 'Agent A' },
    onClearSessionFilter: () => { clearedSession = true },
  }
  lr(lc.LogsPanel, logProps)
  le()
  await flush()
  const lEl = lr(lc.LogsPanel, logProps)
  assert.equal(lastLogOpts.session, 'session-a')
  assert.ok(textOf(lEl).includes('会话筛选：Agent A'))
  walk(lEl, (n) => n.props && n.props.className === 'dshus-filter-chip-x').props.onClick()
  assert.equal(clearedSession, true)
})