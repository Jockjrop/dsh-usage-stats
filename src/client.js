/** DSH Desktop usage statistics renderer. */
window.__ModuleLoader__.load({ id: '__DSH_USAGE_STATS_PACKAGE__', factory: (require) => {
'use strict'
var module = { exports: {} }, exports = module.exports
var React = require('react')

var SECTION_ID = 'usage-stats'

var STYLE_ID = 'dsh-usage-stats-styles'

var PLUGIN_VERSION = '__DSH_USAGE_STATS_VERSION__'

var localeService = null

var translate = null

// __DSH_USAGE_STATS_MESSAGES__
var messages = createClientMessages()

function t(text, params) {
      if (translate) return translate(text, params)
      return String(text || '').replace(/\{(\w+)\}/g, function (match, key) { return params && key in params ? String(params[key]) : match })
    }

function currentLanguage() {
      return localeService ? String(localeService.getSnapshot().active).toLowerCase().split('-')[0] : 'zh'
    }

function useLocaleRevision() {
      if (localeService && React.useSyncExternalStore) React.useSyncExternalStore(function (listener) { return localeService.subscribe(listener) }, function () { return localeService.getSnapshot() })
    }

function quotaLabel(label, custom) {
      if (custom) return label
      // Provider parsers build labels such as `MiniMax · 5 小时剩余` or
      // `席位 积分剩余`; translate the descriptive prefix too so a Chinese
      // model/seat name does not leak into the English or Japanese UI.
      var localizePrefix = function (value) {
        var parts = String(value).split(' · ')
        return parts.map(function (part, index) {
          var lead = /^\s*/.exec(part)[0], trail = /\s*$/.exec(part)[0]
          var core = part.trim()
          return (index === 0 ? lead : '') + t(core) + (index === parts.length - 1 ? trail : '')
        }).join(' · ')
      }
      var hours = /^(.*?)(\d+(?:\.\d+)?) 小时剩余$/.exec(label)
      if (hours) return localizePrefix(hours[1]) + t('{hours} 小时剩余', { hours: hours[2] })
      var period = /^(.*?)(周剩余|月剩余|窗口剩余)$/.exec(label)
      if (period) return localizePrefix(period[1]) + t(period[2])
      var credits = /^(.*?) 积分剩余$/.exec(label)
      if (credits) return localizePrefix(credits[1]) + ' ' + t('积分剩余')
      var window = /^配额窗口 (\d+)$/.exec(label)
      return window ? t('配额窗口 {index}', { index: window[1] }) : t(label)
    }

function uiError(error) {
      var http = /^查询返回 HTTP (\d+)，请检查地址和供应商凭据。$/.exec(error)
      return http ? t('查询返回 HTTP {status}，请检查地址和供应商凭据。', { status: http[1] }) : t(error)
    }

/* One modern popup replaces every native title bubble. Elements opt in with
   data-dshus-tip; the node lives inside the open dialog (top layer) so it is
   visible above modal chrome. */
var hoverTipNode = null
var hoverTipTarget = null
var hoverTipSequence = 0
var hoverTipPoint = null
var hoverTipFramePending = false

function hoverTipRoot() {
      if (typeof document === 'undefined') return null
      var dialogs = typeof document.querySelectorAll === 'function' ? document.querySelectorAll('dialog[open]') : null
      return dialogs && dialogs.length ? dialogs[dialogs.length - 1] : document.body || null
    }

function hideHoverTip() {
      hoverTipTarget = null
      hoverTipPoint = null
      hoverTipSequence++
      if (hoverTipNode) hoverTipNode.classList.remove('on')
    }

// Reading the tooltip box right after writing it would force a synchronous
// layout of the whole dialog on every hover target. Position it after paint
// instead, so moving across dense charts stays responsive.
function placeHoverTip(target, sequence) {
      if (sequence !== hoverTipSequence || hoverTipTarget !== target || !hoverTipNode) return
      var x, y
      if (hoverTipPoint) {
        x = hoverTipPoint.x
        y = hoverTipPoint.y
      } else {
        var rect = target.getBoundingClientRect()
        x = rect.left + rect.width / 2
        y = rect.top
      }
      var width = hoverTipNode.offsetWidth || 0
      var height = hoverTipNode.offsetHeight || 0
      var viewportWidth = window.innerWidth || 0
      var viewportHeight = window.innerHeight || 0
      var margin = 8
      var left = x + 14
      if (left + width > viewportWidth - margin) left = x - width - 14
      left = Math.max(margin, left)
      var top = y + 16
      if (top + height > viewportHeight - margin) top = y - height - 12
      top = Math.max(margin, top)
      hoverTipNode.style.left = Math.round(left) + 'px'
      hoverTipNode.style.top = Math.round(top) + 'px'
      hoverTipNode.classList.add('on')
    }

function scheduleHoverTipPlacement() {
      if (hoverTipFramePending || !hoverTipTarget) return
      var schedule = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame
        : function (callback) { return setTimeout(callback, 16) }
      hoverTipFramePending = true
      schedule(function () {
        hoverTipFramePending = false
        placeHoverTip(hoverTipTarget, hoverTipSequence)
      })
    }

function showHoverTip(target, point) {
      if (typeof document === 'undefined' || typeof window === 'undefined' || !target || typeof target.getBoundingClientRect !== 'function') return
      var text = target.getAttribute('data-dshus-tip')
      if (!text) { hideHoverTip(); return }
      var root = hoverTipRoot()
      if (!root) return
      if (!hoverTipNode) {
        hoverTipNode = document.createElement('div')
        hoverTipNode.className = 'dshus-tip dshus-hover-tip'
        hoverTipNode.setAttribute('role', 'tooltip')
      }
      if (hoverTipNode.parentNode !== root) root.appendChild(hoverTipNode)
      hoverTipTarget = target
      hoverTipPoint = point ? { x: point.x, y: point.y } : null
      hoverTipNode.classList.remove('on')
      hoverTipNode.textContent = text
      hoverTipSequence++
      scheduleHoverTipPlacement()
    }

function bindHoverTips() {
      if (typeof document === 'undefined' || typeof document.addEventListener !== 'function' || !document.body) return undefined
      var nearest = function (node) { return node && typeof node.closest === 'function' ? node.closest('[data-dshus-tip]') : null }
      var over = function (event) {
        var target = nearest(event.target)
        if (target && target !== hoverTipTarget) showHoverTip(target, { x: event.clientX, y: event.clientY })
      }
      var move = function (event) {
        if (!hoverTipTarget || nearest(event.target) !== hoverTipTarget) return
        hoverTipPoint = { x: event.clientX, y: event.clientY }
        scheduleHoverTipPlacement()
      }
      var out = function (event) {
        var target = nearest(event.target)
        if (!target || target !== hoverTipTarget) return
        if (event.relatedTarget && target.contains && target.contains(event.relatedTarget)) return
        hideHoverTip()
      }
      var focusIn = function (event) { var target = nearest(event.target); if (target) showHoverTip(target, null) }
      var focusOut = function (event) { var target = nearest(event.target); if (target && target === hoverTipTarget) hideHoverTip() }
      var dismiss = function () { hideHoverTip() }
      document.addEventListener('pointerover', over, true)
      document.addEventListener('pointermove', move, { capture: true, passive: true })
      document.addEventListener('pointerout', out, true)
      document.addEventListener('focusin', focusIn, true)
      document.addEventListener('focusout', focusOut, true)
      document.addEventListener('pointerdown', dismiss, true)
      document.addEventListener('scroll', dismiss, true)
      return function () {
        document.removeEventListener('pointerover', over, true)
        document.removeEventListener('pointermove', move, { capture: true, passive: true })
        document.removeEventListener('pointerout', out, true)
        document.removeEventListener('focusin', focusIn, true)
        document.removeEventListener('focusout', focusOut, true)
        document.removeEventListener('pointerdown', dismiss, true)
        document.removeEventListener('scroll', dismiss, true)
        hideHoverTip()
        if (hoverTipNode && hoverTipNode.parentNode) hoverTipNode.parentNode.removeChild(hoverTipNode)
        hoverTipNode = null
      }
    }

// __DSH_USAGE_STATS_FORMAT__
var LOCAL_TZ = (function () {
      try { return new Date().getTimezoneOffset() } catch (e) { return 0 }
    })()
var clientFormat = createClientFormat()
var fmt = clientFormat.fmt
var fmtExact = clientFormat.fmtExact
var fmtReset = clientFormat.fmtReset
var fmtInTz = clientFormat.fmtInTz
var fmtRelative = clientFormat.fmtRelative
var fmtFetched = clientFormat.fmtFetched
var fmtCost = clientFormat.fmtCost
var formatPct = clientFormat.formatPct
var monthShort = clientFormat.monthShort
var readJson = clientFormat.readJson

var UsageApi = (function () {
      function UsageApi() {}
      UsageApi.prototype.stats = function (opts) {
        var search = new URLSearchParams()
        if (opts.days > 0) search.set('days', String(opts.days))
        if (opts.model) search.set('model', opts.model)
        search.set('tz', String(LOCAL_TZ))
        if (opts.fresh) search.set('fresh', '1')
        var q = search.toString()
        return fetch('/api/dsh-usage-stats/stats' + (q ? '?' + q : ''), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.logs = function (opts) {
        var search = new URLSearchParams()
        if (opts.provider) search.set('provider', opts.provider)
        if (opts.model) search.set('model', opts.model)
        if (opts.session) search.set('session', opts.session)
        if (opts.page > 1) search.set('page', String(opts.page))
        if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
        search.set('tz', String(LOCAL_TZ))
        if (opts.fresh) search.set('fresh', '1')
        return fetch('/api/dsh-usage-stats/logs?' + search.toString(), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.teams = function (opts) {
        opts = opts || {}
        var search = new URLSearchParams()
        if (opts.days) search.set('days', String(opts.days))
        if (opts.from) search.set('from', opts.from)
        if (opts.to) search.set('to', opts.to)
        if (opts.q) search.set('q', opts.q)
        if (opts.sort) search.set('sort', opts.sort)
        search.set('tz', String(LOCAL_TZ))
        if (opts.fresh) search.set('fresh', '1')
        var suffix = search.toString()
        return fetch('/api/dsh-usage-stats/teams' + (suffix ? '?' + suffix : ''), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.agentTeams = function (opts) {
        opts = opts || {}
        var search = new URLSearchParams()
        if (opts.days) search.set('days', String(opts.days))
        if (opts.from) search.set('from', opts.from)
        if (opts.to) search.set('to', opts.to)
        if (opts.q) search.set('q', opts.q)
        if (opts.status) search.set('status', opts.status)
        if (opts.cwd) search.set('cwd', opts.cwd)
        if (opts.activeOnly) search.set('activeOnly', '1')
        search.set('tz', String(LOCAL_TZ))
        if (opts.fresh) search.set('fresh', '1')
        var suffix = search.toString()
        return fetch('/api/dsh-usage-stats/agent-teams' + (suffix ? '?' + suffix : ''), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.costs = function (opts) {
        var search = new URLSearchParams()
        if (opts.from) search.set('from', opts.from)
        if (opts.to) search.set('to', opts.to)
        if (opts.provider) search.set('provider', opts.provider)
        search.set('tz', String(LOCAL_TZ))
        if (opts.fresh) search.set('fresh', '1')
        return fetch('/api/dsh-usage-stats/costs?' + search.toString(), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.dashboard = function (opts) {
        var search = new URLSearchParams()
        if (opts.all) search.set('all', '1')
        else if (opts.from && opts.to) { search.set('from', opts.from); search.set('to', opts.to) }
        if (opts.provider) search.set('provider', opts.provider)
        if (opts.model) search.set('model', opts.model)
        if (opts.page > 1) search.set('page', String(opts.page))
        if (opts.pageSize) search.set('pageSize', String(opts.pageSize))
        search.set('tz', String(LOCAL_TZ))
        if (opts.fresh) search.set('fresh', '1')
        return fetch('/api/dsh-usage-stats/dashboard?' + search.toString(), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.savePrice = function (body) {
        return fetch('/api/dsh-usage-stats/prices', {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body),
        }).then(readJson)
      }
      UsageApi.prototype.rules = function () {
        return fetch('/api/dsh-usage-stats/rules', { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.saveRules = function (body) {
        return fetch('/api/dsh-usage-stats/rules', {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body),
        }).then(readJson)
      }
      UsageApi.prototype.providerQuotas = function (opts) {
        var search = new URLSearchParams()
        if (opts && opts.fresh) search.set('fresh', '1')
        if (opts && opts.provider) search.set('provider', opts.provider)
        var q = search.toString()
        return fetch('/api/dsh-usage-stats/provider-quotas' + (q ? '?' + q : ''), { headers: { accept: 'application/json' } }).then(readJson)
      }
      /** Read stored account quotas; upstream queries are explicit and limited to enabled accounts. */
      UsageApi.prototype.accountQuotas = async function (opts) {
        var previous = this.accountQuotaCache
        var read = function () {
          return fetch('/api/dsh-usage-stats/account-quotas', { headers: { accept: 'application/json' }, credentials: 'same-origin' }).then(readJson)
        }
        var view = await read()
        var failures = []
        if (opts && opts.fresh) {
          var channels = (view.channels || []).filter(function (channel) {
            return channel.kind === 'account' && channel.enabled === true && channel.supportsQuota === true && (!opts.channelId || channel.id === opts.channelId)
          })
          var targets = (view.accounts || []).filter(function (account) {
            return account.enabled !== false && channels.some(function (channel) { return channel.id === account.channelId }) && (!opts.accountId || account.id === opts.accountId)
          })
          var results = await Promise.allSettled(targets.map(function (account) {
            return fetch('/api/dsh-usage-stats/account-quotas/refresh', {
              method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ channelId: account.channelId, accountId: account.id }),
            }).then(readJson)
          }))
          results.forEach(function (result, index) {
            var account = targets[index]
            var row = result.status === 'fulfilled' && (result.value.results || []).find(function (quota) { return quota.channelId === account.channelId && quota.accountId === account.id })
            if (result.status === 'rejected' || !row || row.error) failures.push({
              channelId: account.channelId, accountId: account.id, version: account.version,
              error: row && row.error || { message: result.status === 'rejected' ? String(result.reason.message || result.reason) : t('额度读取失败') },
            })
          })
          // Re-read account selection and versions after slow queries; removed or changed accounts cannot reappear.
          if (targets.length) view = await read()
          failures = failures.filter(function (failure) { return (view.accounts || []).some(function (account) {
            return account.id === failure.accountId && account.channelId === failure.channelId && account.version === failure.version && account.enabled !== false
          }) })
        }
        var quotas = Array.isArray(view.quotas) ? view.quotas.slice() : []
        failures.forEach(function (failure) {
          var index = quotas.findIndex(function (quota) { return quota.channelId === failure.channelId && quota.accountId === failure.accountId })
          var row = Object.assign({}, index < 0 ? {} : quotas[index], { channelId: failure.channelId, accountId: failure.accountId, error: failure.error })
          if (index < 0) quotas.push(row); else quotas[index] = row
        })
        view.quotas = quotas.map(function (quota) {
          if (!quota.error || !previous) return quota
          var account = (view.accounts || []).find(function (row) { return row.id === quota.accountId && row.channelId === quota.channelId })
          var oldAccount = (previous.accounts || []).find(function (row) { return row.id === quota.accountId && row.channelId === quota.channelId })
          var oldQuota = (previous.quotas || []).find(function (row) { return row.accountId === quota.accountId && row.channelId === quota.channelId })
          return account && oldAccount && account.version === oldAccount.version && account.credentialVersion === oldAccount.credentialVersion && oldQuota
            ? Object.assign({}, oldQuota, { error: quota.error, stale: true }) : quota
        })
        view.refreshErrors = failures
        this.accountQuotaCache = view
        return view
      }
      /**
       * WorkBuddy's display-only document through our host cache. Only an
       * explicit refresh or the enabled host timer calls the plugin upstream.
       * Shape:
       * { status: 'signed-in'|'signed-out', nickname?, expiresAt?, models?,
       *   credits?: { total, accounts: [{ packageName, remain, size }] },
       *   creditsError? }.
       */
      UsageApi.prototype.controls = function (patch) {
        return fetch('/api/dsh-usage-stats/controls', patch === undefined ? { headers: { accept: 'application/json' } } : {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(patch),
        }).then(readJson)
      }
      UsageApi.prototype.quotaSource = function (source, opts) {
        return fetch('/api/dsh-usage-stats/' + encodeURIComponent(source) + (opts && opts.fresh ? '?fresh=1' : ''), {
          headers: { accept: 'application/json' }, credentials: 'same-origin',
        }).then(readJson)
      }
      UsageApi.prototype.quotaProviders = function () {
        return fetch('/api/dsh-usage-stats/quota-providers', { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.testQuota = function (provider, template) {
        return fetch('/api/dsh-usage-stats/quota-test', {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ provider: provider, template: template }),
        }).then(readJson)
      }
      UsageApi.prototype.modelDetectionStatus = function (opts) {
        var search = new URLSearchParams()
        Object.keys(opts || {}).forEach(function (key) { if (opts[key]) search.set(key, opts[key]) })
        return fetch('/api/dsh-usage-stats/model-detection?' + search.toString(), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.modelDetection = function (body) {
        return fetch('/api/dsh-usage-stats/model-detection', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) }).then(readJson)
      }
      UsageApi.prototype.modelDetectionModels = function (provider) {
        return fetch('/api/dsh-usage-stats/model-detection-models?' + new URLSearchParams(provider ? { provider: provider } : {}).toString(), { headers: { accept: 'application/json' } }).then(readJson)
      }
      UsageApi.prototype.modelFingerprintEngine = function (body) {
        return fetch('/api/dsh-usage-stats/model-fingerprint-engine', body === undefined ? { headers: { accept: 'application/json' } } : {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body),
        }).then(readJson)
      }
      return UsageApi
    })()

// __DSH_USAGE_STATS_STYLES__
var clientStyles = createClientStyles()
var styles = clientStyles.styles
var SEAT_CSS = clientStyles.seatCss
var SEAT_COLOR_CHOICES = clientStyles.seatColors || []
var UI_THEME_CHOICES = clientStyles.uiThemes || ['host', 'obsidian', 'warm', 'crystal']
var UI_ACCENT_CHOICES = clientStyles.uiAccents || []
var UI_THEME_LABELS = { host: '跟随宿主', obsidian: '深空黑曜', warm: '暖炭玄岩', crystal: '白昼冷晶' }
var UI_ACCENT_LABELS = { auto: '默认', cobalt: '钴蓝', iris: '鸢尾紫', emerald: '翡翠绿', amber: '琥珀金', mono: '钛银' }
var UI_APPEARANCE_KEY = 'dshus.appearance.v1'
var uiAppearanceState = { theme: 'host', accent: 'auto' }
var uiAppearanceListeners = new Set()
var uiAppearanceWrites = 0

function uiSyncRootDataset() {
      try {
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset) {
          if (uiAppearanceState.theme === 'host') delete document.documentElement.dataset.dshusTheme
          else document.documentElement.dataset.dshusTheme = uiAppearanceState.theme
          if (uiAppearanceState.accent === 'auto') delete document.documentElement.dataset.dshusAccent
          else document.documentElement.dataset.dshusAccent = uiAppearanceState.accent
        }
      } catch (e) { /* best-effort theming */ }
    }

function uiNormalizeTheme(theme) {
      return UI_THEME_CHOICES.indexOf(theme) >= 0 ? theme : 'host'
    }

function uiNormalizeAccent(accent) {
      for (var i = 0; i < UI_ACCENT_CHOICES.length; i++) {
        if (UI_ACCENT_CHOICES[i].name === accent) return accent
      }
      return 'auto'
    }

function uiReadCachedAppearance() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return
        var raw = window.localStorage.getItem(UI_APPEARANCE_KEY)
        if (!raw) return
        var parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') {
          uiAppearanceState = { theme: uiNormalizeTheme(parsed.theme), accent: uiNormalizeAccent(parsed.accent) }
          uiSyncRootDataset()
        }
      } catch (e) { /* storage unavailable */ }
    }

function uiApplyAppearance(theme, accent) {
      var nextTheme = theme !== undefined ? uiNormalizeTheme(theme) : uiAppearanceState.theme
      var nextAccent = accent !== undefined ? uiNormalizeAccent(accent) : uiAppearanceState.accent
      var changed = nextTheme !== uiAppearanceState.theme || nextAccent !== uiAppearanceState.accent
      uiAppearanceState = { theme: nextTheme, accent: nextAccent }
      uiSyncRootDataset()
      try {
        if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
          window.localStorage.setItem(UI_APPEARANCE_KEY, JSON.stringify(uiAppearanceState))
        }
      } catch (e) { /* ignore storage errors */ }
      if (changed) {
        uiAppearanceListeners.forEach(function (fn) { try { fn(uiAppearanceState) } catch (e) { /* ignore */ } })
      }
      return uiAppearanceState
    }

function useUiAppearance() {
      var state = React.useState(uiAppearanceState)
      var current = state[0], setCurrent = state[1]
      React.useEffect(function () {
        var onChange = function (next) { setCurrent({ theme: next.theme, accent: next.accent }) }
        uiAppearanceListeners.add(onChange)
        if (current.theme !== uiAppearanceState.theme || current.accent !== uiAppearanceState.accent) {
          setCurrent({ theme: uiAppearanceState.theme, accent: uiAppearanceState.accent })
        }
        return function () { uiAppearanceListeners.delete(onChange) }
      }, [])
      return current
    }

uiReadCachedAppearance()
// Stamped into the diagnostics so a stale renderer bundle (the host can serve
// last build until the window is reloaded) is distinguishable from a real
// layout regression.
var SEAT_REV = SEAT_CSS.indexOf('rs2-menu.rs2-menu-adv') >= 0 ? 'r227'
  : SEAT_CSS.indexOf('width:max-content') >= 0 ? 'r222' : 'legacy'

function injectStyles() {
      // Always refresh the stylesheet content, even when the element already
      // exists: a previous in-page load may have injected an older version
      // (e.g. stretched cells) whose rules would otherwise keep applying.
      var style = document.getElementById(STYLE_ID)
      if (!style) {
        style = document.createElement('style')
        style.id = STYLE_ID
        document.head.appendChild(style)
      }
      // Attribution is written to the element, not into the CSS text: another
      // plugin that claims an unattributed injected <style> and deletes it on
      // unload would otherwise take this stylesheet with it.
      if (style.dataset) {
        style.dataset.plugin = 'dsh-usage-stats'
        style.dataset.pluginCss = 'dsh-usage-stats/client'
        style.dataset.dshPlugin = 'usage-stats'
      }
      style.textContent = styles + (accountQuotasClient ? '\n' + accountQuotasClient.css : '')
    }

function markUsageNavIcon() {
      var label = t('用量统计')
      // Host markup moved around before (the icon svg is not always a direct
      // child and the label is not always the first span), so match any span
      // or the whole button text, and also scan open-dialog navs as a fallback.
      var buttons = document.querySelectorAll('[data-shortcut-modal="settings"] nav button, dialog[open] nav button')
      for (var i = 0; i < buttons.length; i++) {
        var button = buttons[i]
        var matched = button.textContent.trim() === label
        var spans = button.querySelectorAll('span')
        for (var j = 0; j < spans.length && !matched; j++) {
          if (spans[j].textContent.trim() === label) matched = true
        }
        if (matched) button.setAttribute('data-dshus-nav-icon', '')
        else if (button.hasAttribute('data-dshus-nav-icon')) button.removeAttribute('data-dshus-nav-icon')
      }
    }

function watchUsageNavIcon() {
      if (typeof MutationObserver === 'undefined' || !document.body) return function () {}
      markUsageNavIcon()
      var observer = new MutationObserver(markUsageNavIcon)
      observer.observe(document.body, { childList: true, subtree: true })
      return function () { observer.disconnect() }
    }

function buildHeatmap(dayMap, days, tzMin, pageWeeks) {
      var todayKey = new Date(Date.now() - tzMin * 60000).toISOString().slice(0, 10)
      var todayOrdinal = Date.parse(todayKey + 'T00:00:00Z') / 86400000
      var firstOrdinal = days > 0 ? todayOrdinal - days + 1 : todayOrdinal - 364
      if (!(days > 0)) {
        dayMap.forEach(function (_bucket, date) {
          var ordinal = Date.parse(date + 'T00:00:00Z') / 86400000
          if (Number.isFinite(ordinal) && ordinal < firstOrdinal) firstOrdinal = ordinal
        })
      }
      // Monday is always the first cell in a column. This keeps every
      // calendar week's seven days together, including the incomplete week
      // at either end of the available history.
      var todayWeekStart = Date.parse(weekStart(todayKey) + 'T00:00:00Z') / 86400000
      var firstWeekStart = Date.parse(weekStart(new Date(firstOrdinal * 86400000).toISOString().slice(0, 10)) + 'T00:00:00Z') / 86400000
      var colCount = Math.max(pageWeeks, Math.round((todayWeekStart - firstWeekStart) / 7) + 1)
      var firstColOrdinal = todayWeekStart - (colCount - 1) * 7
      function key(ordinal) { return new Date(ordinal * 86400000).toISOString().slice(0, 10) }
      var weeks = []
      var max = 0
      for (var col = 0; col < colCount; col++) {
        var colStart = firstColOrdinal + col * 7
        var cells = []
        for (var i = 0; i < 7; i++) {
          var ordinal = colStart + i
          var k = key(ordinal)
          var inWindow = ordinal >= firstOrdinal && ordinal <= todayOrdinal
          var bucket = dayMap.get(k) || null
          var v = bucket ? bucket.billed : 0
          if (v > max && inWindow) max = v
          cells.push({ date: k, value: v, bucket: bucket, inWindow: inWindow })
        }
        weeks.push({ start: key(colStart), cells: cells })
      }
      return { weeks: weeks, max: max, today: todayKey }
    }

function weekStart(date) {
      var ordinal = Date.parse(date + 'T00:00:00Z') / 86400000
      var day = (new Date(ordinal * 86400000).getUTCDay() + 6) % 7
      return new Date((ordinal - day) * 86400000).toISOString().slice(0, 10)
    }

function weeklyBuckets(dayMap, dayModelMap) {
      var buckets = new Map()
      var models = new Map()
      dayMap.forEach(function (day, date) {
        var key = weekStart(date)
        var bucket = buckets.get(key)
        if (!bucket) { bucket = { date: key, billed: 0, calls: 0 }; buckets.set(key, bucket) }
        bucket.billed += day.billed || 0
        bucket.calls += day.calls || 0
        var dailyModels = dayModelMap.get(date) || []
        var modelBuckets = models.get(key)
        if (!modelBuckets) { modelBuckets = new Map(); models.set(key, modelBuckets) }
        dailyModels.forEach(function (model) {
          var current = modelBuckets.get(model.key)
          if (!current) {
            current = { key: model.key, provider: model.provider, model: model.model, billed: 0, calls: 0 }
            modelBuckets.set(model.key, current)
          }
          current.billed += model.billed || 0
          current.calls += model.calls || 0
        })
      })
      var modelLists = new Map()
      models.forEach(function (items, key) {
        modelLists.set(key, Array.from(items.values()).sort(function (a, b) { return b.billed - a.billed }))
      })
      return { buckets: buckets, models: modelLists }
    }

function heatLevel(value, max) {
      if (!(value > 0) || !(max > 0)) return 0
      var r = value / max
      if (r > 0.75) return 4
      if (r > 0.5) return 3
      if (r > 0.25) return 2
      return 1
    }

function cellColor(level) {
      switch (level) {
        case 1: return 'color-mix(in srgb, var(--dshus-heat, #22c55e) 22%, transparent)'
        case 2: return 'color-mix(in srgb, var(--dshus-heat, #22c55e) 45%, transparent)'
        case 3: return 'color-mix(in srgb, var(--dshus-heat, #22c55e) 72%, transparent)'
        case 4: return 'var(--dshus-heat, #22c55e)'
        default: return ''
      }
    }

function Heatmap(props) {
      var weekly = props.mode === 'weekly'
      var weeklyData = weekly ? weeklyBuckets(props.dayMap, props.dayModelMap) : null
      var weeklyMax = 0
      if (weekly) weeklyData.buckets.forEach(function (bucket) { weeklyMax = Math.max(weeklyMax, bucket.billed || 0) })
      var dayMap = props.dayMap
      var dayModelMap = props.dayModelMap
      var days = props.days
      var focusKey = props.focusKey || ''
      var MIN_CELL = 15
      var GAP = 5
      // Reserve space at both edges so the grid fits the pane and clears its pager.
      var EDGE_GUTTER = 4
      var viewportRef = React.useRef(null)
      var widthState = React.useState(0)
      var width = widthState[0]
      var setWidth = widthState[1]
      // Paging is owned by the usage page, which renders the arrows in the card
      // header. The index arrives as props.pageIndex and the geometry this
      // component computes goes back out through props.onPageInfo, so pageCount
      // and the visible window stay in one place.
      var reportPageInfo = props.onPageInfo
      var tipState = React.useState(null)
      var tip = tipState[0]
      var setTip = tipState[1]
      var selectedWeekState = React.useState(null)
      var selectedWeek = selectedWeekState[0]
      var setSelectedWeek = selectedWeekState[1]
      var hideTimerRef = React.useRef(null)
      var modelCacheRef = React.useRef(new Map())
      var modelVersionState = React.useState(0)
      var modelVersion = modelVersionState[0]
      var setModelVersion = modelVersionState[1]
      var tipRef = React.useRef(null)

      var modelCacheKey = function (date) { return String(props.syncedAt || 0) + '|' + (props.modelKey || '') + '|' + date }
      var modelResult = function (date) {
        var result
        if (weekly) result = { status: 'ready', models: weeklyData.models.get(weekStart(date)) || [] }
        else if (dayModelMap.has(date)) result = { status: 'ready', models: dayModelMap.get(date) || [] }
        else result = modelCacheRef.current.get(modelCacheKey(date)) || { status: props.loadDayModels ? 'idle' : 'unavailable', models: [] }
        return { status: result.status, models: groupModelRows(result.models) }
      }
      var requestModels = function (cell) {
        if (weekly || !cell.inWindow || !cell.bucket || !props.loadDayModels || dayModelMap.has(cell.date)) return
        var key = modelCacheKey(cell.date)
        if (modelCacheRef.current.has(key)) return
        modelCacheRef.current.set(key, { status: 'loading', models: [] })
        Promise.resolve().then(function () { return props.loadDayModels(cell.date) }).then(function (models) {
          modelCacheRef.current.set(key, { status: 'ready', models: models })
          setModelVersion(function (v) { return v + 1 })
        }).catch(function () {
          modelCacheRef.current.set(key, { status: 'error', models: [] })
          setModelVersion(function (v) { return v + 1 })
        })
      }

      // useLayoutEffect measures before the first renderer paint, so changing
      // range or resizing the pane does not briefly show a one-week strip.
      var useMeasureEffect = React.useLayoutEffect || React.useEffect
      useMeasureEffect(function () {
        var node = viewportRef.current
        if (!node) return
        var measure = function () {
          var nextWidth = Math.max(0, node.clientWidth)
          setWidth(nextWidth)
        }
        measure()
        var observer = window.ResizeObserver ? new window.ResizeObserver(measure) : null
        if (observer) observer.observe(node)
        else if (window.addEventListener) window.addEventListener('resize', measure)
        return function () {
          if (observer) observer.disconnect()
          else if (window.removeEventListener) window.removeEventListener('resize', measure)
        }
      }, [])

      // Fit complete weeks inside the viewport padding, then let their cells use
      // the remaining width. MAX_CELL keeps the calendar from turning into a
      // sparse wall of squares when the settings pane is dragged wide.
      var heatAreaWidth = Math.max(0, width - EDGE_GUTTER * 2)
      var visibleCount = Math.min(53, Math.max(1, Math.floor((heatAreaWidth + GAP) / (MIN_CELL + GAP))))
      var CELL = heatAreaWidth > 0 ? Math.min(25, Math.max(MIN_CELL, (heatAreaWidth - (visibleCount - 1) * GAP) / visibleCount)) : MIN_CELL
      var STEP = CELL + GAP
      var heat = buildHeatmap(dayMap, days, props.tz, visibleCount)
      var pageCount = Math.max(1, Math.ceil(heat.weeks.length / visibleCount))
      var page = props.pageIndex == null ? 0 : Math.min(Math.max(0, props.pageIndex), pageCount - 1)
      var end = heat.weeks.length - page * visibleCount
      var weeks = heat.weeks.slice(Math.max(0, end - visibleCount), end)

      // Publish the paging geometry to the card header. Report the column start
      // (Monday, the same key the grid renders as data-week-start) so the label
      // and the pager state always describe the window actually on screen.
      React.useEffect(function () {
        if (!reportPageInfo) return
        var first = weeks.length > 0 ? weeks[0].start : null
        var lastKey = weeks.length > 0 ? weeks[weeks.length - 1].start : null
        var last = lastKey !== null && lastKey > heat.today ? heat.today : lastKey
        reportPageInfo({
          page: page,
          pageCount: pageCount,
          first: first,
          last: last,
          firstMonth: first === null ? '' : monthShort(first),
          lastMonth: last === null ? '' : monthShort(last),
        })
      }, [reportPageInfo, page, pageCount, visibleCount, props.mode, days, dayMap, heat.today])

      var clearHideTimer = function () {
        if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current)
        hideTimerRef.current = null
      }
      var hideTip = function () { clearHideTimer(); setTip(null) }
      var hideTipSoon = function () {
        clearHideTimer()
        hideTimerRef.current = setTimeout(function () { setTip(null) }, 120)
      }
      React.useEffect(function () {
        if (window.addEventListener) window.addEventListener('resize', hideTip)
        return function () {
          clearHideTimer()
          if (window.removeEventListener) window.removeEventListener('resize', hideTip)
        }
      }, [])
      var TIP_GAP = 8
      var TIP_MARGIN = 10
      /**
       * Anchor the tooltip to the BOTTOM-RIGHT of the hovered cell so it never
       * covers the cell or the days around it. Only when that would leave the
       * window do we fall back: align to the right edge, then flip above.
       * Kept as a pure function of the anchor + size so the post-render measure
       * pass can re-run it once the real tooltip height is known.
       */
      var placeTip = function (anchor, tipWidth, tipHeight) {
        var x = anchor.right + TIP_GAP
        if (x + tipWidth > window.innerWidth - TIP_MARGIN) {
          // Not enough room on the right: hang it off the left of the cell
          // instead of letting it run past the window edge.
          x = anchor.left - TIP_GAP - tipWidth
        }
        if (x < TIP_MARGIN) x = Math.max(TIP_MARGIN, Math.min(anchor.right + TIP_GAP, window.innerWidth - tipWidth - TIP_MARGIN))

        var y = anchor.bottom + TIP_GAP
        if (y + tipHeight > window.innerHeight - TIP_MARGIN) {
          // No room below: flip above the cell.
          y = anchor.top - TIP_GAP - tipHeight
        }

        return {
          x: Math.max(TIP_MARGIN, Math.min(window.innerWidth - tipWidth - TIP_MARGIN, x)),
          y: Math.max(TIP_MARGIN, Math.min(window.innerHeight - tipHeight - TIP_MARGIN, y)),
        }
      }
      // Must mirror .dshus-heat-tip's own width/max-width so the first, pre-measure
      // placement already picks the right side; the measure effect then corrects
      // both axes from the real box.
      var tipWidthFor = function () { return Math.min(320, window.innerWidth - 20) }
      var showTip = function (e, cell) {
        clearHideTimer()
        requestModels(cell)
        var models = modelResult(cell.date).models
        var bounds = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null
        var anchor = bounds ? { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom } : { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }
        var position = placeTip(anchor, tipWidthFor(), Math.min(window.innerHeight - 20, 80 + models.length * 25))
        setTip(function (previous) {
          if (previous && previous.anchor && previous.cell.date === cell.date && previous.cell.bucket === cell.bucket && previous.cell.inWindow === cell.inWindow && previous.days === days && previous.mode === props.mode && previous.anchor.left === anchor.left && previous.anchor.top === anchor.top && previous.anchor.right === anchor.right && previous.anchor.bottom === anchor.bottom) return previous
          return { x: position.x, y: position.y, anchor: anchor, cell: cell, days: days, mode: props.mode }
        })
      }
      var tipEl = null
      if (tip !== null && tip.days === days && tip.mode === props.mode) {
        var weekDate = weekly ? weekStart(tip.cell.date) : tip.cell.date
        var bucket = weekly ? weeklyData.buckets.get(weekDate) : tip.cell.bucket
        var tipInWindow = weekly || tip.cell.inWindow
        var tipValue = bucket ? bucket.billed || 0 : 0
        var detail = modelResult(tip.cell.date)
        var modelRows = detail.models.map(function (m) {
          return React.createElement('div', { className: 'dshus-tip-row', key: m.key },
            m.key === '__all__' || m.key === '__rest__' ? null : React.createElement(ModelBrandIcon, { name: m.model, size: 13 }),
            React.createElement('span', { className: 'dshus-tip-swatch', style: { background: sharedModelColor(m.model) } }),
            React.createElement('span', { className: 'dshus-tip-label', 'data-dshus-tip': m.model }, m.model),
            React.createElement('strong', { 'data-dshus-tip': fmtExact(m.billed) + ' tokens' }, fmt(m.billed)),
          )
        })
        tipEl = React.createElement('div', {
          className: 'dshus-tip dshus-heat-tip',
          ref: tipRef,
          style: { left: tip.x, top: tip.y },
          onMouseEnter: clearHideTimer,
          onMouseLeave: hideTip,
        },
          React.createElement('div', { className: 'dshus-tip-name', 'data-dshus-tip': bucket ? fmtExact(tipValue) + ' tokens' : undefined }, weekly ? weekDate.replace(/^(\d{4})-(\d{2})-(\d{2})$/, function (_match, year, month, day) { return t('{year}年{month}月{day}日起的一周', { year: year, month: month, day: day }) }) : tip.cell.date),
          tipInWindow && React.createElement('div', { className: 'dshus-tip-val', 'data-dshus-tip': bucket ? fmtExact(tipValue) + ' tokens' : undefined }, bucket ? fmt(tipValue) + ' tokens' : t('无记录')),
          !tipInWindow && React.createElement('div', { className: 'dshus-tip-val' }, t('不在所选时间范围内')),
          tipInWindow && modelRows,
          tipInWindow && bucket && detail.models.length === 0 && !weekly && React.createElement('div', { className: 'dshus-tip-val' },
            detail.status === 'loading' || detail.status === 'idle' ? t('正在读取模型明细…') : t('模型明细暂不可用'),
          ),
          tipInWindow && React.createElement('div', { className: 'dshus-tip-row', style: { color: 'var(--dshus-accent-2, #60a5fa)' } },
            React.createElement('span', { className: 'dshus-tip-label' }, t('总调用次数')),
            React.createElement('strong', null, t('{count} 次', { count: fmtExact(bucket && bucket.calls) })),
          ),
        )
      }
      useMeasureEffect(function () {
        if (!tip || !tipRef.current) return
        var bounds = tipRef.current.getBoundingClientRect()
        var position = placeTip(tip.anchor, bounds.width, bounds.height)
        if (Math.abs(position.x - tip.x) > .5 || Math.abs(position.y - tip.y) > .5) {
          setTip(function (current) { return current === tip ? Object.assign({}, tip, position) : current })
        }
      }, [tip, modelVersion, width, props.mode, days])

      var segs = []
      var prevMonth = ''
      for (var wi = 0; wi < weeks.length; wi++) {
        var monthDate = weeks[wi].cells[6].date
        var m = monthShort(monthDate > heat.today ? heat.today : monthDate)
        if (m !== prevMonth) {
          if (prevMonth !== '') segs[segs.length - 1].end = wi - 1
          segs.push({ label: m, start: wi, end: wi })
          prevMonth = m
        }
      }
      if (segs.length > 0) segs[segs.length - 1].end = weeks.length - 1
      var heatWidth = weeks.length * STEP - GAP
      var labelWidth = Math.max(36, heatWidth)
      var monthLabels = segs.map(function (seg, i) {
        var cx = ((seg.start + seg.end) / 2) * STEP + CELL / 2 + (labelWidth - heatWidth) / 2
        // Keep the label fully inside the strip even for a 1-week edge month
        // (wider labels like 12月 need extra room on both sides).
        cx = Math.min(Math.max(cx, 16), labelWidth - 16)
        return React.createElement('span', {
          key: 'ml' + i,
          style: { position: 'absolute', left: cx, transform: 'translateX(-50%)', whiteSpace: 'nowrap' },
        }, seg.label)
      })
      var monthRow = React.createElement('div', {
        className: 'dshus-heat-label-month',
        style: { position: 'relative', width: labelWidth, height: 16 },
      }, monthLabels)

      var activeWeek = weekly && tip && tip.mode === props.mode ? weekStart(tip.cell.date) : selectedWeek
      var weekCols = weeks.map(function (week, w) {
        var weekBucket = weekly && weeklyData.buckets.get(week.start)
        var weekValue = weekBucket ? weekBucket.billed || 0 : 0
        var filledCells = weekly && weekValue > 0 && weeklyMax > 0 ? Math.max(1, Math.round(weekValue / weeklyMax * 7)) : 0
        return React.createElement('div', { className: 'dshus-heat-col' + (weekly && activeWeek === week.start ? ' weekly-active' : ''), key: week.start, 'data-week-start': week.start },
          week.cells.map(function (cell, c) {
            if (!cell.inWindow && !weekly) {
              return React.createElement('div', {
                className: 'dshus-cell',
                key: w + '-' + c,
                role: 'gridcell',
                'aria-label': cell.date + t('，不在所选时间范围内'),
                onMouseMove: function (e) { showTip(e, cell) },
                onClick: function (e) { if (weekly) setSelectedWeek(week.start); if (e) showTip(e, cell) },
                onMouseLeave: hideTipSoon,
              })
            }
            var level = heatLevel(cell.value, heat.max)
            var models = modelResult(cell.date).models
            var filled = weekly && c >= 7 - filledCells
            // Legend focus: days that used the pinned model keep full strength,
            // every other day fades so the model's own rhythm stands out.
            var focusCls = ''
            if (focusKey) {
              var focusBilled = 0
              for (var fi = 0; fi < models.length; fi++) {
                if (sharedNormModelKey(models[fi].model || models[fi].key) === focusKey) focusBilled += models[fi].billed || 0
              }
              focusCls = focusBilled > 0 ? ' is-focus' : ' is-dim'
            }
            var ariaLabel = t('{time}: {tokens} tokens，{count} 次调用', { time: weekly ? t('{date} 当周', { date: cell.date }) : cell.date, count: fmtExact(weekly ? weekBucket && weekBucket.calls : cell.bucket && cell.bucket.calls), tokens: fmtExact(weekly ? weekBucket && weekBucket.billed : cell.value) })
            if (models.length > 0) ariaLabel += '；' + models.map(function (m) { return m.model + ' ' + fmtExact(m.billed) }).join('；')
            return React.createElement('div', {
              className: 'dshus-cell' + (filled ? ' weekly-filled' : '') + focusCls,
              key: w + '-' + c,
              tabIndex: 0,
              role: 'gridcell',
              'data-level': !weekly && level > 0 ? String(level) : undefined,
              'aria-label': ariaLabel,
              onMouseMove: function (e) { showTip(e, cell) },
              onClick: function (e) { if (weekly) setSelectedWeek(week.start); if (e) showTip(e, cell) },
              onMouseLeave: hideTipSoon,
              onFocus: function (e) {
                var rect = e.currentTarget.getBoundingClientRect()
                showTip({ currentTarget: e.currentTarget, clientX: rect.left, clientY: rect.bottom }, cell)
              },
              onBlur: hideTip,
              style: weekly ? (filled ? { background: 'var(--dshus-week-fill, #0089ff)' } : undefined) : (level > 0 ? { background: cellColor(level) } : undefined),
            })
          }),
        )
      })

      return React.createElement('div', { className: weekly ? 'dshus-heat-weekly' : undefined },
        React.createElement('div', { className: 'dshus-heat-wrap' },
          React.createElement('div', {
            className: 'dshus-heat-viewport',
            ref: viewportRef,
            'data-page': page,
            'data-page-count': pageCount,
            style: { '--dshus-cell-size': CELL + 'px' },
          },
            React.createElement('div', { className: 'dshus-heat', key: props.mode + '-' + page + '-' + visibleCount, role: 'grid', 'aria-label': t('使用量热力图') }, weekCols),
            monthRow,
          ),
        ),
        // The legend maps colour intensity to usage volume.
        React.createElement('div', { className: 'dshus-heat-legend', 'aria-hidden': 'true' },
          React.createElement('span', null, t('少')),
          [1, 2, 3, 4].map(function (level) {
            return React.createElement('span', { className: 'dshus-heat-legend-cell', key: 'lg' + level, style: { background: cellColor(level) } })
          }),
          React.createElement('span', null, t('多')),
        ),
        tipEl,
      )
    }

function heatArrow(left) {
      return React.createElement('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': true },
        React.createElement('path', { d: left ? 'M11 3 4 8l7 5Z' : 'M5 3l7 5-7 5Z', fill: 'currentColor' }),
      )
    }

function HeatPager(props) {
      var info = props.info
      var range = ''
      if (info && info.firstMonth) range = info.firstMonth === info.lastMonth ? info.firstMonth : info.firstMonth + ' – ' + info.lastMonth
      var canOlder = Boolean(info) && info.page < info.pageCount - 1
      var canNewer = Boolean(info) && info.page > 0
      return React.createElement('div', {
        className: 'dshus-heat-nav-group' + (info && info.pageCount > 1 ? '' : ' dshus-heat-nav-static'),
        role: 'group',
        'aria-label': t('热力图翻页'),
      },
        React.createElement('span', { className: 'dshus-heat-nav-label', 'data-dshus-tip': t('当前显示的日期范围') }, range),
        React.createElement('button', {
          type: 'button',
          className: 'dshus-heat-nav',
          'aria-label': t('查看更早日期'),
          disabled: !canOlder,
          onClick: function () { props.onStep(1) },
        }, heatArrow(true)),
        React.createElement('button', {
          type: 'button',
          className: 'dshus-heat-nav',
          'aria-label': t('查看较新日期'),
          disabled: !canNewer,
          onClick: function () { props.onStep(-1) },
        }, heatArrow(false)),
      )
    }

function useGrowIn(active) {
      var grownState = React.useState(false)
      var grown = grownState[0]
      var ref = React.useRef(null)
      React.useEffect(function () {
        if (grown) return
        var el = ref.current
        if (!el || !active) return
        var started = false
        var io = null
        function start() {
          if (started) return
          started = true
          window.requestAnimationFrame(function () {
            window.requestAnimationFrame(function () { grownState[1](true) })
          })
        }
        if (typeof IntersectionObserver === 'undefined') { start(); return undefined }
        io = new IntersectionObserver(function (entries) {
          for (var ei = 0; ei < entries.length; ei++) {
            if (entries[ei].isIntersecting) {
              start()
              io.disconnect()
              break
            }
          }
        }, { threshold: 0.15 })
        io.observe(el)
        return function () {
          if (io !== null) io.disconnect()
        }
      }, [active])
      return [grown, ref]
    }

function sharedNormModelKey(name) {
      var s = String(name || '').trim()
      var low = s.toLowerCase()
      var slash = low.lastIndexOf('/')
      if (slash !== -1) low = low.slice(slash + 1)
      var colon = low.indexOf(':')
      if (colon !== -1) low = low.slice(0, colon)
      if (low.endsWith('-free')) low = low.slice(0, -5)
      if (low === 'x-preview-f' || low === 'x-preview' || low === 'x-privew' || low === 'x-privew-f' || low === 'ox' || low === 'ox-alpha') low = 'glm-5.3-flash'
      return low
    }

function sharedModelDisplayName(name) {
      var s = String(name || '').trim()
      var slash = s.lastIndexOf('/')
      return slash !== -1 ? s.slice(slash + 1) : s
    }

/** Team card headline: the workspace directory name, not the first session's
 * title — a team is the project several sessions share. Falls back to the
 * stored title for sessions without a workspace (detection, legacy rows). */
function teamWorkspaceName(team) {
      var cwd = String((team && team.cwd) || '').trim()
      if (cwd) {
        var parts = cwd.split(/[\\/]/).filter(function (part) { return part.length > 0 })
        if (parts.length > 0) return parts[parts.length - 1]
      }
      return (team && team.title) || ''
    }

function groupModelRows(rows) {
      var merged = []
      var index = Object.create(null)
      for (var i = 0; i < rows.length; i++) {
        var entry = rows[i]
        if (entry.key === '__all__') { merged.push(entry); continue }
        var modelId = sharedNormModelKey(entry.model || entry.key)
        var existing = index[modelId]
        if (existing === undefined) {
          index[modelId] = merged.length
          merged.push({ key: 'by-model:' + modelId, provider: '', model: sharedModelDisplayName(entry.model), billed: entry.billed || 0 })
        } else {
          merged[existing].billed += entry.billed || 0
        }
      }
      return merged.sort(function (a, b) { return (b.billed || 0) - (a.billed || 0) })
    }

var MODEL_FAMILY_PALETTES = {
      deepseek: { dark: ['#4F8BFF', '#58C4F6', '#818CF8', '#38BDF8'], light: ['#2563EB', '#0284C7', '#4F46E5', '#0369A1'] },
      claude:   { dark: ['#F59E0B', '#FB7185', '#F97316', '#FBBF24'], light: ['#D97706', '#E11D48', '#C2410C', '#B45309'] },
      gemini:   { dark: ['#38BDF8', '#22D3EE', '#60A5FA', '#2DD4BF'], light: ['#0284C7', '#0891B2', '#2563EB', '#0D9488'] },
      gpt:      { dark: ['#34D399', '#4ADE80', '#10B981', '#5EEAD4'], light: ['#059669', '#16A34A', '#047857', '#0F766E'] },
      qwen:     { dark: ['#A78BFA', '#C084FC', '#E879F9', '#F472B6'], light: ['#7C3AED', '#9333EA', '#C026D3', '#DB2777'] },
      glm:      { dark: ['#2DD4BF', '#5BC4BE', '#38BDF8', '#818CF8'], light: ['#0D9488', '#0F766E', '#0284C7', '#4F46E5'] },
      other:    { dark: ['#60A5FA', '#A78BFA', '#34D399', '#F59E0B', '#FB7185', '#22D3EE', '#F472B6', '#84CC16'], light: ['#2563EB', '#7C3AED', '#059669', '#D97706', '#E11D48', '#0891B2', '#DB2777', '#65A30D'] },
    }

var sharedModelColors = MODEL_FAMILY_PALETTES.other.dark

function detectModelFamily(name) {
      var s = String(name || '').toLowerCase()
      if (/deepseek/.test(s)) return 'deepseek'
      if (/claude|anthropic|opus|sonnet|haiku/.test(s)) return 'claude'
      if (/gemini|gemma/.test(s)) return 'gemini'
      if (/gpt|openai|codex|\bo[134](?:-|\b)/.test(s)) return 'gpt'
      if (/qwen|qwq/.test(s)) return 'qwen'
      if (/glm|chatglm/.test(s)) return 'glm'
      return 'other'
    }

function isLightUiMode() {
      if (uiAppearanceState.theme === 'crystal') return true
      if (uiAppearanceState.theme === 'obsidian' || uiAppearanceState.theme === 'warm') return false
      try {
        if (typeof document !== 'undefined') {
          var body = document.body
          var root = document.documentElement
          if (body && typeof body.hasAttribute === 'function') {
            if (body.hasAttribute('data-ds-dark-theme')) return false
            if (root && typeof root.hasAttribute === 'function' && root.hasAttribute('data-ds-theme-source')) return true
          }
          if (root) {
            var cls = String(root.className || '') + ' ' + String((body && body.className) || '')
            if (/(?:^|\s)(?:light|theme-light|light-theme)(?:\s|$)/.test(cls)) return true
          }
        }
      } catch (e) { /* ignore */ }
      return false
    }

function sharedModelColor(name) {
      var key = sharedNormModelKey(name)
      var family = detectModelFamily(key)
      var bucket = MODEL_FAMILY_PALETTES[family] || MODEL_FAMILY_PALETTES.other
      var list = isLightUiMode() ? bucket.light : bucket.dark
      var hash = 0
      for (var i = 0; i < key.length; i++) hash = ((hash * 31) + key.charCodeAt(i)) >>> 0
      return list[hash % list.length]
    }

var opticalVialSeq = 0

function OpticalVial(props) {
      var pctRaw = Number(props.pct)
      var hasVal = Number.isFinite(pctRaw)
      var pct = hasVal ? Math.max(0, Math.min(100, pctRaw)) : 0
      var fillVisual = hasVal ? Math.max(8, Math.min(94, pct)) : 8
      var sloshState = React.useState(false)
      var slosh = sloshState[0], setSlosh = sloshState[1]
      var timerRef = React.useRef(null)
      var idRef = React.useRef(null)
      if (!idRef.current) idRef.current = 'dshus-vial-clip-' + (++opticalVialSeq)
      var clipId = idRef.current
      var gradId = clipId + '-g'

      React.useEffect(function () {
        return function () { if (timerRef.current) clearTimeout(timerRef.current) }
      }, [])

      function triggerSlosh() {
        setSlosh(false)
        if (timerRef.current) clearTimeout(timerRef.current)
        var fire = function () {
          setSlosh(true)
          timerRef.current = setTimeout(function () { setSlosh(false) }, 980)
        }
        if (typeof setTimeout === 'function') timerRef.current = setTimeout(fire, 16)
        else fire()
      }

      var tone = props.tone || (pct >= 75 ? 'high' : pct >= 30 ? 'mid' : 'low')
      var palette = tone === 'healthy' ? ['#10b981', '#34d399', '#6ee7b7']
        : tone === 'warn' ? ['#d97706', '#f59e0b', '#fcd34d']
        : tone === 'low' ? ['#dc2626', '#ef4444', '#fca5a5']
        : tone === 'high' ? ['#6366f1', '#8b5cf6', '#c4b5fd']
        : ['#2563eb', '#4f8bff', '#7dd3fc']
      var surfaceY = 12 + (1 - fillVisual / 100) * 62
      var displayText = props.valueText != null ? props.valueText : (hasVal ? Math.round(pct) + '%' : '—')

      return React.createElement('button', {
        type: 'button',
        className: 'dshus-vial-wrap' + (props.compact ? ' dshus-vial-compact' : '') + (slosh ? ' dshus-vial-slosh' : ''),
        style: { '--dshus-vial-tone': palette[1] },
        onClick: triggerSlosh,
        'aria-label': props.ariaLabel || ((props.caption || '') + ' ' + displayText),
        'data-dshus-tip': props.tip,
      },
        React.createElement('svg', { className: 'dshus-vial-svg', viewBox: '0 0 44 82', 'aria-hidden': 'true' },
          React.createElement('defs', null,
            React.createElement('clipPath', { id: clipId },
              React.createElement('rect', { x: 10.5, y: 8.5, width: 23, height: 67, rx: 11.5 }),
            ),
            React.createElement('linearGradient', { id: gradId, x1: '0', y1: '0', x2: '0', y2: '1' },
              React.createElement('stop', { offset: '0%', stopColor: palette[2], stopOpacity: '0.96' }),
              React.createElement('stop', { offset: '38%', stopColor: palette[1], stopOpacity: '0.88' }),
              React.createElement('stop', { offset: '100%', stopColor: palette[0], stopOpacity: '0.94' }),
            ),
          ),
          /* Glass body interior */
          React.createElement('rect', { x: 9.5, y: 7.5, width: 25, height: 69, rx: 12.5, fill: 'rgba(15,23,42,0.22)', stroke: 'rgba(214,226,255,0.26)', strokeWidth: 1.2 }),
          /* Clipped liquid column with meniscus wave & bubbles */
          React.createElement('g', { clipPath: 'url(#' + clipId + ')' },
            React.createElement('g', { className: 'dshus-vial-wave' },
              React.createElement('path', {
                d: 'M 4 ' + (surfaceY + 1).toFixed(1) + ' Q 13 ' + (surfaceY - 3).toFixed(1) + ', 22 ' + (surfaceY + 0.5).toFixed(1) + ' T 40 ' + (surfaceY + 1).toFixed(1) + ' L 40 80 L 4 80 Z',
                fill: 'url(#' + gradId + ')',
              }),
              React.createElement('ellipse', { cx: 22, cy: (surfaceY + 0.8).toFixed(1), rx: 11, ry: 2.1, fill: palette[2], fillOpacity: '0.52' }),
            ),
            React.createElement('circle', { className: 'dshus-vial-bubble', cx: 16, cy: Math.min(70, surfaceY + 16).toFixed(1), r: 1.4, fill: '#ffffff' }),
            React.createElement('circle', { className: 'dshus-vial-bubble', cx: 26, cy: Math.min(72, surfaceY + 24).toFixed(1), r: 1.1, fill: '#ffffff', style: { animationDelay: '0.35s' } }),
            React.createElement('circle', { className: 'dshus-vial-bubble', cx: 21, cy: Math.min(68, surfaceY + 10).toFixed(1), r: 0.9, fill: '#ffffff', style: { animationDelay: '0.7s' } }),
          ),
          /* Specular vertical glass reflection */
          React.createElement('rect', { x: 13.5, y: 12, width: 2.4, height: 58, rx: 1.2, fill: '#ffffff', fillOpacity: '0.24' }),
          /* Graduation scale ticks */
          React.createElement('line', { x1: 36, y1: 24, x2: 40, y2: 24, stroke: 'currentColor', strokeOpacity: '0.35', strokeWidth: 1 }),
          React.createElement('line', { x1: 36, y1: 42, x2: 41, y2: 42, stroke: 'currentColor', strokeOpacity: '0.5', strokeWidth: 1.1 }),
          React.createElement('line', { x1: 36, y1: 60, x2: 40, y2: 60, stroke: 'currentColor', strokeOpacity: '0.35', strokeWidth: 1 }),
        ),
        React.createElement('span', { className: 'dshus-vial-pct' }, displayText),
        props.caption && React.createElement('span', { className: 'dshus-vial-cap' }, props.caption),
      )
    }

function findPeakHourRange(byHour) {
      if (!Array.isArray(byHour) || !byHour.length) return ''
      var best = null
      for (var i = 0; i < byHour.length; i++) {
        var row = byHour[i]
        var val = Number(row && row.billed) || 0
        if (val > 0 && (!best || val > best.val)) best = { hour: Number(row.hour), val: val }
      }
      if (!best || !Number.isFinite(best.hour)) return ''
      var pad = function (n) { return String(n).padStart(2, '0') }
      return pad(best.hour) + ':00–' + pad((best.hour + 1) % 24) + ':00'
    }

function formatTokenMetaphor(tokens) {
      var n = Number(tokens) || 0
      if (n < 1200) return null
      function fmtCount(val) {
        return val >= 10 ? fmtExact(Math.round(val)) : Math.max(0.1, val).toFixed(1)
      }
      if (n < 400000) {
        return { key: '你的 Token 消耗相当于 {count} 部《道德经》。', count: fmtCount(n / 8000), tip: t('按《道德经》约 5 千字（约 8 千 Token）估算') }
      }
      if (n < 25000000) {
        return { key: '你的 Token 消耗相当于 {count} 部《史记》。', count: fmtCount(n / 700000), tip: t('按《史记》约 52 万字（约 70 万 Token）估算') }
      }
      if (n < 400000000) {
        return { key: '你的 Token 消耗相当于 {count} 套《二十四史》。', count: fmtCount(n / 50000000), tip: t('按《二十四史》约 4000 万字（约 5000 万 Token）估算') }
      }
      if (n < 2500000000) {
        return { key: '你的 Token 消耗相当于 {count} 套《永乐大典》。', count: fmtCount(n / 450000000), tip: t('按《永乐大典》约 3.7 亿字（约 4.5 亿 Token）估算') }
      }
      var sk = n / 1000000000
      return { key: '你的 Token 消耗相当于 {count} 套《四库全书》。', count: sk >= 100 ? fmtExact(Math.round(sk)) : sk.toFixed(1), tip: t('按《四库全书》约 8 亿字（约 10 亿 Token）估算') }
    }

function TokenMetaphorLine(props) {
      var metaphor = formatTokenMetaphor(props.totalTokens)
      if (!metaphor) return null
      return React.createElement('p', { className: 'dshus-metaphor', 'data-dshus-tip': metaphor.tip },
        t(metaphor.key, { count: metaphor.count }))
    }

function modelElementMeta(name) {
      var raw = String(name || '')
      var family = detectModelFamily(raw)
      if (family === 'deepseek') return { family: family, symbol: 'Ds', tone: '#4f8bff' }
      if (family === 'claude') return { family: family, symbol: 'Cl', tone: '#f59e0b' }
      if (family === 'gemini') return { family: family, symbol: 'Ge', tone: '#38bdf8' }
      if (family === 'gpt') return { family: family, symbol: 'Gp', tone: '#34d399' }
      if (family === 'qwen') return { family: family, symbol: 'Qw', tone: '#a78bfa' }
      if (family === 'glm') return { family: family, symbol: 'Gl', tone: '#2dd4bf' }
      if (/minimax/i.test(raw)) return { family: 'minimax', symbol: 'Mm', tone: '#fb7185' }
      var clean = sharedModelDisplayName(raw).replace(/[^A-Za-z0-9]/g, '')
      var sym = clean.length >= 2 ? clean.slice(0, 1).toUpperCase() + clean.slice(1, 2).toLowerCase() : (clean || 'Ai')
      return { family: 'other', symbol: sym, tone: sharedModelColor(raw) }
    }

var pendingSettingsTab = null
var settingsTabListeners = new Set()

function openUsageSettings(preferredTab) {
      var target = preferredTab || 'quota'
      pendingSettingsTab = target
      settingsTabListeners.forEach(function (fn) { try { fn(target) } catch (e) { /* ignore */ } })
      var openedHost = false
      try {
        if (typeof document !== 'undefined') {
          var clickUsageNav = function () {
            var navBtn = document.querySelector('[data-dshus-nav-icon]')
            if (!navBtn) {
              var label = t('用量统计')
              var btns = document.querySelectorAll('[data-shortcut-modal="settings"] nav button, dialog[open] nav button')
              for (var i = 0; i < btns.length; i++) {
                if (btns[i].textContent && btns[i].textContent.trim() === label) { navBtn = btns[i]; break }
              }
            }
            if (navBtn && typeof navBtn.click === 'function') { navBtn.click(); return true }
            return false
          }
          var existingDialog = document.querySelector('[data-shortcut-modal="settings"]')
          if (existingDialog) {
            openedHost = clickUsageNav()
          } else {
            var trigger = document.querySelector('button[data-shortcut="settings"], [data-testid="settings-button"]')
            if (!trigger) {
              var allBtns = document.querySelectorAll('aside button, nav button, footer button')
              for (var j = 0; j < allBtns.length; j++) {
                var txt = (allBtns[j].textContent || '').trim()
                if (txt === '设置' || txt === 'Settings' || txt === '設定') { trigger = allBtns[j]; break }
              }
            }
            if (trigger && typeof trigger.click === 'function') {
              trigger.click()
              openedHost = true
              if (typeof setTimeout === 'function') setTimeout(clickUsageNav, 90)
            }
          }
        }
      } catch (e) { /* fallback to dashboard below */ }
      if (!openedHost) setDashboardOpen(true)
    }

function resolveModelIconKey(name, provider) {
      var s = String(name || '').toLowerCase()
      var p = String(provider || '').toLowerCase()
      function match(str) {
        if (!str) return null
        // Platforms and aggregators first: their labels also carry a vendor
        // word ("Azure OpenAI", "Google Vertex", "Together Meta"), so a generic
        // vendor rule would claim them before the platform has a chance.
        if (/azure/.test(str)) return 'model_azure'
        if (/vertex/.test(str)) return 'model_vertexai'
        if (/bedrock|\baws\b/.test(str)) return 'model_bedrock'
        if (/siliconcloud|siliconflow/.test(str)) return 'model_siliconcloud'
        if (/huggingface|hugging-face/.test(str)) return 'model_huggingface'
        if (/fireworks/.test(str)) return 'model_fireworks'
        if (/cerebras/.test(str)) return 'model_cerebras'
        if (/sambanova/.test(str)) return 'model_sambanova'
        if (/deepinfra/.test(str)) return 'model_deepinfra'
        if (/novita/.test(str)) return 'model_novita'
        if (/baseten/.test(str)) return 'model_baseten'
        if (/replicate/.test(str)) return 'model_replicate'
        if (/\bpoe\b/.test(str)) return 'model_poe'
        if (/\bppio\b/.test(str)) return 'model_ppio'
        if (/\bgroq\b/.test(str)) return 'model_groq'
        if (/together/.test(str)) return 'model_together'
        if (/copilot/.test(str)) return 'model_copilot'
        if (/arcee/.test(str)) return 'model_arcee'
        if (/liquid/.test(str)) return 'model_liquid'
        if (/microsoft|\bphi-?\d/.test(str)) return 'model_microsoft'
        if (/\bnova\b/.test(str)) return 'model_nova'
        if (/falcon|\btii\b/.test(str)) return 'model_tii'
        if (/upstage|\bsolar\b/.test(str)) return 'model_upstage'
        if (/granite|\bibm\b/.test(str)) return 'model_ibm'
        if (/jamba|ai21/.test(str)) return 'model_ai21'
        if (/modelscope/.test(str)) return 'model_modelscope'
        if (/baichuan/.test(str)) return 'model_baichuan'
        if (/internlm/.test(str)) return 'model_internlm'
        if (/sensenova|sensechat/.test(str)) return 'model_sensenova'
        if (/\bling\b|bailing|antgroup/.test(str)) return 'model_ling'
        if (/longcat/.test(str)) return 'model_longcat'
        if (/\bmimo\b|xiaomi/.test(str)) return 'model_mimo'
        if (/skywork/.test(str)) return 'model_skywork'
        if (/tiangong|skyreels/.test(str)) return 'model_tiangong'
        // Vendor families.
        if (/claude|anthropic|opus|sonnet|haiku/.test(str)) return 'model_claude'
        if (/gemini|gemma|imagen|palm/.test(str)) return 'model_gemini'
        if (/deepseek|\bdsv\d|\bds-/.test(str)) return 'model_deepseek'
        if (/gpt|openai|codex|chatgpt|\bo[134](?:-|\b)|davinci/.test(str)) return 'model_openai'
        if (/qwen|qwq|qvq|tongyi|dashscope|wan2|wanx|wanxiang|aliyun|alibaba|bailian/.test(str)) return 'model_qwen'
        if (/glm|chatglm|zhipu|cogview|codegeex|\bz-ai\b/.test(str)) return 'model_glm'
        if (/kimi|moonshot/.test(str)) return 'model_kimi'
        if (/minimax|abab/.test(str)) return 'model_minimax'
        if (/grok|\bxai\b|x-ai/.test(str)) return 'model_grok'
        if (/llama|meta-llama|\bmeta\b/.test(str)) return 'model_meta'
        if (/mistral|mixtral|codestral|pixtral|ministral|devstral|magistral/.test(str)) return 'model_mistral'
        if (/doubao|seed-|bytedance|volc/.test(str)) return 'model_doubao'
        if (/step-|stepfun/.test(str)) return 'model_stepfun'
        if (/nvidia|nemotron/.test(str)) return 'model_nvidia'
        if (/cohere|command-r|command-a/.test(str)) return 'model_cohere'
        // HY4 / hy-4 are Hunyuan 4 short aliases used by relays; without this
        // they fall through to the placeholder glyph.
        if (/hunyuan|\bhy-?\d|混元|tencent/.test(str)) return 'model_hunyuan'
        if (/\byi-|01-ai/.test(str)) return 'model_yi'
        if (/sonar|perplexity/.test(str)) return 'model_perplexity'
        if (/spark|xfyun|iflytek/.test(str)) return 'model_spark'
        if (/ernie|wenxin|qianfan/.test(str)) return 'model_wenxin'
        if (/google/.test(str)) return 'model_google'
        if (/openrouter/.test(str)) return 'model_openrouter'
        if (/ollama/.test(str)) return 'model_ollama'
        return null
      }
      return match(s) || match(p) || resolveProviderIconKey(p, '')
    }

/**
 * Provider marks are the exception, not the rule: the picker draws its plain
 * cube for every provider it does not positively recognise. Only the bundled
 * channel packs and the providers shipped inside DSH's own registry carry
 * brand artwork; arbitrary relays and user-added endpoints stay on the cube.
 * Model families resolve through resolveModelIconKey instead, so a model row
 * never borrows a provider mark and vice versa.
 */
var PROVIDER_ICON_KEYS = {
      /* channel packs shipped by the desktop app */
      codearts: 'codearts',
      buddy: 'buddy',
      workbuddy: 'workbuddy',
      qoder: 'qoder',
      'qoder-cn': 'qoder-cn',
      trae: 'trae',
      cline: 'cline',
      raccoon: 'raccoon',
      zen: 'opencode',
      opencode: 'opencode',
      kilo: 'kilo',
      lobsterai: 'lobsterai',
      loomy: 'loomy',
      /* providers bundled with DSH (pi-ai provider registry) */
      'amazon-bedrock': 'model_bedrock',
      'ant-ling': 'model_ling',
      anthropic: 'model_claude',
      azure: 'model_azure',
      baseten: 'model_baseten',
      cerebras: 'model_cerebras',
      'cloudflare-ai-gateway': 'model_cloudflare',
      'cloudflare-workers-ai': 'model_cloudflare',
      deepseek: 'model_deepseek',
      fireworks: 'model_fireworks',
      'github-copilot': 'model_copilot',
      google: 'model_google',
      'google-vertex': 'model_vertexai',
      groq: 'model_groq',
      huggingface: 'model_huggingface',
      'kimi-coding': 'model_kimi',
      meta: 'model_meta',
      minimax: 'model_minimax',
      'minimax-cn': 'model_minimax',
      mistral: 'model_mistral',
      moonshotai: 'model_kimi',
      'moonshotai-cn': 'model_kimi',
      nvidia: 'model_nvidia',
      openai: 'model_openai',
      'openai-codex': 'model_openai',
      'opencode-go': 'opencode',
      openrouter: 'model_openrouter',
      'qwen-token-plan': 'model_qwen',
      'qwen-token-plan-cn': 'model_qwen',
      'qwen-token-plan-individual': 'model_qwen',
      together: 'model_together',
      typesafe: 'model_typesafe',
      'vercel-ai-gateway': 'model_vercel',
      xai: 'model_grok',
      xiaomi: 'model_mimo',
      'xiaomi-token-plan-ams': 'model_mimo',
      'xiaomi-token-plan-cn': 'model_mimo',
      'xiaomi-token-plan-sgp': 'model_mimo',
      zai: 'model_glm',
      'zai-coding-cn': 'model_glm',
      /* local runtimes keep the cube glyph: they are infrastructure, not brands */
    }

function resolveProviderIconKey(id, name) {
      var raw = String(id || '').toLowerCase().trim()
      if (!raw) return null
      if (PROVIDER_ICON_KEYS[raw]) return PROVIDER_ICON_KEYS[raw]
      // Channel ids are namespaced per account ("workbuddy-ai", "cline-pass"),
      // so fold a trailing qualifier back onto the base id. Unknown providers
      // deliberately fall through to the cube instead of guessing a brand.
      var base = raw.replace(/[-_](?:ai|go|pass|global)$/, '')
      if (base !== raw && PROVIDER_ICON_KEYS[base]) return PROVIDER_ICON_KEYS[base]
      return null
    }

function ModelBrandIcon(props) {
      var size = props.size || 15
      var icons = typeof BRAND_ICONS !== 'undefined' ? BRAND_ICONS : null
      var key = resolveModelIconKey(props.name, props.provider)
      var src = icons && key ? icons[key] : null
      var cls = 'dshus-model-icon' + (props.className ? ' ' + props.className : '')
      if (src) {
        return React.createElement('span', { className: cls, 'data-brand': key, 'aria-hidden': true },
          React.createElement('img', { src: src, alt: '', width: size, height: size, draggable: false }))
      }
      var meta = modelElementMeta(props.name)
      return React.createElement('span', { className: cls + ' dshus-model-icon-fallback', style: { '--rs2-fam-tone': meta.tone }, 'aria-hidden': true },
        React.createElement('svg', { viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' },
          React.createElement('path', { d: 'M8 1.8L13.4 4.9V11.1L8 14.2L2.6 11.1V4.9L8 1.8Z' }),
          React.createElement('path', { d: 'M2.6 4.9L8 8L13.4 4.9M8 8V14.2' })))
    }

function ProviderBrandIcon(props) {
      var size = props.size || 16
      var icons = typeof BRAND_ICONS !== 'undefined' ? BRAND_ICONS : null
      var key = resolveProviderIconKey(props.id, props.name)
      var src = icons && key ? icons[key] : null
      var cls = 'rs2-prov-icon' + (props.className ? ' ' + props.className : '')
      if (src) {
        return React.createElement('span', { className: cls, 'data-brand': key, 'aria-hidden': true },
          React.createElement('img', { src: src, alt: '', width: size, height: size, draggable: false }))
      }
      return React.createElement('span', { className: cls + ' rs2-prov-icon-cube', 'aria-hidden': true },
        React.createElement('svg', { viewBox: '0 0 20 20', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round' },
          React.createElement('path', { d: 'M10 2.4L16.6 6.2V13.8L10 17.6L3.4 13.8V6.2L10 2.4Z' }),
          React.createElement('path', { d: 'M3.4 6.2L10 10L16.6 6.2M10 10V17.6' })))
    }

function entrySupportsVision(entry, meta) {
      if (!entry || typeof entry !== 'object') return false
      if (entry.vision === true || entry.supportsVision === true) return true
      if (entry.vision === false || entry.supportsVision === false) return false
      var caps = entry.capabilities
      if (caps && typeof caps === 'object') {
        if (caps.vision === true || caps.image === true || caps.images === true || caps.multimodal === true) return true
        if (caps.vision === false || caps.image === false) return false
      }
      var mods = entry.inputModalities || entry.modalities
      if (Array.isArray(mods)) {
        return mods.some(function (m) { return /image|vision/i.test(String(m || '')) })
      }
      if (entry.input && typeof entry.input === 'object' && typeof entry.input.image === 'boolean') return entry.input.image
      if (meta && Array.isArray(meta.inputModalities) && meta.inputModalities.length > 0) {
        return meta.inputModalities.some(function (m) { return /image|vision/i.test(String(m || '')) })
      }
      var raw = (String(entry.id || '') + ' ' + String(entry.name || '')).toLowerCase()
      return /\b(?:gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|gpt-6|o[34](?:-|\b)|gemini|claude-3|claude-4|claude-(?:sonnet|opus|haiku)|qwen[\w.-]*vl|qvq|glm-[\d.]+v|kimi-k2\.5|pixtral|llama-4|grok-2-vision|grok-[34]|doubao[\w.-]*vision|step-[\d.]+v)\b/.test(raw)
    }

function entryContextWindow(group, entry, metaMap) {
      if (!entry || typeof entry !== 'object') return null
      var meta = group && metaMap ? metaMap[group.id + ':' + entry.id] : null
      var candidates = [
        entry.context && entry.context.contextWindow,
        entry.contextWindow,
        entry.contextLength,
        entry.context_length,
        entry.maxContext,
        entry.maxContextTokens,
        entry.limits && entry.limits.context,
        entry.capabilities && entry.capabilities.contextWindow,
        meta && meta.contextWindow,
      ]
      for (var i = 0; i < candidates.length; i++) {
        var n = Number(candidates[i])
        if (Number.isFinite(n) && n > 0) return Math.trunc(n)
      }
      return null
    }

function formatContextWindow(tokens) {
      var n = Number(tokens)
      if (!Number.isFinite(n) || n <= 0) return ''
      if (n >= 1000000) {
        if (n % 1048576 === 0) return (n / 1048576) + 'M'
        if (n % 1000000 === 0) return (n / 1000000) + 'M'
        if (n >= 1024000 && n <= 1060000) return '1M'
        return String(Math.round((n / 1000000) * 10) / 10).replace(/\.0$/, '') + 'M'
      }
      if (n >= 1000) {
        if (n % 1024 === 0) return (n / 1024) + 'K'
        if (n % 1000 === 0) return (n / 1000) + 'K'
        return Math.round(n / 1000) + 'K'
      }
      return String(Math.trunc(n))
    }

function ModelFamilyGlyph(props) {
      return React.createElement(ModelBrandIcon, { name: props.name, provider: props.provider, size: props.size || 15, className: 'rs2-family-glyph' })
    }

/**
 * The provider flyout shows what a provider actually contains instead of an
 * "API / 账号 / 本地" tag: one mark per distinct model family, in declaration
 * order, so twenty DeepSeek aliases still collapse into a single icon.
 */
function providerModelMarks(group, limit) {
      var models = Array.isArray(group && group.models) ? group.models : []
      var seen = Object.create(null)
      var out = []
      for (var i = 0; i < models.length && out.length < limit; i++) {
        var entry = models[i] || {}
        var label = entry.name || entry.id || ''
        var key = resolveModelIconKey(label, group && group.id) || 'model_unknown'
        if (seen[key]) continue
        seen[key] = true
        out.push({ key: key, name: label })
      }
      return out
    }

function UsageInsightsRibbon(props) {
      var overview = props.overview || null
      var peakRange = findPeakHourRange(props.byHour)
      var cacheRate = props.cacheHitRate != null ? props.cacheHitRate : (overview ? overview.cacheHitRate : null)
      var items = []
      if (overview && overview.currentStreak > 0) {
        items.push(React.createElement('span', { key: 'streak', className: 'dshus-insight-item' },
          t('连续活跃'), React.createElement('strong', null, t('{days} 天', { days: overview.currentStreak }))))
      }
      if (peakRange) {
        items.push(React.createElement('span', { key: 'peak', className: 'dshus-insight-item' },
          t('高峰时段'), React.createElement('strong', null, peakRange)))
      }
      if (props.showCache !== false && Number.isFinite(cacheRate)) {
        items.push(React.createElement('span', { key: 'cache', className: 'dshus-insight-item' },
          t('缓存命中'), React.createElement('strong', null, (cacheRate * 100).toFixed(1) + '%')))
      }
      if (props.showModel !== false && overview && overview.recentModel && overview.recentModel.model) {
        items.push(React.createElement('span', { key: 'fav', className: 'dshus-insight-item' },
          t('主力模型'), React.createElement('strong', null, overview.recentModel.model)))
      }
      if (!items.length) return null
      var children = []
      for (var i = 0; i < items.length; i++) {
        if (i > 0) children.push(React.createElement('span', { key: 'sep-' + i, className: 'dshus-insight-sep', 'aria-hidden': 'true' }, '·'))
        children.push(items[i])
      }
      return React.createElement('div', { className: 'dshus-insights' + (props.plain ? ' dshus-insights-plain' : '') + (props.className ? ' ' + props.className : ''), role: 'note' }, children)
    }

function EmptyState(props) {
      return React.createElement('div', { className: 'dshus-empty' },
        React.createElement('svg', { className: 'dshus-empty-icon', width: 28, height: 28, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': true },
          React.createElement('path', { d: 'M4 20h16M7 16v-5M12 16V7M17 16v-8' })),
        React.createElement('b', null, props.text),
        props.hint ? React.createElement('span', null, props.hint) : null,
      )
    }

/** Placeholder blocks shown while the first stats response is still in flight. */
function UsageSkeleton(props) {
      var rows = props.rows || 5
      var widths = [' w40', '', ' w70', '', ' w40']
      var children = []
      for (var i = 0; i < rows; i++) {
        children.push(React.createElement('div', { key: 'sk' + i, className: 'dshus-skel' + widths[i % widths.length] }))
      }
      return React.createElement('div', { className: 'dshus-skeleton', 'aria-hidden': true }, children)
    }

function Bars(props) {
      var hourModels = props.hourModels // [{hour, models:[{key,provider,model,billed}]}]
      var byHour = props.byHour || []
      var colorOf = props.colorOf
      var daily = props.variant === 'daily'
      // Legend focus: the model name (normalised) the legend has pinned. Matching
      // segments stay vivid, every other model is dimmed — purely visual, the
      // underlying series is untouched.
      var focusKey = props.focusKey || ''
      // The hourly chart gets more vertical room than the 30-day trend, whose
      // thin columns read better in a shorter plot.
      var PLOT_H = daily ? 150 : 200
      var CALL_PAD = 6

      // ALL hooks run unconditionally, before any early return, so the hook
      // count stays identical whether the window has records or not.
      // Grow-in: bars stay at 0% height until the chart scrolls into view,
      // then transition up to their real height once (visibility-triggered,
      // see useGrowIn).
      var grow = useGrowIn(!!(hourModels && hourModels.length > 0))
      var grown = grow[0]
      var barsRef = grow[1]
      // One hover region per hour, including the empty space above the bar.
      var tipState = React.useState(null)
      var tip = tipState[0]
      var setTip = tipState[1]

      if (!hourModels || hourModels.length === 0) return React.createElement(EmptyState, {
        text: t('窗口内没有记录'),
        hint: daily ? t('发起一次对话后，这里会显示每日用量') : t('发起一次对话后，这里会显示每小时用量'),
      })

      var showTip = function (e, index) {
        var x = e.clientX + 14
        var y = e.clientY + 14
        if (x + 270 > window.innerWidth) x = Math.max(8, e.clientX - 270)
        var estimatedHeight = 70 + ((hourModels[index].models || []).length + 1) * 23
        if (y + estimatedHeight > window.innerHeight) y = Math.max(8, window.innerHeight - estimatedHeight - 8)
        setTip({ x: x, y: y, index: index })
      }
      var hideTip = function () { setTip(null) }
      var tipEl = null
      if (tip !== null && hourModels[tip.index]) {
        var tipItem = hourModels[tip.index]
        var tipHour = tipItem.hour
        var tipBucket = byHour[tipHour] || {}
        var tipCalls = Number(tipBucket.calls) || 0
        var tipTokens = Number(tipBucket.billed) || 0
        var tipModels = tipItem.models || []
        var tipDate = daily ? new Date(tipItem.date + 'T00:00:00Z') : new Date(Date.now() - LOCAL_TZ * 60000)
        var tipDayLabel = t('{year}年{month}月{day}日', { year: tipDate.getUTCFullYear(), month: tipDate.getUTCMonth() + 1, day: tipDate.getUTCDate() })
        tipEl = React.createElement('div', { className: 'dshus-tip dshus-chart-tip', style: { left: tip.x, top: tip.y } },
          React.createElement('div', { className: 'dshus-tip-name' }, t('{count} 次调用', { count: fmtExact(tipCalls) })),
          React.createElement('div', { className: 'dshus-tip-time' }, tipDayLabel + (daily ? t(' · 全天') : ' · ' + String(tipHour).padStart(2, '0') + ':00–' + String(tipHour).padStart(2, '0') + ':59')),
          React.createElement('div', { className: 'dshus-tip-row' },
            React.createElement('span', { className: 'dshus-tip-swatch', style: { background: 'color-mix(in srgb, currentColor 55%, transparent)' } }),
            React.createElement('span', { className: 'dshus-tip-label' }, t('Token 用量')),
            React.createElement('strong', null, fmt(tipTokens)),
          ),
          tipModels.filter(function (mm) { return !daily || mm.key !== '__all__' }).map(function (mm) {
            // The daily trend lists models only: repeating the provider on every
            // row made the breakdown harder to scan than the model names.
            var label = daily ? mm.model : (mm.provider ? mm.provider + ' · ' + mm.model : mm.model)
            var synthetic = mm.key === '__all__' || mm.key === '__rest__'
            return React.createElement('div', { className: 'dshus-tip-row', key: mm.key },
              synthetic ? null : React.createElement(ModelBrandIcon, { name: mm.model, provider: mm.provider, size: 13 }),
              React.createElement('span', { className: 'dshus-tip-swatch', style: { background: colorOf ? colorOf(mm.key, mm.model) : '#94a3b8' } }),
              React.createElement('span', { className: 'dshus-tip-label' }, label),
              React.createElement('strong', null, fmt(mm.billed || 0)),
            )
          }),
        )
      }

      var max = 0
      var peakIndex = -1
      for (var i = 0; i < hourModels.length; i++) {
        var tot = 0
        var ms = hourModels[i].models || []
        for (var j = 0; j < ms.length; j++) tot += ms[j].billed
        if (tot > max) { max = tot; peakIndex = i }
      }
      // ---- Y轴可变刻度 + 虚线网格（nice 数算法：1/2/5 * 10^n，目标4段）----
      function getYScale(m) {
        if (!(m > 0)) return { yMax: 1, ticks: [0, 1], step: 1 }
        var target = 4
        var rough = m / target
        var mag = Math.pow(10, Math.floor(Math.log10(rough)))
        if (!isFinite(mag) || mag === 0) mag = 1
        var residual = rough / mag
        var nice
        if (residual <= 1) nice = 1 * mag
        else if (residual <= 2) nice = 2 * mag
        else if (residual <= 5) nice = 5 * mag
        else nice = 10 * mag
        var step = nice
        if (step < 1) step = 1
        var yMax = Math.ceil(m / step) * step
        var ticks = []
        for (var v = 0; v <= yMax + 1e-9; v += step) {
          var vv = Math.round(v / step) * step
          if (Math.abs(vv) < 1e-9) vv = 0
          ticks.push(vv)
        }
        if (ticks.length < 2) ticks = [0, yMax]
        if (ticks.length > 6) {
          step *= 2
          yMax = Math.ceil(m / step) * step
          ticks = []
          for (var v2 = 0; v2 <= yMax + 1e-9; v2 += step) {
            var vv2 = Math.round(v2 / step) * step
            if (Math.abs(vv2) < 1e-9) vv2 = 0
            ticks.push(vv2)
          }
        }
        return { yMax: yMax, ticks: ticks, step: step }
      }
      var scale = getYScale(max)
      var yMax = scale.yMax
      var ticks = scale.ticks
      var maxCalls = 0
      for (var ci = 0; ci < hourModels.length; ci++) {
        var hourCallCount = byHour[hourModels[ci].hour] ? Number(byHour[hourModels[ci].hour].calls) || 0 : 0
        if (hourCallCount > maxCalls) maxCalls = hourCallCount
      }
      var callYMax = getYScale(maxCalls).yMax
      var callY = function (calls) { return CALL_PAD + (1 - calls / callYMax) * (PLOT_H - CALL_PAD * 2) }
      var callBaseline = callY(0)
      var callPoints = hourModels.map(function (item, i) {
        var calls = byHour[item.hour] ? Number(byHour[item.hour].calls) || 0 : 0
        return ((i + 0.5) * 10) + ',' + callY(calls)
      }).join(' ')
      var callAreaPoints = '0,' + callBaseline + ' ' + callPoints + ' ' + (hourModels.length * 10) + ',' + callBaseline
      var yAxis = React.createElement('div', { className: 'dshus-yaxis' },
        ticks.map(function (v) {
          var top = yMax > 0 ? (1 - v / yMax) * 100 : 100
          return React.createElement('div', { className: 'dshus-yaxis-tick', key: 'y' + v, style: { top: top + '%' } }, v === 0 ? '0' : fmt(v))
        })
      )
      var grid = React.createElement('div', { className: 'dshus-grid' },
        ticks.map(function (v) {
          if (v === 0) return null
          var top = yMax > 0 ? (1 - v / yMax) * 100 : 100
          return React.createElement('div', { className: 'dshus-grid-line', key: 'g' + v, style: { top: top + '%' } })
        })
      )
      // Keep each hourly bar and its label in the same flex column.
      var columns = hourModels.map(function (item, index) {
        var ms = item.models || []
        var tot = 0
        for (var j = 0; j < ms.length; j++) tot += ms[j].billed
        var empty = !(tot > 0)
        var h = yMax > 0 ? Math.round((tot / yMax) * 100) : 0
        var segs = ms.map(function (mm) {
          var sh = tot > 0 ? Math.round((mm.billed / tot) * 100) : 0
          var segCls = 'dshus-bar-seg'
          if (focusKey) segCls += sharedNormModelKey(mm.model || mm.key) === focusKey ? ' is-focus' : ' is-dim'
          return React.createElement('div', {
            className: segCls,
            key: mm.key,
            style: { height: sh + '%', '--c': colorOf ? colorOf(mm.key, mm.model) : undefined },
          })
        })
        var bar = React.createElement('div', {
          className: 'dshus-bar' + (!daily && index === peakIndex ? ' is-peak' : ''),
          // Zero-usage hours keep the grid slot but render no visible bar.
          style: empty
            ? { height: 0, minHeight: 0, background: 'transparent' }
            : { height: grown ? Math.max(4, h) + '%' : '0%' },
        }, segs)
        return React.createElement('div', { className: 'dshus-hour', key: item.hour },
          React.createElement('div', { className: 'dshus-hour-bar' }, bar),
          React.createElement('div', { className: 'dshus-bar-label' }, daily
            ? ((hourModels.length <= 7 || index % 5 === 0 || index === hourModels.length - 1) ? item.date.slice(5).replace('-', '/') : '')
            : (item.hour % 3 === 0 || item.hour === 23 ? item.hour : '')),
        )
      })
      // The busiest hour of the day carries its own value, so the eye can find
      // the peak without hovering every column.
      var peakLabel = !daily && peakIndex >= 0 && max > 0
        ? React.createElement('div', {
          className: 'dshus-peak-label',
          style: { left: ((peakIndex + 0.5) / hourModels.length * 100) + '%', top: Math.max(10, (1 - max / yMax) * 100) + '%' },
        }, t('峰值 {peak}', { peak: fmt(max) }))
        : null
      var callDots = hourModels.map(function (item, i) {
        var calls = byHour[item.hour] ? Number(byHour[item.hour].calls) || 0 : 0
        if (calls === 0) return null
        return React.createElement('div', {
          key: 'call-' + item.hour,
          className: 'dshus-call-dot',
          style: { left: ((i + 0.5) / hourModels.length * 100) + '%', top: callY(calls) + 'px', transform: 'translate(-50%, -50%) translateY(' + (grown ? 0 : callBaseline - callY(calls)) + 'px)' },
        })
      })
      var hitAreas = hourModels.map(function (item, i) {
        var bucket = byHour[item.hour] || {}
        return React.createElement('div', {
          key: 'hit-' + item.hour,
          className: 'dshus-hour-hit',
          role: 'gridcell',
          tabIndex: 0,
          'aria-label': t('{time}，{count} 次调用，{tokens} tokens', { time: daily ? item.date : t('{hour}时', { hour: item.hour }), count: bucket.calls || 0, tokens: fmt(bucket.billed || 0) }),
          onMouseMove: function (e) { showTip(e, i) },
          onFocus: function (e) {
            var rect = e.currentTarget.getBoundingClientRect()
            showTip({ clientX: rect.left, clientY: rect.bottom }, i)
          },
          onBlur: hideTip,
        })
      })
      return React.createElement('div', null,
        React.createElement('div', { className: 'dshus-bars-wrap', style: { '--dshus-plot-h': PLOT_H + 'px' } },
          yAxis,
          React.createElement('div', { className: 'dshus-chart-area' },
            grid,
            React.createElement('div', { className: 'dshus-bars' },
              React.createElement('div', { className: 'dshus-bars-content', ref: barsRef },
                columns,
                React.createElement('svg', { className: 'dshus-call-line', viewBox: '0 0 ' + hourModels.length * 10 + ' ' + PLOT_H, preserveAspectRatio: 'none', 'aria-hidden': true },
                  React.createElement('g', { className: 'dshus-call-path', style: { transformOrigin: '0 ' + callBaseline + 'px', transform: grown ? 'scaleY(1)' : 'scaleY(0)' } },
                    React.createElement('polygon', { className: 'dshus-call-area', points: callAreaPoints }),
                    React.createElement('polyline', { points: callPoints, fill: 'none', style: { stroke: 'var(--dshus-accent, #3b82f6)' }, strokeWidth: 2, vectorEffect: 'non-scaling-stroke' }),
                  ),
                ),
                callDots,
                peakLabel,
                tip !== null && React.createElement('div', { className: 'dshus-hover-line', style: { left: ((tip.index + 0.5) / hourModels.length * 100) + '%' } }),
                React.createElement('div', { className: 'dshus-hour-hit-area', role: 'grid', 'aria-label': daily ? t('每日Token用量与调用次数') : t('今日每小时用量与调用次数'), onMouseLeave: hideTip }, hitAreas),
              ),
            ),
          ),
          React.createElement('div', { className: 'dshus-call-axis', 'aria-label': t('调用次数') },
            React.createElement('span', { style: { top: '0%' } }, callYMax),
            React.createElement('span', { style: { top: '100%' } }, '0'),
          ),
        ),
        React.createElement('div', { className: 'dshus-call-axis-label' }, t('调用次数')),
        tipEl,
      )
    }

function DailyTrend(props) {
      var count = props.period === 'month' ? 30 : 7
      var today = Date.parse(new Date(Date.now() - props.tz * 60000).toISOString().slice(0, 10) + 'T00:00:00Z') / 86400000
      var dayModels = []
      var dayTotals = []
      for (var i = 0; i < count; i++) {
        var date = new Date((today - count + 1 + i) * 86400000).toISOString().slice(0, 10)
        var bucket = props.dayMap.get(date)
        var value = bucket ? bucket.billed || 0 : 0
        var models = props.dayModelMap.get(date) || []
        if (!models.length && value > 0) models = [{ key: '__all__', provider: '', model: t('全部'), billed: value }]
        // The daily breakdown is keyed by model alone, so the same model served by
        // two providers folds into one row instead of repeating under each provider.
        var merged = groupModelRows(models)
        dayModels.push({ hour: i, date: date, models: merged.length ? merged : models })
        dayTotals.push({ hour: i, date: date, billed: value, calls: bucket ? bucket.calls || 0 : 0 })
      }
      // Merged rows are keyed "by-model:<name>", which the provider-keyed colour
      // lookup does not know, so resolve those from the shared model palette.
      // The key never varies across days, so a model keeps one colour chart-wide.
      var trendColorOf = function (key, model) {
        if (key.indexOf('by-model:') !== 0) return props.colorOf(key, model)
        return sharedModelColor(key.slice('by-model:'.length))
      }
      // A fresh chart instance restarts the grow-in animation for every day
      // when switching between seven and thirty days.
      return React.createElement(Bars, { key: props.period, hourModels: dayModels, byHour: dayTotals, colorOf: trendColorOf, variant: 'daily', focusKey: props.focusKey })
    }

var DONUT_COLORS = sharedModelColors

function Donut(props) {
      var byModel = props.byModel || []
      var onSelect = props.onSelect
      var colorOf = props.colorOf

      // ALL hooks run unconditionally, before any early return, so the hook
      // count stays identical across empty/non-empty renders.
      // The hover tooltip follows the cursor and shows model, tokens and share.
      var tipState = React.useState(null)
      var tip = tipState[0]
      var setTip = tipState[1]
      var tipKeyState = React.useState('')
      var tipKey = tipKeyState[0]
      var setTipKey = tipKeyState[1]

      if (byModel.length === 0) return React.createElement(EmptyState, { text: t('没有按模型聚合的数据') })
      var total = 0
      for (var i = 0; i < byModel.length; i++) total += byModel[i].billed
      if (!(total > 0)) return React.createElement(EmptyState, { text: t('没有按模型聚合的数据') })

      // Keep the chart readable: top 8 models + "其他" for the rest.
      var show = byModel.slice(0, 8)
      var restBilled = 0
      for (var r = 8; r < byModel.length; r++) restBilled += byModel[r].billed
      if (restBilled > 0) show.push({ key: '__rest__', provider: '', model: t('其他'), billed: restBilled })

      var showTip = function (e, key) {
        setTipKey(key)
        var x = e.clientX + 14
        var y = e.clientY + 14
        if (x + 220 > window.innerWidth) x = e.clientX - 220
        setTip({ x: x, y: y })
        window.addEventListener('scroll', hideTip, { passive: true, once: true })
      }
      var hideTip = function () {
        setTip(null)
        setTipKey('')
      }
      var tipData = null
      for (var ti = 0; ti < show.length; ti++) {
        if (show[ti].key === tipKey) {
          tipData = show[ti]
          break
        }
      }
      var tipEl = null
      if (tip !== null && tipData) {
        var tipLabel = tipData.provider ? tipData.provider + ' · ' + tipData.model : tipData.model
        var tipPct = (tipData.billed / total) * 100
        tipEl = React.createElement('div', {
          className: 'dshus-tip',
          style: { left: tip.x, top: tip.y },
        },
          React.createElement('div', { className: 'dshus-tip-name' }, tipLabel),
          React.createElement('div', { className: 'dshus-tip-val' },
            fmt(tipData.billed) + ' tokens · ' + formatPct(tipPct)),
        )
      }

      var SIZE = 168
      var R = 62
      var STROKE = 26
      var C = 2 * Math.PI * R
      var cumAngle = -90 // start at 12 o'clock
      var arcs = show.map(function (m, idx) {
        var frac = m.billed / total
        var arcLen = Math.max(frac * C - 2, 0.5)
        var el = React.createElement('circle', {
          key: m.key,
          cx: SIZE / 2,
          cy: SIZE / 2,
          r: R,
          fill: 'none',
          stroke: colorOf ? colorOf(m.key) : DONUT_COLORS[idx % DONUT_COLORS.length],
          strokeWidth: STROKE,
          strokeDasharray: arcLen + ' ' + (C - arcLen),
          transform: 'rotate(' + cumAngle + ' ' + (SIZE / 2) + ' ' + (SIZE / 2) + ')',
          style: { cursor: m.key === '__rest__' ? 'default' : 'pointer' },
          onMouseMove: function (e) { showTip(e, m.key) },
          onMouseLeave: hideTip,
        })
        cumAngle += frac * 360
        return el
      })

      var legend = show.map(function (m, idx) {
        var pct = (m.billed / total) * 100
        var label = m.provider ? m.provider + ' · ' + m.model : m.model
        return React.createElement(m.key !== '__rest__' && onSelect ? 'button' : 'div', {
          className: 'dshus-donut-row',
          key: m.key,
          type: m.key !== '__rest__' && onSelect ? 'button' : undefined,
          'data-dshus-tip': fmtExact(m.billed) + ' tokens',
          style: m.key !== '__rest__' && onSelect ? { border: 0, padding: 0, width: '100%', background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' } : undefined,
          onMouseMove: function (e) { showTip(e, m.key) },
          onMouseLeave: hideTip,
          onClick: m.key !== '__rest__' && onSelect ? function () { onSelect(m.key) } : undefined,
        },
          React.createElement('span', { className: 'dshus-donut-dot', style: { background: colorOf ? colorOf(m.key) : DONUT_COLORS[idx % DONUT_COLORS.length] } }),
          m.key !== '__rest__' ? React.createElement(ModelBrandIcon, { name: m.model, provider: m.provider, size: 14 }) : null,
          React.createElement('span', { className: 'dshus-donut-name' }, label),
          React.createElement('span', { className: 'dshus-donut-pct' }, formatPct(pct)),
          React.createElement('span', { className: 'dshus-donut-val' }, fmt(m.billed)),
        )
      })

      return React.createElement('div', { className: 'dshus-donut' },
        React.createElement('div', { className: 'dshus-donut-wrap', style: { width: SIZE, height: SIZE } },
          React.createElement('svg', { width: SIZE, height: SIZE, viewBox: '0 0 ' + SIZE + ' ' + SIZE }, arcs),
          React.createElement('div', { className: 'dshus-donut-center' },
            React.createElement('div', { className: 'v' }, fmt(total)),
            React.createElement('div', { className: 'k' }, 'tokens'),
          ),
        ),
        React.createElement('div', { className: 'dshus-donut-legend' }, legend),
        tipEl,
      )
    }

function refreshIconButton(onClick, loading, label, alignEnd, disabled) {
      return React.createElement('button', {
        type: 'button',
        className: 'dshus-btn dshus-icon-btn' + (alignEnd ? ' dshus-heading-refresh' : ''),
        onClick: onClick,
        disabled: loading || !!disabled,
        'aria-busy': !!loading,
        'data-dshus-tip': label,
        'aria-label': label,
      }, loading
        ? React.createElement('span', { className: 'dshus-spin', 'aria-hidden': 'true' })
        : React.createElement('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
          React.createElement('path', { d: 'M20 7v5h-5M4 17v-5h5M5.5 9A7 7 0 0 1 18 7M18.5 15A7 7 0 0 1 6 17' }),
        ))
    }

function quotaFailed(body) { return !body || body.ok === false || body.status === 'error' }

function quotaNotice(body) {
      if (!body || !body.refreshError) return null
      var reasons = {
        authentication: '凭据无效或已过期，请在模型设置中重新登录。',
        forbidden: '账户没有配额查询权限。',
        'rate-limit': '查询受到限流，请稍后重试。',
        timeout: '查询超时，请检查网络后重试。',
        service: '供应商服务暂时不可用。',
        parse: '响应无法解析，请检查查询字段映射。',
        invalid: '响应无法解析，请检查查询字段映射。',
      }
      return React.createElement('div', { className: 'dshus-error', role: 'status' },
        body.stale ? t('保留上次成功数据') + ' · ' : '',
        t(reasons[body.refreshError.code] || '查询失败，请检查地址和网络。'),
        Number.isInteger(body.refreshError.httpStatus) ? ' (HTTP ' + body.refreshError.httpStatus + ')' : '')
    }

function useQuotaData(loader, props, mergeTarget) {
      var state = React.useState(null)
      var data = state[0]
      var setData = state[1]
      var pendingState = React.useState(new Set())
      var pending = pendingState[0], setPending = pendingState[1]
      var errorState = React.useState(new Map())
      var errors = errorState[0], setErrors = errorState[1]
      var requestRef = React.useRef(0)
      var pendingRef = React.useRef(new Map())
      var dataRef = React.useRef(null)
      var loaderRef = React.useRef(loader)
      var pausedRef = React.useRef(false)
      loaderRef.current = loader
      pausedRef.current = props.active === false || props.refreshing === true
      function invalidate() {
        requestRef.current++
        pendingRef.current.clear()
        setPending(new Set())
      }
      function load(fresh, provider) {
        var targeted = fresh === true && typeof provider === 'string' && typeof mergeTarget === 'function'
        var key = targeted ? provider : ''
        if (pausedRef.current || pendingRef.current.has(key) || pendingRef.current.has('') || !targeted && pendingRef.current.size) return
        var request = requestRef.current, token = {}
        pendingRef.current.set(key, token)
        setPending(new Set(pendingRef.current.keys()))
        setErrors(function (previous) { var next = new Map(previous); next.delete(key); next.delete(''); return next })
        function current() { return request === requestRef.current && pendingRef.current.get(key) === token }
        var operation
        try { operation = loaderRef.current(fresh, provider) } catch (err) { operation = Promise.reject(err) }
        return Promise.resolve(operation).then(function (body) {
          if (!current()) return
          if (quotaFailed(body)) throw new Error(body && body.error || '操作失败，请稍后重试。')
          if (targeted) body = mergeTarget(dataRef.current, body, provider)
          dataRef.current = body
          setData(body)
        }).catch(function (err) {
          if (current()) setErrors(function (previous) { var next = new Map(previous); next.set(key, String(err && err.message || err)); return next })
        }).finally(function () {
          if (!current()) return
          pendingRef.current.delete(key)
          setPending(new Set(pendingRef.current.keys()))
        })
      }
      React.useEffect(function () {
        if (props.active === false) return
        load(false)
        var timer = typeof setInterval === 'function' ? setInterval(function () { load(false) }, 30000) : null
        return function () {
          invalidate()
          if (timer !== null) clearInterval(timer)
        }
      }, [props.active, props.revision])
      React.useEffect(function () {
        if (props.refreshing === true) invalidate()
      }, [props.refreshing])
      React.useEffect(function () {
        if (props.snapshot === undefined) return
        invalidate()
        if (quotaFailed(props.snapshot)) {
          setErrors(new Map([['', String(props.snapshot && props.snapshot.error || '操作失败，请稍后重试。')]]))
          return
        }
        dataRef.current = props.snapshot
        setData(props.snapshot)
        setErrors(new Map())
      }, [props.snapshot])
      return { data: data, loading: pending.size > 0 || props.refreshing === true, error: errors.get('') || '', load: load,
        isLoading: function (provider) { return props.refreshing === true || pending.has('') || pending.has(provider) },
        errorFor: function (provider) { return errors.get(provider) || '' } }
    }

function mergeProviderQuota(previous, body, provider) {
      if (!previous || !Array.isArray(previous.quotas)) return body
      // A single-provider response includes cached rows for other providers.
      // Merge only its target so parallel refreshes cannot undo each other.
      var incoming = Array.isArray(body.quotas) ? body.quotas : []
      var present = new Set(incoming.map(function (quota) { return quota.provider }))
      var quotas = previous.quotas.filter(function (quota) { return present.has(quota.provider) })
      var update = incoming.find(function (quota) { return quota.provider === provider })
      var index = quotas.findIndex(function (quota) { return quota.provider === provider })
      // A target removed by a newer list must not return from a late response.
      if (index >= 0 && update) quotas[index] = update
      return Object.assign({}, previous, body, { quotas: quotas })
    }

function ProviderQuotasPanel(props) {
      var resource = useQuotaData(function (fresh, provider) { return props.api.providerQuotas({ fresh: fresh, provider: provider }) }, props, mergeProviderQuota)
      var data = resource.data, load = resource.load
      var quotas = data && data.ok === true && Array.isArray(data.quotas) ? data.quotas : []
      if (!quotas.length && !props.children) return resource.error ? React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(resource.error)) : null

      function isBalanceOnly(quota) {
        var metrics = Array.isArray(quota.metrics) ? quota.metrics : []
        return metrics.length ? metrics.every(function (metric) { return metric.kind === 'amount' }) : quota.kind === 'balance'
      }
      function isDeepSeek(quota) { return quota.provider === 'deepseek' || quota.provider === 'deepseek-official' }
      // DeepSeek leads, then enabled account channels, then the remaining providers in their original groups.
      var others = quotas.filter(function (quota) { return !isDeepSeek(quota) })
      others = others.filter(isBalanceOnly).concat(others.filter(function (quota) { return !isBalanceOnly(quota) }))
      function renderQuota(quota) {
        var metrics = Array.isArray(quota.metrics) ? quota.metrics : []
        var loading = resource.isLoading(quota.provider)
        var error = resource.errorFor(quota.provider)
        // 上次获取时间：同一张配额卡片内，所有指标共享同一个获取时刻。
        var fetchedLine = React.createElement(React.Fragment, null,
          error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
          quotaNotice(quota),
          React.createElement('div', { className: 'dshus-fetched' }, t('上次获取时间：{time}', { time: fmtFetched(quota.syncedAt) })))
        if (!metrics.length) {
          if (quota.status !== 'unqueried' && quota.status !== 'unavailable') return null
          var statusLabel = quota.status === 'unqueried' ? t('未查询') : t('未获取')
          return React.createElement('div', { key: quota.provider, className: 'dshus-module dshus-balance-module' },
            React.createElement('div', { className: 'dshus-balance-title' },
              React.createElement('h3', null, t(quota.name)),
              refreshIconButton(function () { load(true, quota.provider) }, loading, t('刷新 {name} 配额', { name: t(quota.name) }), false),
            ),
            React.createElement('div', { className: 'dshus-balance-side' },
              React.createElement('div', {
                className: 'dshus-balance-value dshus-balance-status',
                'aria-label': t('{name} 配额{status}', { name: t(quota.name), status: statusLabel }),
                'data-dshus-tip': quota.status === 'unqueried' ? t('已在模型设置中配置，尚未查询配额。') : t('尚未获取到有效配额，可刷新重试。'),
              }, statusLabel),
              fetchedLine,
            ),
          )
        }
        var cards = []
        var windowRows = []
        var minWindowPct = null
        metrics.forEach(function (metric, index) {
          var isWindow = metric.kind === 'window'
          var pct = isWindow ? Math.max(0, Math.min(100, Number(metric.remainingPercent))) : null
          var total = Number(metric.total)
          var remaining = Number(metric.remaining)
          var hasRatio = isWindow || (Number.isFinite(total) && total > 0 && Number.isFinite(remaining))
          if (!isWindow && hasRatio) pct = Math.max(0, Math.min(100, remaining / total * 100))
          if (isWindow && Number.isFinite(pct)) minWindowPct = minWindowPct === null ? pct : Math.min(minWindowPct, pct)
          var tone = pct === null || pct >= 30 ? 'healthy' : pct >= 10 ? 'warn' : 'low'
          var color = tone === 'healthy' ? '#22c55e' : tone === 'warn' ? '#f59e0b' : '#ef4444'
          var symbol = metric.currency === 'CNY' ? '¥' : metric.currency === 'USD' ? '$' : ''
          var value = isWindow ? Math.round(pct) + '%' : symbol + remaining.toFixed(2)
          var detail = isWindow && Number.isFinite(total) && total > 0 && Number.isFinite(remaining)
            ? fmtExact(remaining) + ' / ' + fmtExact(total)
            : !isWindow && Number.isFinite(total) && total > 0 ? t('上限 {amount}', { amount: symbol + total.toFixed(2) }) : ''
          if (isWindow) {
            var reset = metric.resetAt ? fmtReset(metric.resetAt) : ''
            windowRows.push(React.createElement('div', { key: metric.label + '-' + index, className: 'dshus-quota-row' },
              React.createElement('div', { className: 'dshus-quota-name' },
                React.createElement('span', { className: 'dshus-quota-label' }, quotaLabel(metric.label, quota.custom)),
                detail && React.createElement('span', { className: 'dshus-quota-detail' }, detail),
              ),
              React.createElement('div', {
                className: 'dshus-go-track',
                role: 'progressbar',
                'aria-label': quotaLabel(metric.label, quota.custom),
                'aria-valuemin': 0,
                'aria-valuemax': 100,
                'aria-valuenow': pct,
                'aria-valuetext': t('剩余 {value}', { value: value }) + (detail ? '，' + detail : '') + (reset ? '，' + reset : ''),
              }, React.createElement('div', { className: 'dshus-go-fill', 'data-tone': tone, style: { width: pct + '%', background: color } })),
              React.createElement('span', { className: 'dshus-quota-pct', style: { color: color }, 'data-dshus-tip': t('剩余 {value}', { value: formatPct(pct) }) }, value),
              React.createElement('span', { className: 'dshus-quota-reset', 'data-dshus-tip': metric.resetAt ? t('重置时间：{time}', { time: fmtFetched(metric.resetAt) }) : undefined }, reset),
            ))
            return
          }
          // 余额的多值分栏保留数值、上限和比例。
          cards.push(React.createElement('div', { key: metric.label + '-' + index, className: 'dshus-stat' },
            React.createElement('div', { className: 'v', style: { color: isWindow ? color : undefined } }, value),
            React.createElement('div', { className: 'k' }, quotaLabel(metric.label, quota.custom)),
            hasRatio && React.createElement('div', { className: 'dshus-go-track' },
              React.createElement('div', { className: 'dshus-go-fill', 'data-tone': tone, style: { width: pct + '%', background: color } }),
            ),
            (detail || metric.resetAt) && React.createElement('div', { className: 'dshus-go-foot' },
              React.createElement('span', null, detail),
              React.createElement('span', { className: 'dshus-go-reset' }, metric.resetAt ? fmtReset(metric.resetAt) : ''),
            ),
          ))
        })
        var balance = metrics.length === 1 && metrics[0].kind === 'amount' && metrics[0].total == null
          ? metrics[0] : null
        if (balance) {
          var refreshBtn = refreshIconButton(function () { load(true, quota.provider) }, loading, t('刷新 {name} 配额', { name: t(quota.name) }), false)
          var balanceSymbol = balance.currency === 'CNY' ? '¥' : balance.currency === 'USD' ? '$' : ''
          return React.createElement('div', { key: quota.provider, className: 'dshus-module dshus-balance-module' },
            React.createElement('div', { className: 'dshus-balance-title' },
              React.createElement('h3', null, t(quota.name)),
              refreshBtn,
            ),
            React.createElement('div', { className: 'dshus-balance-side' },
              React.createElement('div', { className: 'dshus-balance-value', 'aria-label': quotaLabel(balance.label, quota.custom) + ' ' + balanceSymbol + Number(balance.remaining).toFixed(2) },
                balanceSymbol + Number(balance.remaining).toFixed(2)),
              fetchedLine,
            ),
          )
        }
        var cardHealth = minWindowPct === null ? null : minWindowPct >= 30 ? 'healthy' : minWindowPct >= 10 ? 'warn' : 'low'
        var cardHealthText = cardHealth === 'healthy' ? t('充裕') : cardHealth === 'warn' ? t('余量偏紧') : cardHealth === 'low' ? t('额度偏低') : ''
        return React.createElement('div', { key: quota.provider, className: 'dshus-module' },
          React.createElement('div', { className: 'dshus-quota-heading' },
            React.createElement('h3', null, t(quota.name)),
            cardHealth && React.createElement('span', { className: 'dshus-health-pill', 'data-health': cardHealth }, cardHealthText),
            fetchedLine,
            refreshIconButton(function () { load(true, quota.provider) }, loading, t('刷新 {name} 配额', { name: t(quota.name) }), false),
          ),
          cards.length > 0 && React.createElement('div', { className: 'dshus-statbar dshus-quota-bar' }, cards),
          windowRows.length > 0 && React.createElement('div', { className: 'dshus-quota-rows' }, windowRows),
        )
      }
      var allWindowPcts = []
      var lowestPool = null
      quotas.forEach(function (quota) {
        ;(Array.isArray(quota.metrics) ? quota.metrics : []).forEach(function (metric) {
          if (metric && metric.kind === 'window' && Number.isFinite(Number(metric.remainingPercent))) {
            var p = Math.max(0, Math.min(100, Number(metric.remainingPercent)))
            allWindowPcts.push(p)
            if (!lowestPool || p < lowestPool.pct) lowestPool = { pct: p, name: t(quota.name), label: quotaLabel(metric.label, quota.custom) }
          }
        })
      })
      var quotaVialSummary = null
      if (allWindowPcts.length > 0 && lowestPool) {
        var avgPct = allWindowPcts.reduce(function (sum, v) { return sum + v }, 0) / allWindowPcts.length
        var overallHealth = lowestPool.pct >= 30 ? 'healthy' : lowestPool.pct >= 10 ? 'warn' : 'low'
        var overallLabel = overallHealth === 'healthy' ? t('充裕') : overallHealth === 'warn' ? t('余量偏紧') : t('额度偏低')
        quotaVialSummary = React.createElement('section', { className: 'dshus-quota-summary-card', 'aria-label': t('配额水位') },
          React.createElement(OpticalVial, {
            pct: lowestPool.pct,
            tone: overallHealth,
            compact: true,
            caption: t('最低余量'),
            ariaLabel: t('配额水位') + ' ' + Math.round(lowestPool.pct) + '%',
            tip: lowestPool.name + ' · ' + lowestPool.label + ' ' + formatPct(lowestPool.pct),
          }),
          React.createElement('div', { className: 'dshus-quota-summary-body' },
            React.createElement('div', { className: 'dshus-quota-summary-head' },
              React.createElement('div', { className: 'dshus-quota-summary-title' }, t('配额池水位')),
              React.createElement('span', { className: 'dshus-health-pill', 'data-health': overallHealth }, overallLabel),
            ),
            React.createElement('div', { className: 'dshus-quota-summary-meta' },
              t('已监测 {count} 个周期窗口 · 平均剩余 {avg} · 最低 {min}', {
                count: allWindowPcts.length,
                avg: Math.round(avgPct) + '%',
                min: lowestPool.name + ' ' + Math.round(lowestPool.pct) + '%',
              }),
            ),
          ),
        )
      }
      return React.createElement('div', { className: 'dshus-provider-panels', 'data-empty-label': t('已配置供应商的可读取配额会显示在这里') },
        resource.error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(resource.error)),
        quotas.filter(isDeepSeek).map(renderQuota), props.children, others.map(renderQuota), quotaVialSummary)
    }

function AccountQuotasPanel(props) {
      var resource = useQuotaData(function (fresh, target) {
        return props.api.accountQuotas(Object.assign({ fresh: fresh === true }, target))
      }, props)
      return React.createElement(React.Fragment, null,
        resource.error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(resource.error)),
        accountQuotasClient && resource.data && React.createElement(accountQuotasClient.QuotaPanel, {
          data: resource.data, loading: resource.loading, onRefresh: function (target) { return resource.load(true, target) },
          refreshButton: refreshIconButton, formatTime: fmtFetched, formatReset: fmtReset,
        }))
    }



function SelectField(props) {
  var openState = React.useState(false)
  var open = openState[0], setOpen = openState[1]
  var activeState = React.useState(0)
  var active = activeState[0], setActive = activeState[1]
  var placementState = React.useState({ above: false, height: 260 })
  var placement = placementState[0], setPlacement = placementState[1]
  var rootRef = React.useRef(null)
  var listRef = React.useRef(null)
  var searchRef = React.useRef({ text: '', at: 0 })
  var options = props.options || []
  var selected = options.find(function (item) { return item.value === props.value }) || options[0] || { value: '', name: '' }
  var activeIndex = Math.max(0, Math.min(active, options.length - 1))
  var listId = props.id + '-list'
  var field = props.variant === 'field'
  var rootClass = field
    ? 'dshus-dropdown' + (props.block ? ' dshus-dropdown-block' : props.inline ? ' dshus-dropdown-inline' : '')
    : 'dshus-provider-picker'
  var triggerClass = field ? 'dshus-field dshus-dropdown-trigger' : 'dshus-field dshus-query-select'
  var menuClass = field ? 'dshus-dropdown-menu' : 'dshus-provider-list'
  var optionClass = field ? 'dshus-dropdown-option' : 'dshus-provider-option'
  var nameClass = field ? 'dshus-dropdown-label' : 'dshus-provider-name'
  var chevronClass = field ? 'dshus-dropdown-chevron' : 'dshus-provider-chevron'

  function show(index) {
    if (props.disabled) return
    var root = rootRef.current
    if (root) {
      var rect = root.getBoundingClientRect()
      var top = 0, bottom = window.innerHeight
      for (var parent = root.parentElement; parent; parent = parent.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(window.getComputedStyle(parent).overflowY)) {
          var bounds = parent.getBoundingClientRect()
          top = Math.max(top, bounds.top)
          bottom = Math.min(bottom, bounds.bottom)
        }
      }
      var page = root.closest('.dshus-page')
      var toolbar = page && page.querySelector('.dshus-toolbar')
      if (toolbar) top = Math.max(top, toolbar.getBoundingClientRect().bottom)
      var below = bottom - rect.bottom - 8
      var above = rect.top - top - 8
      var flip = below < 200 && above > below
      setPlacement({ above: flip, height: Math.max(34, Math.min(260, flip ? above : below)) })
    }
    setActive(index == null ? Math.max(0, options.indexOf(selected)) : index)
    searchRef.current = { text: '', at: 0 }
    setOpen(true)
  }
  function choose(index) {
    if (props.disabled) return
    setOpen(false)
    props.onChange(options[index].value)
  }
  function onKeyDown(event) {
    if (props.disabled) return
    var key = event.key
    if (key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    } else if (key === 'Tab') setOpen(false)
    else if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (open) choose(activeIndex)
      else show()
    } else if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      event.preventDefault()
      var index = key === 'Home' ? 0 : key === 'End' ? options.length - 1 : Math.max(0, Math.min(options.length - 1, activeIndex + (key === 'ArrowDown' ? 1 : -1)))
      if (open) setActive(index)
      else show(key === 'Home' || key === 'End' ? index : null)
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      var now = Date.now()
      var search = open && now - searchRef.current.at < 700 ? searchRef.current.text + key.toLowerCase() : key.toLowerCase()
      if (search.split('').every(function (char) { return char === search[0] })) search = search[0]
      searchRef.current = { text: search, at: now }
      var start = search.length > 1 ? activeIndex : activeIndex + 1
      for (var offset = 0; offset < options.length; offset++) {
        var match = (start + offset) % options.length
        if (String(options[match].name).toLowerCase().startsWith(search)) {
          if (open) setActive(match)
          else { show(match); searchRef.current = { text: search, at: now } }
          break
        }
      }
    }
  }
  React.useEffect(function () {
    if (!open) return
    function outside(event) { if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false) }
    function scroll(event) { if (listRef.current && !listRef.current.contains(event.target)) setOpen(false) }
    function close() { setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    return function () {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', close)
    }
  }, [open])
  React.useEffect(function () {
    // Scroll only the menu. scrollIntoView() can also move the settings pane.
    var list = listRef.current
    var item = list && list.children[activeIndex]
    if (!open || !item) return
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
  }, [open, activeIndex])
  React.useEffect(function () { if (props.disabled) setOpen(false) }, [props.disabled])

  function dot(source) { return source ? React.createElement('span', { className: 'dshus-provider-dot', 'aria-hidden': 'true' }) : null }
  function check(item) {
    return item.value === props.value
      ? React.createElement('svg', { className: 'dshus-dropdown-check', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, React.createElement('path', { d: 'm3.5 8.5 3 3 6-7' }))
      : null
  }
  var labelProps = props.labelId
    ? { 'aria-labelledby': props.labelId + ' ' + props.id + '-value' }
    : { 'aria-label': props['aria-label'] }
  return React.createElement('div', { className: rootClass, ref: rootRef },
    React.createElement('button', { id: props.id, type: 'button', role: 'combobox', className: triggerClass, disabled: props.disabled, ...labelProps, 'aria-haspopup': 'listbox', 'aria-expanded': open, 'aria-controls': open ? listId : undefined, 'aria-activedescendant': open ? listId + '-' + activeIndex : undefined, onClick: function () { if (open) setOpen(false); else show() }, onKeyDown: onKeyDown },
      React.createElement('span', { id: props.id + '-value', className: nameClass }, selected.name),
      dot(selected.source),
      React.createElement('svg', { className: chevronClass, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': 'true' }, React.createElement('path', { d: 'm4 6 4 4 4-4' }))),
    open && React.createElement('div', { id: listId, role: 'listbox', 'aria-labelledby': props.labelId, 'aria-label': props.labelId ? undefined : props['aria-label'], className: menuClass + (placement.above ? ' above' : ''), style: { maxHeight: placement.height }, ref: listRef },
      options.map(function (item, index) {
        // A stationary cursor must not override keyboard navigation as rows scroll past it.
        return React.createElement('div', { key: item.value, id: listId + '-' + index, role: 'option', 'data-value': item.value, 'aria-selected': item.value === props.value, 'aria-label': item.name + (item.source ? '，' + item.source : ''), 'data-dshus-tip': item.source || undefined, className: optionClass + (index === activeIndex ? ' active' : ''), onMouseMove: function () { setActive(index) }, onMouseDown: function (event) { event.preventDefault() }, onClick: function (event) { event.stopPropagation(); choose(index) } },
          React.createElement('span', { className: nameClass }, item.name), dot(item.source), check(item))
      })),
  )
}

function ProviderPicker(props) {
  // Called as a function, not an element, so the picker's own hooks stay in one
  // component while the settings tests still resolve its field markup directly.
  return SelectField(props)
}

/**
 * The template schema, written as an instruction an assistant can act on.
 * Kept as a plain string so the whole thing can go to the clipboard verbatim:
 * pasting it into any chat assistant should produce a paste-ready template
 * without the user having to explain the schema themselves.
 */
function buildTemplatePrompt(context) {
  var name = (context && context.name) || t('该供应商')
  var key = (context && context.provider) || ''
  var existing = (context && context.template) || null
  return [
    t('请帮我为「{name}」写一份 DSH 用量统计插件的余额查询模板（JSON）。', { name: name }),
    '',
    t('【输出要求】'),
    t('只输出一个 JSON 对象，不要解释、不要 markdown 代码块围栏。'),
    '',
    t('【获取接口信息的方式】'),
    t('请先自己联网搜索「{name}」的余额 / 用量查询接口文档，不要一上来就找我要资料。', { name: name }),
    t('优先按下面的顺序查：官方 API 文档 → 余额或 billing / usage 接口说明 → 社区示例或 SDK 源码。'),
    t('如果能查到明确的接口地址与返回字段，直接据此写出模板。'),
    t('只有在确实查不到、或查到多个互相冲突的结果时，才向我提问；提问要具体，一次只问最关键的一点。'),
    t('如果你搜索到的是猜测而非确定的字段路径，请在回答里简要注明依据，方便我核对。'),
    '',
    t('【字段说明】'),
    t('url：查询地址，必须与下面 auth 所用凭据同源。'),
    t('method：GET 或 POST。'),
    t('auth："provider" 表示复用该供应商已保存的凭据；"none" 表示不需要认证。'),
    t('headers：可选，附加请求头对象。'),
    t('body：可选，POST 时发送的请求体对象。'),
    t('response.rows：可选。当余额在数组里时填写该数组的字段路径，例如 "data.list"。'),
    t('response.metrics：指标数组，每项包含：'),
    t('  label：界面显示的名称，例如 "账户可用余额"。'),
    t('  kind："amount" 表示金额，"window" 表示带重置时间的额度窗口。'),
    t('  remaining：金额型指标在响应中的字段路径，例如 "data.balance"。'),
    t('  usedPercent / remainingPercent：额度窗口型指标使用，取值为百分比字段路径。'),
    t('  currency：可选，金额单位，如 "CNY" 或 "USD"。'),
    '',
    t('【取值规则】'),
    t('字段路径用点号表示层级，例如 data.balance_infos.0.total_balance。'),
    t('数字字符串也要能直接使用，不要额外包装。'),
    '',
    t('【参考格式】'),
    '{',
    '  "url": "https://api.example.com/user/balance",',
    '  "method": "GET",',
    '  "auth": "provider",',
    '  "response": {',
    '    "metrics": [',
    '      { "label": ' + JSON.stringify(t('账户可用余额')) + ', "kind": "amount", "remaining": "data.balance", "currency": "CNY" }',
    '    ]',
    '  }',
    '}',
    '',
    t('【当前情况】'),
    t('供应商 ID：{provider}', { provider: key || t('（未指定）') }),
    existing
      ? t('现有模板（可在此基础上修正）：\n') + JSON.stringify(existing, null, 2)
      : t('该供应商目前没有模板，请从零编写。'),
  ].join('\n')
}

/** Native top-layer dialogs keep editors out of the control grid's layout. */
function ControlDialog(props) {
  var dialogRef = React.useRef(null)
  React.useEffect(function () {
    var dialog = dialogRef.current
    if (!dialog) return
    var active = document.activeElement
    if (!dialog.open) dialog.showModal()
    return function () {
      if (dialog.open) dialog.close()
      var target = active && active.isConnected ? active : document.getElementById(props.returnFocusId)
      if (target && typeof target.focus === 'function') target.focus({ preventScroll: true })
    }
  }, [])
  return React.createElement('dialog', { id: props.id, className: 'dshus-control-dialog' + (props.className ? ' ' + props.className : ''), ref: dialogRef, 'aria-labelledby': props.id + '-title',
    onCancel: function (event) { event.preventDefault(); props.onClose() },
    onClick: function (event) {
      if (event.target !== dialogRef.current) return
      var rect = event.target.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) props.onClose()
    } },
    React.createElement('div', { className: 'dshus-control-dialog-head' },
      React.createElement('h3', { id: props.id + '-title' }, props.title),
      React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: props.onClose }, t('关闭窗口'))),
    React.createElement('div', { className: 'dshus-control-dialog-body' }, props.children))
}

/** Plain-language tour of every visible section, opened from the header. */
function QuickStartDialog(props) {
  var entries = [
    [t('刷新数据'), t('右上角的圆形箭头按钮用来重新读取数据：停在「用量」页时它是刷新用量统计，停在「配额」页时它会变成刷新全部配额。')],
    [t('用量'), t('顶部三个数字分别是今日 Tokens、使用天数和累计 Tokens，点旁边的小箭头可以展开缓存命中率、使用峰值、最长任务和连续使用天数等细节。今天的用量按小时画成柱状图，鼠标移到柱子上能看到该小时每个模型的用量，右侧可以在「供应商·模型」和「按模型」两种口径之间切换。')],
    [t('热力图与趋势图'), t('热力图一天一格，颜色越深表示当天用量越大；可以切换「每日 / 每周」，并用左右箭头翻看更早的时段。趋势图展示最近 7 天或 30 天的每日总量，右侧同样可以按「供应商·模型」或「按模型」查看，用来观察用量的起伏。')],
  ]
  if (props.showModelDetails) entries.push([t('模型明细与分布'), t('环形图显示各模型的用量占比，下面的表格列出用量、占比和最后活跃时间。可以按模型名搜索或用供应商名筛选，点表格下方的按钮可以展开完整清单。')])
  if (props.showTokenSpeed) entries.push([t('token输出速度'), t('按输出速度给模型排名：TPS 是每秒输出的 Token 数，TTFT 是发出请求到出现第一个 Token 的等待时间。TPS 越大、TTFT 越小，用起来越流畅。')])
  if (props.showLogs) entries.push([t('日志'), t('按时间倒序列出每一次请求，包含时间、应用、供应商、模型、成本、输入和输出 Token、缓存命中、速度与首字耗时。顶部可以按供应商、模型筛选，并调整每页行数，适合核对某一次调用具体用了多少。')])
  if (props.showCosts) entries.push([t('成本'), t('点日期范围按钮可以选择当天、近 7/14/30 天或本月，也可以直接在日历上选择起止日期；再选供应商，页面就会按价格表把 Tokens 折算成金额。顶部是总成本、区间成本和区间 Tokens，下方按模型列出花费与占比；如果模型显示未定价，点「价格表」补上单价即可。')])
  if (props.showRules) entries.push([t('规则'), t('把同一个模型的不同原始名称（例如不同供应商给出的别名）归并成一个名称。新增时填一个归一名称，再把相关的原始模型都选进去；保存后用量、日志和成本都会按新名称统计。已有规则可以随时编辑或移除。')])
  entries.push([t('配额'), t('这里显示各供应商和账号的剩余额度、已用比例与重置时间，数据直接向供应商查询。想让它在后台定时更新，可以在「控制」页打开「自动获取剩余余额」并设置间隔；也可以随时点右上角的刷新按钮。')])
  if (props.showModelDetection) entries.push([t('检测'), t('先选供应商和模型，再决定采样次数（标准 3 次，或只做排序的 1 次低耗初筛）和 Token 预算上限，点「查看检测预算」确认大约会消耗多少 Token，再点「开始检测」。完成后会给出首选候选、候选排名和每次采样的结果；结果只是参考排名，不构成模型身份认证。')])
  entries.push([t('控制'), t('这里是总开关：可以关掉不需要的标签页和模块，开启「高级模型选择器」并挑选主题色，设置「自动获取剩余余额」的刷新间隔，还能为供应商自定义配额查询。改动会立即保存，无需额外确认。')])
  entries.push([t('问题反馈'), t('右上角的发送图标会打开 GitHub Issues 页面，可以提交问题、使用疑问或功能建议。附上截图和复现步骤，会更容易定位问题。')])
  var activeState = React.useState(0)
  var active = Math.min(activeState[0], entries.length - 1)
  var setActive = activeState[1]
  function onNavKeyDown(event) {
    var delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (delta === 0) return
    event.preventDefault()
    var next = (active + delta + entries.length) % entries.length
    setActive(next)
    var tabs = event.currentTarget.querySelectorAll('[role="tab"]')
    if (tabs[next] && typeof tabs[next].focus === 'function') tabs[next].focus()
  }
  return React.createElement(ControlDialog, { id: 'dshus-quickstart-dialog', className: 'dshus-quickstart-dialog', title: t('快速上手'), returnFocusId: 'dshus-quickstart-button', onClose: props.onClose },
    React.createElement('div', { className: 'dshus-quickstart' },
      React.createElement('nav', { className: 'dshus-quickstart-nav', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': t('快速上手'), onKeyDown: onNavKeyDown }, entries.map(function (entry, index) {
        return React.createElement('button', {
          key: entry[0], id: 'dshus-quickstart-tab-' + index, type: 'button', role: 'tab',
          'aria-selected': index === active, 'aria-controls': 'dshus-quickstart-panel',
          tabIndex: index === active ? 0 : -1, className: 'dshus-quickstart-tab',
          onClick: function () { setActive(index) },
        }, entry[0])
      })),
      React.createElement('div', { className: 'dshus-quickstart-panel', id: 'dshus-quickstart-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-quickstart-tab-' + active },
        React.createElement('h4', null, entries[active][0]),
        React.createElement('p', null, entries[active][1]))))
}

/** Settings use the host store so timers also work while this page is closed. */
function ControlsPanel(props) {
  var control = props.control
  // The controls body may lack its settings block (a degraded endpoint or a
  // proxy error page): the switches degrade, the page never crashes.
  var settings = Object.assign({ customQueries: [] }, (control && control.settings) || {})
  if (!Array.isArray(settings.customQueries)) settings.customQueries = []
  // Read the host setting before enabling the selector.
  var advancedModelSelect = settings.advancedModelSelect === true
  var seatColor = seatNormalizeColor(settings.modelSeatColor)
  var uiTheme = uiNormalizeTheme(settings.uiTheme)
  var uiAccent = uiNormalizeAccent(settings.uiAccent)
  var providersState = React.useState([])
  var providers = providersState[0], setProviders = providersState[1]
  var providerState = React.useState('')
  var provider = providerState[0], setProvider = providerState[1]
  var templateState = React.useState('')
  var templateText = templateState[0], setTemplateText = templateState[1]
  var confirmState = React.useState(false)
  var confirmAuto = confirmState[0], setConfirmAuto = confirmState[1]
  var savingState = React.useState(false)
  var saving = savingState[0], setSaving = savingState[1]
  var testingState = React.useState(false)
  var testing = testingState[0], setTesting = testingState[1]
  var previewState = React.useState(null)
  var preview = previewState[0], setPreview = previewState[1]
  var errorState = React.useState('')
  var error = errorState[0], setError = errorState[1]
  var statusState = React.useState('')
  var status = statusState[0], setStatus = statusState[1]
  var providerLoadingState = React.useState(true)
  var providerLoading = providerLoadingState[0], setProviderLoading = providerLoadingState[1]
  var copiedState = React.useState('')
  var copied = copiedState[0], setCopied = copiedState[1]
  var editorOpenState = React.useState(false)
  var editorOpen = editorOpenState[0], setEditorOpen = editorOpenState[1]
  var savedOpenState = React.useState(false)
  var savedOpen = savedOpenState[0], setSavedOpen = savedOpenState[1]
  var testRef = React.useRef(0)
  var drafts = React.useRef(Object.create(null))

  function loadProviders() {
    setProviderLoading(true)
    props.api.quotaProviders().then(function (body) {
      setProviders(body.providers || [])
      setProviderLoading(false)
    }).catch(function (err) { setError(String(err.message || err)); setProviderLoading(false) })
  }
  React.useEffect(function () { loadProviders(); return function () { testRef.current++ } }, [])

  function save(patch, message) {
    setSaving(true)
    setError('')
    setStatus('')
    return props.onSave(patch).then(function () {
      if (patch.action === 'remove-query') {
        delete drafts.current[patch.provider]
        if (provider === patch.provider) {
          var entry = providers.find(function (item) { return item.provider === provider })
          editTemplate(entry && entry.template ? JSON.stringify(entry.template, null, 2) : '')
        }
      }
      setSaving(false)
      setStatus(message || '设置已保存')
      if (patch.autoQuota !== undefined) setConfirmAuto(false)
    }).catch(function (err) { setSaving(false); setError(String(err.message || err)) })
  }
  function editTemplate(text, draftProvider) {
    testRef.current++
    var id = draftProvider === undefined ? provider : draftProvider
    if (id) drafts.current[id] = text
    setTemplateText(text)
    setPreview(null)
    setTesting(false)
    setStatus('')
    setError('')
  }
  function selectProvider(id) {
    if (provider) drafts.current[provider] = templateText
    setProvider(id)
    setSavedOpen(false)
    setEditorOpen(!!id)
    var saved = settings.customQueries.find(function (query) { return query.provider === id })
    var item = providers.find(function (entry) { return entry.provider === id })
    var text = item && item.queryType === 'adapter' ? '' : saved || item ? JSON.stringify(saved ? saved.template : item.template, null, 2) : ''
    editTemplate(Object.prototype.hasOwnProperty.call(drafts.current, id) ? drafts.current[id] : text, id)
  }
  /**
   * Copy the ready-made prompt. The clipboard API needs a secure context and
   * permission, so a rejection falls back to a hidden textarea + execCommand
   * and, if that also fails, tells the user to select the text by hand rather
   * than silently doing nothing.
   */
  function copyPrompt() {
    var text = buildTemplatePrompt({ provider: provider, name: promptProviderName, template: promptTemplate })
    function done() { setCopied('已复制，粘贴到任意 AI 对话即可'); setTimeout(function () { setCopied('') }, 4000) }
    function failed() { setCopied('复制失败，请手动选中下方提示词'); setTimeout(function () { setCopied('') }, 4000) }
    function fallback() {
      try {
        var area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.top = '-1000px'
        document.body.appendChild(area)
        area.select()
        var ok = document.execCommand('copy')
        document.body.removeChild(area)
        if (ok) done(); else failed()
      } catch (e) { failed() }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback)
    } else fallback()
  }
  function refreshAdapter() {
    var item = providers.find(function (entry) { return entry.provider === provider })
    if (!item || item.queryType !== 'adapter') return
    var current = ++testRef.current
    setTesting(true)
    setError('')
    setStatus('')
    props.api.quotaSource(item.source, { fresh: true }).then(function (body) {
      if (current !== testRef.current) return
      setTesting(false)
      setStatus(body.status === 'signed-in' ? '查询已更新，可在配额页查看。' : body.status === 'signed-out' ? '请先在 WorkBuddy 中登录。' : '尚未获取到配额，请检查扩展是否启用后重试。')
    }).catch(function (err) {
      if (current !== testRef.current) return
      setTesting(false)
      setError(String(err.message || err))
    })
  }
  function testTemplate() {
    var template
    try { template = JSON.parse(templateText) } catch (e) { setError('模板不是有效 JSON，请检查引号、逗号和括号。'); return }
    var current = ++testRef.current
    setTesting(true)
    setPreview(null)
    setError('')
    setStatus('')
    props.api.testQuota(provider, template).then(function (body) {
      if (current !== testRef.current) return
      setTesting(false)
      setPreview({ result: body, text: templateText, provider: provider })
    }).catch(function (err) {
      if (current !== testRef.current) return
      setTesting(false)
      setError(String(err.message || err))
    })
  }
  function switchButton(label, checked, callback) {
    return React.createElement('button', { type: 'button', role: 'switch', 'aria-label': label, 'aria-checked': checked, className: 'dshus-switch' + (checked ? ' on' : ''), disabled: saving || !props.ready, onClick: callback })
  }
  var validPreview = preview && preview.text === templateText && preview.provider === provider
  var selected = providers.find(function (entry) { return entry.provider === provider })
  // The prompt describes the provider the user is looking at, so it borrows
  // the live template when one is loaded and stays generic otherwise.
  var promptProviderName = selected ? selected.name : provider
  var promptTemplate = null
  if (templateText.trim()) {
    try { promptTemplate = JSON.parse(templateText) } catch (e) { promptTemplate = null }
  }
  // The query module is its own card so the model-access control view can
  // place it in the four-card grid; on its own page it still reads as a
  // normal section of the controls column. The card heading names the group,
  // so the field below it carries no second "查询来源" label.
  var querySection = React.createElement('section', { className: 'dshus-control-section dshus-control-query-section', 'aria-labelledby': 'dshus-control-query-heading' },
    React.createElement('div', { className: 'dshus-control-query-head' },
      React.createElement('h3', { className: 'dshus-control-heading', id: 'dshus-control-query-heading' }, t('查询来源')),
      refreshIconButton(loadProviders, providerLoading, t('刷新供应商列表'), true)),
    React.createElement('div', { className: 'dshus-control-query' },
      React.createElement(ProviderPicker, { id: 'dshus-query-provider', labelId: 'dshus-control-query-heading', value: provider, disabled: saving || providerLoading || !props.ready, onChange: selectProvider, options: [{ value: '', name: providerLoading ? t('正在加载供应商…') : t('选择已有供应商') }].concat(providers.map(function (item) {
        var custom = settings.customQueries.some(function (query) { return query.provider === item.provider })
        var source = custom ? t('已保存自定义查询') : item.hasBuiltinQuery === true ? item.queryType === 'adapter' ? t('内置扩展查询') : t('内置供应商查询') : ''
        return { value: item.provider, name: t(item.name), source: source }
      })) }),
      !providerLoading && !providers.length && React.createElement('p', { className: 'dshus-setting-help' }, t('尚无可用查询来源，请先添加模型供应商。')),
      // With no provider chosen there is still a failure worth showing here,
      // e.g. loading the provider list itself.
      !provider && error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
      React.createElement('div', { className: 'dshus-control-actions' },
        React.createElement('button', { id: 'dshus-query-edit', type: 'button', className: 'dshus-btn', disabled: !provider || saving || providerLoading || !props.ready, 'aria-haspopup': 'dialog', 'aria-expanded': editorOpen, 'aria-controls': editorOpen ? 'dshus-query-dialog' : undefined, onClick: function () { setEditorOpen(true) } }, t('编辑查询'))),
      provider && editorOpen && React.createElement(ControlDialog, { id: 'dshus-query-dialog', title: t(promptProviderName), returnFocusId: 'dshus-query-edit', onClose: function () { setEditorOpen(false) } },
      selected && selected.queryType === 'adapter' && React.createElement('div', { className: 'dshus-control-actions' },
        React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving || testing, onClick: refreshAdapter }, testing ? t('正在查询…') : t('查询配额')),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error))),
      provider && (!selected || selected.queryType !== 'adapter') && React.createElement(React.Fragment, null,
        React.createElement('div', { className: 'dshus-control-actions' },
          React.createElement('label', { className: 'dshus-setting-label', htmlFor: 'dshus-query-template' }, t('查询模板（JSON）')),
          selected && React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving, onClick: function () { editTemplate(JSON.stringify(selected.template, null, 2)) } }, t('重置模板'))),
        React.createElement('textarea', { id: 'dshus-query-template', className: 'dshus-field dshus-query-editor', value: templateText, spellCheck: false, disabled: saving, onChange: function (event) { editTemplate(event.target.value) } }),
        React.createElement('div', { className: 'dshus-control-actions' },
          React.createElement('span', { className: 'dshus-setting-help', role: 'status' }, t('草稿已保留，测试并确认后生效。')),
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving, onClick: function () {
            var saved = settings.customQueries.find(function (query) { return query.provider === provider })
            editTemplate(JSON.stringify(saved ? saved.template : selected && selected.template, null, 2) || '')
          } }, t('恢复已保存模板'))),
        // Include the provider and current template in a copyable AI prompt.
        // Selectable text supports hosts without clipboard access.
        React.createElement('div', { className: 'dshus-prompt' },
          React.createElement('div', { className: 'dshus-prompt-head' },
            React.createElement('span', { className: 'dshus-prompt-title' }, t('用 AI 生成模板')),
            React.createElement('button', { type: 'button', className: 'dshus-btn dshus-prompt-copy', onClick: copyPrompt }, t('复制提示词'))),
          React.createElement('pre', { className: 'dshus-prompt-body', tabIndex: 0, 'aria-label': t('可复制的模板生成提示词') }, buildTemplatePrompt({ provider: provider, name: promptProviderName, template: promptTemplate })),
          copied && React.createElement('p', { className: 'dshus-prompt-note', role: 'status' }, t(copied))),
        React.createElement('div', { className: 'dshus-control-actions' },
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving || testing || !templateText.trim(), onClick: testTemplate }, testing ? t('正在测试…') : t('测试查询')),
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving || testing || !validPreview, onClick: function () { save({ action: 'save-query', provider: provider, template: JSON.parse(templateText), testId: preview.result.testId }, '已保存，可在配额页查看此供应商。') } }, saving ? t('正在保存…') : t('确认并显示'))),
        // The cost warning stays last, directly under the buttons that can
        // spend balance, so it is read right before the user acts.
        React.createElement('p', { className: 'dshus-cost-note' }, t('测试会发起一次请求，可能消耗少量余额。')),
        // A failed query belongs with the controls that produced it, so the
        // message sits inside this module rather than at the top of the page.
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        validPreview && React.createElement('div', { className: 'dshus-query-preview', role: 'status' },
          React.createElement('strong', null, t('测试成功 · {name}', { name: t(preview.result.quota.name) })),
          preview.result.quota.metrics.map(function (metric, index) { return React.createElement('div', { key: index }, metric.label + '：' + (metric.kind === 'window' ? Math.round(metric.remainingPercent * 100) / 100 + '%' : (metric.currency === 'CNY' ? '¥' : metric.currency === 'USD' ? '$' : '') + fmtExact(metric.remaining))) })),
      )),
      (settings.customQueries || []).length > 0 && React.createElement('button', { id: 'dshus-saved-queries-toggle', type: 'button', className: 'dshus-saved-queries-toggle', 'aria-haspopup': 'dialog', 'aria-expanded': savedOpen, 'aria-controls': savedOpen ? 'dshus-saved-queries-dialog' : undefined, onClick: function () { setEditorOpen(false); setSavedOpen(true) } },
        React.createElement('span', null, t('已启用的自定义查询')),
        React.createElement('span', { className: 'dshus-setting-help' }, String(settings.customQueries.length)),
        React.createElement('svg', { className: 'dshus-provider-chevron', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': 'true' }, React.createElement('path', { d: 'm4 6 4 4 4-4' }))),
      savedOpen && (settings.customQueries || []).length > 0 && React.createElement(ControlDialog, { id: 'dshus-saved-queries-dialog', title: t('已启用的自定义查询'), returnFocusId: 'dshus-saved-queries-toggle', onClose: function () { setSavedOpen(false) } },
        (settings.customQueries || []).map(function (query) {
          var item = providers.find(function (entry) { return entry.provider === query.provider })
          return React.createElement('div', { key: query.provider, className: 'dshus-saved-query' },
            React.createElement('span', null, item ? item.name : query.provider),
            React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving, onClick: function () { selectProvider(query.provider) } }, t('编辑')),
            React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving, onClick: function () { save({ action: 'remove-query', provider: query.provider }, '已移除自定义查询，恢复内置配额查询。') } }, t('移除')))
        })),
    ))
  // Keep the feature cards mounted with their state and event handlers.
  // Their accessible names identify the groups without visible headings.
  var modelCard = React.createElement('section', { className: 'dshus-control-section', 'aria-label': t('模型功能') },
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('高级模型选择器')),
          React.createElement('div', { className: 'dshus-setting-tail' },
            // The palette only matters while the advanced selector is enabled,
            // mirroring how the automatic-balance interval follows its switch.
            advancedModelSelect && React.createElement('div', { className: 'dshus-seat-colors', role: 'group', 'aria-label': t('主题色') },
              SEAT_COLOR_CHOICES.map(function (choice) {
                return React.createElement('button', {
                  key: choice.name,
                  type: 'button',
                  className: 'dshus-seat-color',
                  style: { '--dshus-seat-swatch': choice.swatch },
                  'aria-label': t(SEAT_COLOR_LABELS[choice.name]),
                  'aria-pressed': seatColor === choice.name,
                  'data-dshus-tip': t(SEAT_COLOR_LABELS[choice.name]),
                  disabled: !props.ready || saving,
                  onClick: function () { save({ modelSeatColor: choice.name }, '已更新主题色') },
                })
              })),
            switchButton(t('高级模型选择器'), advancedModelSelect, function () {
              save({ advancedModelSelect: !advancedModelSelect }, advancedModelSelect ? '已关闭，已恢复官方模型选择器' : '已开启高级模型选择器')
            }))),
        // Show the refresh interval beside the automatic-balance switch.
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('自动获取剩余余额')),
          React.createElement('div', { className: 'dshus-setting-tail' },
            settings.autoQuota && React.createElement(SelectField, {
              id: 'dshus-auto-interval', variant: 'field', inline: true,
              'aria-label': t('自动获取间隔'),
              value: settings.intervalMinutes,
              disabled: saving || !props.ready,
              options: [[10, t('10 分钟')], [60, t('1 小时')], [300, t('5 小时')], [1440, t('每天')]].map(function (option) { return { value: option[0], name: option[1] } }),
              onChange: function (value) { save({ intervalMinutes: Number(value) }) },
            }),
            switchButton(t('自动获取剩余余额'), settings.autoQuota, function () { if (settings.autoQuota) save({ autoQuota: false }); else setConfirmAuto(true) }))),
        // The cost warning stays directly under the switch that spends money.
        confirmAuto && React.createElement('div', { className: 'dshus-confirm', role: 'alert', 'aria-label': t('自动查询费用提醒') },
          React.createElement('p', null, t('自动查询可能会消耗少量余额，具体取决于供应商的计费规则。确认开启后，将立即获取一次，之后按所选间隔更新。')),
          React.createElement('div', { className: 'dshus-control-actions' },
            React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving, onClick: function () { save({ autoQuota: true, acknowledgeCost: true }) } }, t('确认开启')),
            React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving, onClick: function () { setConfirmAuto(false) } }, t('取消')))),
  )
  var displayCard = React.createElement('section', { className: 'dshus-control-section', 'aria-label': t('用量展示') },
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('外观皮肤')),
          React.createElement('div', { className: 'dshus-theme-pills', role: 'group', 'aria-label': t('外观皮肤') },
            UI_THEME_CHOICES.map(function (themeId) {
              return React.createElement('button', {
                key: themeId,
                type: 'button',
                className: 'dshus-theme-pill',
                'aria-pressed': uiTheme === themeId,
                disabled: !props.ready || saving,
                onClick: function () { uiApplyAppearance(themeId, undefined); save({ uiTheme: themeId }, '已更新外观皮肤') },
              }, t(UI_THEME_LABELS[themeId]))
            }))),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('强调色')),
          React.createElement('div', { className: 'dshus-accent-swatches', role: 'group', 'aria-label': t('强调色') },
            UI_ACCENT_CHOICES.map(function (choice) {
              return React.createElement('button', {
                key: choice.name,
                type: 'button',
                className: 'dshus-accent-swatch',
                style: { '--dshus-swatch-bg': choice.swatch },
                'aria-label': t(UI_ACCENT_LABELS[choice.name]),
                'aria-pressed': uiAccent === choice.name,
                'data-dshus-tip': t(UI_ACCENT_LABELS[choice.name]),
                disabled: !props.ready || saving,
                onClick: function () { uiApplyAppearance(undefined, choice.name); save({ uiAccent: choice.name }, '已更新强调色') },
              })
            }))),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('模型明细与分布')),
          switchButton(t('模型明细与分布'), settings.showModelDetails, function () { save({ showModelDetails: !settings.showModelDetails }) })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('token输出速度')),
          switchButton(t('token输出速度'), settings.showTokenSpeed !== false, function () { save({ showTokenSpeed: settings.showTokenSpeed === false }) })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('日志')),
          switchButton(t('日志'), settings.showLogs !== false, function () { save({ showLogs: settings.showLogs === false }) })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('成本')),
          switchButton(t('成本'), settings.showCosts !== false, function () { save({ showCosts: settings.showCosts === false }) })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('规则')),
          switchButton(t('规则'), settings.showRules !== false, function () { save({ showRules: settings.showRules === false }) })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('模型检测')),
          switchButton(t('模型检测'), settings.showModelDetection === true, function () { save({ showModelDetection: settings.showModelDetection !== true }) })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('新会话主页概览')),
          switchButton(t('新会话主页概览'), settings.showHomeCard !== false, function () {
            var next = settings.showHomeCard === false
            homeHeroSyncEnabled(next)
            save({ showHomeCard: next })
          })),
        React.createElement('div', { className: 'dshus-setting-row' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('新会话游动鲸鱼')),
          switchButton(t('新会话游动鲸鱼'), settings.showHeroWhale !== false, function () {
            var next = settings.showHeroWhale === false
            heroWhaleSyncEnabled(next)
            save({ showHeroWhale: next })
          })),
  )
  // The model-access view supplies its gateway cell as a slot. Rendering
  // every card here avoids an effect-based handoff that requires this panel
  // to mount before its parent can display it.
  var hostCards = [modelCard, displayCard, querySection]
  var cardCells = hostCards.map(function (card, index) {
    return React.createElement('div', { key: 'grid-cell-' + index, className: 'dshus-ma-control-cell', 'data-part': 'host-cell' }, card)
  })
  if (props.gatewayCard) cardCells.splice(2, 0, props.gatewayCard)
  return React.createElement('div', { className: 'dshus-controls' },
    // Settings-load failures apply to all sections; query failures stay
    // beside the provider or template that produced them.
    props.error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(props.error),
      React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: props.onReload }, t('重试'))),
    React.createElement('div', { className: 'dshus-ma-control-grid', 'data-part': 'control-grid' }, cardCells),
    (!props.ready && !props.error || status) && React.createElement('div', { className: 'dshus-control-status', role: 'status' }, !props.ready && !props.error ? t('正在读取设置…') : t(status)),
  )
}

/* ------------------------------------------------------------------ */
/* Settings section page                                               */
/* ------------------------------------------------------------------ */

var NO_SESSION = Object.freeze({})

function DetectionPanel(props) {
      var currentStore = props.uiSession && props.uiSession.current || props.uiWorkspace && props.uiWorkspace.selection
      var current = React.useSyncExternalStore(function (listener) { return currentStore ? currentStore.subscribe(listener) : function () {} }, function () { return currentStore ? currentStore.getSnapshot() : NO_SESSION })
      var sessionId = current.key || current.sessionId || ''
      var directoryRef = React.useRef({ id: null, value: null })
      if (directoryRef.current.id !== sessionId) {
        var directory = null
        try { if (sessionId && props.modelDirectories) directory = props.modelDirectories.directoryFor(sessionId) } catch (err) {}
        directoryRef.current = { id: sessionId, value: directory }
      }
      var activeDirectory = directoryRef.current.value, directoryStore = activeDirectory && activeDirectory.store
      var modelState = React.useSyncExternalStore(function (listener) { return directoryStore ? directoryStore.subscribe(listener) : function () {} }, function () { return directoryStore ? directoryStore.getSnapshot() : NO_SESSION })
      React.useEffect(function () { if (activeDirectory) Promise.resolve(activeDirectory.load()).catch(function () {}) }, [activeDirectory])
      var suggested = modelState.current || null
      var selectedState = React.useState(suggested || { provider: '', model: '' }), selection = selectedState[0], setSelection = selectedState[1]
      var manualSelection = React.useRef(false)
      var provider = selection && selection.provider || '', model = selection && selection.model || '', effort = selection && selection.reasoningEffort || ''
      var providersState = React.useState([]), providers = providersState[0], setProviders = providersState[1]
      var modelsState = React.useState([]), models = modelsState[0], setModels = modelsState[1]
      var providersLoadingState = React.useState(true), providersLoading = providersLoadingState[0], setProvidersLoading = providersLoadingState[1]
      var modelsLoadingState = React.useState(false), modelsLoading = modelsLoadingState[0], setModelsLoading = modelsLoadingState[1]
      var modelsProviderState = React.useState(''), modelsProvider = modelsProviderState[0], setModelsProvider = modelsProviderState[1]
      var resultKey = [sessionId, provider, model, effort].join('|')
      var jobState = React.useState(null), job = jobState[0], setJob = jobState[1]
      var errorState = React.useState(''), error = errorState[0], setError = errorState[1]
      var busyState = React.useState(false), busy = busyState[0], setBusy = busyState[1]
      var cancellingState = React.useState(false), cancelling = cancellingState[0], setCancelling = cancellingState[1]
      var catalogState = React.useState(null), catalog = catalogState[0], setCatalog = catalogState[1]
      var updatingState = React.useState(false), updating = updatingState[0], setUpdating = updatingState[1]
      var countState = React.useState(3), count = countState[0], setCount = countState[1]
      var budgetState = React.useState(12000), budget = budgetState[0], setBudget = budgetState[1]
      var maxTokensState = React.useState(4096), maxTokens = maxTokensState[0], setMaxTokens = maxTokensState[1]
      var quoteState = React.useState(null), quoted = quoteState[0], setQuoted = quoteState[1]
      var sequence = React.useRef(0), planSequence = React.useRef(0), mounted = React.useRef(true)
      var resultRef = React.useRef(null), notifiedJob = React.useRef('')
      var quoteKey = [resultKey, count, budget, maxTokens].join('|')
      var quote = quoted && quoted.key === quoteKey && quoted.body
      var running = job && job.status === 'running'
      var selectedReady = providers.some(function (item) { return item.provider === provider }) && modelsProvider === provider && models.some(function (item) { return item.id === model }) && !modelsLoading
      var jobIsCurrent = job && job.sessionId === sessionId && job.selection.provider === provider && job.selection.model === model && (job.selection.reasoningEffort || '') === effort
      var savedPlan = job && job.plan || {}, savedOutputLimit = savedPlan.maxTokens || savedPlan.maxOutputTokens && savedPlan.requests && savedPlan.maxOutputTokens / savedPlan.requests
      var resultMatchesSetup = jobIsCurrent && (!savedPlan.requests || savedPlan.requests === count) && (!savedPlan.budgetTokens || savedPlan.budgetTokens === budget) && (!savedOutputLimit || savedOutputLimit === maxTokens)
      React.useEffect(function () {
        if (manualSelection.current || busy || running || !suggested || !suggested.provider || !suggested.model) return
        setSelection(function (previous) { return previous.provider === suggested.provider && previous.model === suggested.model && (previous.reasoningEffort || '') === (suggested.reasoningEffort || '') ? previous : suggested })
      }, [suggested && suggested.provider, suggested && suggested.model, suggested && suggested.reasoningEffort, busy, running])
      React.useEffect(function () {
        if (!props.active) return
        var alive = true
        setProvidersLoading(true)
        props.api.modelDetectionModels().then(function (body) {
          if (!alive) return
          var list = body.providers || []
          setProviders(list); setProvidersLoading(false)
          setSelection(function (previous) { return previous.provider || !list.length ? previous : { provider: list[0].provider, model: '' } })
        }).catch(function (err) { if (alive) { setProvidersLoading(false); setError(String(err.message || err)) } })
        return function () { alive = false }
      }, [props.active])
      React.useEffect(function () {
        if (!props.active || !provider) return
        var alive = true
        setModels([]); setModelsProvider(''); setModelsLoading(true)
        props.api.modelDetectionModels(provider).then(function (body) {
          if (!alive || body.provider !== provider) return
          var list = body.models || []
          setModels(list); setModelsProvider(provider); setModelsLoading(false)
          setSelection(function (previous) {
            if (previous.provider !== provider) return previous
            if (previous.model && list.some(function (item) { return item.id === previous.model })) return previous
            return { provider: provider, model: previous.model ? '' : list.length ? list[0].id : '' }
          })
        }).catch(function (err) { if (alive) { setModelsLoading(false); setError(String(err.message || err)) } })
        return function () { alive = false }
      }, [props.active, provider])
      React.useEffect(function () {
        if (!job || job.status === 'running' || notifiedJob.current === job.id) return
        notifiedJob.current = job.id
        if (resultRef.current && resultRef.current.scrollIntoView) resultRef.current.scrollIntoView({ block: 'start', behavior: 'auto' })
        if (props.onUsageUpdated) props.onUsageUpdated()
      }, [job && job.id, job && job.status])
      React.useEffect(function () { mounted.current = true; return function () { mounted.current = false; planSequence.current++ } }, [])
      function readCatalog() {
        return props.api.modelFingerprintEngine().then(function (body) { if (mounted.current) setCatalog(body) })
      }
      function refresh() {
        var request = ++sequence.current
        props.api.modelDetectionStatus(sessionId ? { session: sessionId } : {}).then(function (body) {
          if (request === sequence.current && mounted.current) setJob(body.job || null)
        }).catch(function (err) { if (request === sequence.current && mounted.current) setError(String(err.message || err)) })
      }
      React.useEffect(function () {
        if (props.active) { refresh(); readCatalog().catch(function (err) { if (mounted.current) setError(String(err.message || err)) }) }
        return function () { sequence.current++ }
      }, [props.active, sessionId])
      React.useEffect(function () { planSequence.current++; setQuoted(null) }, [quoteKey])
      React.useEffect(function () {
        if (!props.active || !catalog || !catalog.updating) return
        var timer = setTimeout(function () { readCatalog().catch(function () {}) }, 2000)
        return function () { clearTimeout(timer) }
      }, [props.active, catalog])
      React.useEffect(function () {
        if (!running) return
        var alive = true, timer
        function poll() {
          props.api.modelDetectionStatus({ job: job.id }).then(function (body) {
            if (!alive) return
            setJob(body.job)
            if (body.job && body.job.status === 'running') timer = setTimeout(poll, 1500)
            else setCancelling(false)
          }).catch(function (err) { if (alive) { setError(String(err.message || err)); timer = setTimeout(poll, 3000) } })
        }
        timer = setTimeout(poll, 500)
        return function () { alive = false; clearTimeout(timer) }
      }, [running, job && job.id])
      function preview() {
        if (busy || running || !selectedReady) return
        var request = ++planSequence.current
        setBusy(true); setError(''); setQuoted(null)
        props.api.modelDetection({ action: 'plan', sessionId: sessionId, selection: { provider: provider, model: model, ...(effort ? { reasoningEffort: effort } : {}) }, sampleCount: count, budgetTokens: budget, maxTokens: maxTokens }).then(function (body) {
          if (!mounted.current) return
          setBusy(false)
          if (request === planSequence.current) setQuoted({ key: quoteKey, body: body.quote })
        }).catch(function (err) { if (mounted.current) { setBusy(false); if (request === planSequence.current) setError(String(err.message || err)) } })
      }
      function start() {
        if (busy || running || !quote) return
        sequence.current++; setBusy(true); setError(''); setCancelling(false)
        props.api.modelDetection({ action: 'start', sessionId: sessionId, planId: quote.id, ackCost: true }).then(function (body) {
          if (mounted.current) { setJob(body.job); setQuoted(null); setBusy(false) }
        }).catch(function (err) { if (mounted.current) { setError(String(err.message || err)); setBusy(false); setQuoted(null) } })
      }
      function cancel() {
        if (!job || cancelling) return
        setCancelling(true); setError('')
        props.api.modelDetection({ action: 'cancel', id: job.id }).then(function (body) { if (mounted.current) { setJob(body.job); if (body.job.status !== 'running') setCancelling(false) } })
          .catch(function (err) { if (mounted.current) { setError(String(err.message || err)); setCancelling(false) } })
      }
      function updateEngine() {
        setUpdating(true); setError('')
        props.api.modelFingerprintEngine({ action: 'update' }).then(function (body) { if (mounted.current) setCatalog(body) })
          .catch(function (err) { if (mounted.current) setError(String(err.message || err)) })
          .finally(function () { if (mounted.current) setUpdating(false) })
      }
      function fields(config) {
        return React.createElement('dl', { className: 'dshus-detection-fields' }, [['供应商', config.provider], ['请求模型', config.model], ['推理强度', config.reasoningEffort || t('供应商默认')]].map(function (entry) {
          return React.createElement('div', { key: entry[0] }, React.createElement('dt', null, t(entry[0])), React.createElement('dd', null, entry[1]))
        }))
      }
      function selectProvider(value) {
        manualSelection.current = true; planSequence.current++; setQuoted(null); setError('')
        setSelection({ provider: value, model: '' })
      }
      function selectModel(value) {
        manualSelection.current = true; planSequence.current++; setQuoted(null); setError('')
        setSelection({ provider: provider, model: value })
      }
      function field(label, element) { return React.createElement('label', { className: 'dshus-detection-field' }, React.createElement('span', { className: 'dshus-setting-label' }, t(label)), element) }
      function probability(value) { return Number.isFinite(value) ? (value * 100).toFixed(1) + '%' : '—' }
      function stateBadge() {
        var state = running ? { key: 'running', label: '检测运行中' }
          : job && resultMatchesSetup ? job.status === 'cancelled' ? { key: 'cancelled', label: '已取消' } : job.status === 'failed' ? { key: 'failed', label: '未完成' } : { key: 'complete', label: '检测已结束' }
          : quote ? { key: 'ready', label: '待开始' }
          : selectedReady ? { key: 'confirm', label: '确认预算' }
          : { key: 'setup', label: '待配置' }
        return React.createElement('span', { className: 'dshus-detection-state', 'data-state': state.key, role: 'status' }, t(state.label))
      }
      function engineView() {
        var checking = updating || !!(catalog && catalog.updating)
        return React.createElement('div', { className: 'dshus-detection-engine' },
          React.createElement('div', { className: 'dshus-detection-engine-info' },
            React.createElement('span', { className: 'dshus-detection-engine-label' }, t('参考库')),
            React.createElement('span', { className: 'dshus-detection-engine-version' },
              catalog ? 'lmfpd ' + (catalog.version || '—') + (Number.isFinite(catalog.modelCount) ? ' · ' + t('{count} 个模型', { count: catalog.modelCount }) : '') : '—')),
          React.createElement('button', {
            type: 'button', className: 'dshus-btn dshus-icon-btn dshus-detection-engine-update',
            disabled: checking || running || busy, onClick: updateEngine,
            'aria-label': t(checking ? '正在检查更新…' : '检查更新'), 'data-dshus-tip': t(checking ? '正在检查更新…' : '检查更新'),
          }, checking ? React.createElement('span', { className: 'dshus-spin', 'aria-hidden': true })
            : React.createElement('svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              React.createElement('path', { d: 'M13 8a5 5 0 1 1-1.46-3.54M13 2.5V5H10.5' }))),
          // Update failures are transient and the verified local engine remains
          // usable, so only a fatal engine problem is surfaced in the panel.
          catalog && catalog.warning && catalog.warningKind !== 'update' && React.createElement('p', { className: 'dshus-detection-engine-error', role: 'alert' }, uiError(catalog.warning)))
      }
      function samplesView(results, plan, validSamples) {
        var labels = { scored: '有效', incomplete: '输出截断', unparseable: '格式无效', unavailable: '请求失败', timeout: '超时', cancelled: '已取消', sampling: '采样中', pending: '未采样' }
        var total = plan.requests || 3
        return React.createElement(React.Fragment, null,
          React.createElement('div', { className: 'dshus-detection-list-title' },
            React.createElement('h4', null, t('采样状态')),
            React.createElement('span', null, t('有效样本 {valid} / {total}', { valid: validSamples, total: total }))),
          React.createElement('ol', { className: 'dshus-detection-samples', 'aria-label': t('有效样本 {valid} / {total}', { valid: validSamples, total: total }), 'data-count': total }, Array.from({ length: total }, function (_, index) {
            var item = results[index], outcome = item ? item.outcome : running && index === results.length && job.phase !== 'scoring' ? 'sampling' : 'pending'
            var expected = item ? item.expected : plan.numbers && plan.numbers[index]
            var count = (item ? fmtExact(item.valid || 0) : '—') + ' / ' + (expected ? fmtExact(expected) : '—')
            var label = t(labels[outcome] || '未采样')
            return React.createElement('li', {
              key: index, className: 'dshus-detection-sample', 'data-outcome': outcome,
              'data-dshus-tip': t('采样 {number}', { number: index + 1 }) + ' · ' + label + ' · ' + count,
            },
              React.createElement('span', { className: 'dshus-detection-sample-index', 'aria-hidden': true }, index + 1),
              React.createElement('strong', null, label),
              React.createElement('span', { className: 'dshus-detection-sample-count' }, count))
          })))
      }
      function jobView() {
        var historical = !running && !resultMatchesSetup
        var identity = job.identity, candidates = identity && identity.candidates || []
        var summary = job.conclusion || { verdict: running ? 'running' : 'inconclusive', reason: job.status === 'cancelled' ? 'cancelled' : 'unfinished' }
        var titles = { running: '检测运行中', 'candidate-consistent': '首选候选与请求模型一致', 'candidate-different': '首选候选与请求模型不同', 'ranking-only': '候选排序', inconclusive: '无法判定' }
        var explanations = { 'model-not-enrolled': '请求模型不在参考库中，候选仅供比较。', 'merged-class': '参考库将这些型号合并为同一类，无法区分具体型号。', 'low-confidence': '置信度不足，候选仅供比较。', cancelled: '检测已取消，已发生的用量仍会统计。', interrupted: '宿主重启时检测尚未完成，请重新检测。', budget: '已达到 Token 预算，检测未完成。', timeout: '请求超时，检测未完成。', 'request-failed': '通道请求失败，检测未完成。', truncated: '随机数输出被截断；请提高单次输出上限，重新查看预算后检测。', format: '有效随机数不足，已停止后续请求。', distribution: '随机数分布异常，本次结果无法判定。', unfinished: '尚未取得足够指纹数据，无法判定。' }
        // Only reasons that describe what happened to the run get a visible
        // line. Ranking disclaimers stay in the tooltip and details disclosure.
        var actionable = { cancelled: true, interrupted: true, budget: true, timeout: true, 'request-failed': true, truncated: true, format: true, distribution: true, unfinished: true }
        var calibrated = !!(identity && identity.usedSamples === 3 && !identity.unusualDistribution && Number.isFinite(identity.probability))
        var results = job.results || [], plan = job.plan || {}, validSamples = results.filter(function (item) { return item.outcome === 'scored' }).length
        var totalRequests = plan.requests || 3, progress = Math.max(0, Math.min(totalRequests, job.progress || 0))
        var perRequestLimit = plan.maxTokens || plan.maxOutputTokens && plan.requests && plan.maxOutputTokens / plan.requests
        var providerName = providers.find(function (item) { return item.provider === job.selection.provider })
        var usage = job.usage || {}, jobTokens = (usage.inputTokens || 0) + (usage.outputTokens || 0) + (usage.cacheReadTokens || 0) + (usage.cacheWriteTokens || 0)
        var reason = explanations[summary.reason]
        var lowConfidence = calibrated && identity.probability < .75
        var showReason = reason && actionable[summary.reason] && !(running && summary.reason === 'unfinished')
        return React.createElement('section', { className: 'dshus-module dshus-detection-result', role: 'region', 'aria-label': t('检测结果'), ref: resultRef },
          React.createElement('div', { className: 'dshus-detection-result-head' },
            React.createElement('h3', { 'data-dshus-tip': historical ? t('历史结果，仅对应下方列出的模型和参数。') : undefined }, t(historical ? '上次检测结果' : '检测结果')),
            React.createElement('span', { className: 'dshus-detection-verdict', 'data-verdict': summary.verdict, role: 'status', 'data-dshus-tip': reason ? t(reason) : undefined }, t(titles[summary.verdict] || '无法判定'))),
          React.createElement('p', { className: 'dshus-detection-subject' }, job.selection.model, ' · ', providerName ? providerName.name : job.selection.provider),
          candidates.length > 0 && React.createElement('div', { className: 'dshus-detection-telemetry' },
            React.createElement('span', { className: 'dshus-detection-route' },
              job.selection.model,
              React.createElement('span', { className: 'dshus-detection-arrow', 'aria-hidden': 'true' }, '→'),
              candidates[0].name),
            React.createElement('span', null, t('有效样本 {valid} / {total}', { valid: validSamples, total: totalRequests })),
            job.usageReported && jobTokens > 0 && React.createElement('span', null, fmt(jobTokens) + ' tok')),
          showReason && React.createElement('p', { className: 'dshus-detection-reason', 'data-tone': summary.reason === 'cancelled' ? 'muted' : 'warn' }, t(reason)),
          candidates.length > 0 && React.createElement('div', { className: 'dshus-detection-headline' },
            React.createElement('div', { className: 'dshus-detection-candidate' },
              React.createElement('span', { className: 'dshus-detection-kicker' }, t('首选候选')),
              React.createElement('h4', { 'aria-label': t('首选候选') }, candidates[0].name),
              candidates[0].family && React.createElement('span', { className: 'dshus-detection-family' }, candidates[0].family)),
            calibrated && React.createElement('div', { className: 'dshus-detection-confidence', 'data-low': lowConfidence || undefined },
              React.createElement('span', null, t('库内置信度')),
              React.createElement('strong', null, probability(identity.probability)),
              lowConfidence && React.createElement('span', { className: 'dshus-detection-confidence-tag' }, t('低置信度')))),
          running && React.createElement('div', { className: 'dshus-detection-progress' },
            React.createElement('div', { className: 'dshus-detection-progress-head' },
              React.createElement('p', { role: 'status' }, job.phase === 'scoring' ? t('正在分析指纹…') : t('已完成 {progress} 次请求，上限 {requests} 次', { progress: progress, requests: totalRequests })),
              React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: cancelling, onClick: cancel }, t(cancelling ? '正在取消…' : '取消检测'))),
            React.createElement('progress', { max: totalRequests, value: progress, 'aria-label': t('检测进度') })),
          candidates.length > 0 && React.createElement(React.Fragment, null,
            React.createElement('div', { className: 'dshus-detection-list-title' }, React.createElement('h4', null, t('候选排名')), React.createElement('span', null, t(calibrated ? '库内置信度' : '指纹得分'))),
            React.createElement('ol', { className: 'dshus-detection-rankings', 'aria-label': t('候选排名') }, candidates.map(function (candidate, index) {
              return React.createElement('li', { key: candidate.id, className: 'dshus-detection-rank', 'data-unscored': calibrated ? undefined : true },
                React.createElement('span', { 'aria-hidden': true }, index + 1),
                React.createElement('span', { className: 'dshus-detection-rank-name' }, candidate.name, candidate.family && React.createElement('small', null, candidate.family)),
                calibrated && React.createElement('div', { className: 'dshus-detection-bar', 'aria-hidden': true }, React.createElement('span', { style: { width: (Number.isFinite(candidate.probability) ? Math.max(0, Math.min(1, candidate.probability)) * 100 : 0) + '%' } })),
                React.createElement('span', { className: 'dshus-detection-rank-value', 'aria-label': t(calibrated ? '库内置信度' : '指纹得分') }, calibrated ? probability(candidate.probability) : Number(candidate.score).toFixed(3)))
            }))),
          samplesView(results, plan, validSamples),
          job.usageReported && React.createElement('p', { className: 'dshus-detection-cost', 'data-dshus-tip': fmtExact(jobTokens) }, t(job.usageSaved ? '本次消耗 {tokens} Token · 已计入统计' : '本次已上报消耗 {tokens} Token', { tokens: fmt(jobTokens) })),
          job.usageIncomplete && React.createElement('p', { className: 'dshus-detection-cost-alert', role: 'status' }, t('部分检测用量尚未上报，可能已产生费用。')),
          job.message && React.createElement('p', { className: 'dshus-detection-message', role: 'alert' }, uiError(job.message)),
          React.createElement('details', { className: 'dshus-disclosure', key: job.id },
            React.createElement('summary', null, t('检测详情')),
            reason && !running && React.createElement('p', null, t(reason)),
            fields(job.testSelection || job.selection),
            React.createElement('p', null, t('已完成 {progress} 次请求，上限 {requests} 次', { progress: job.progress, requests: job.plan.requests })),
            perRequestLimit && React.createElement('p', null, t('每次最多 {maxTokens} Token · 所有请求输出最多 {maxOutputTokens} Token', { maxTokens: fmtExact(perRequestLimit), maxOutputTokens: fmtExact(plan.maxOutputTokens) })),
            plan.budgetTokens && React.createElement('p', null, t('已上报 Token 预算'), ' · ', fmtExact(plan.budgetTokens)),
            job.engine && React.createElement('p', { className: 'dshus-setting-help' }, 'lmfpd ', job.engine.version, ' · ', String(job.engine.builtAt || '').slice(0, 10)),
            candidates.length > 0 && React.createElement('div', { className: 'dshus-table-wrap' }, React.createElement('table', { className: 'dshus-table' },
              React.createElement('thead', null, React.createElement('tr', null, ['候选模型', '指纹得分', '库内置信度'].map(function (label) { return React.createElement('th', { key: label, scope: 'col' }, t(label)) }))),
              React.createElement('tbody', null, candidates.map(function (candidate) { return React.createElement('tr', { key: candidate.id }, React.createElement('td', null, candidate.name), React.createElement('td', null, Number(candidate.score).toFixed(3)), React.createElement('td', null, probability(calibrated ? candidate.probability : null))) })))),
            job.channel && React.createElement('p', null, t('本次通道表现'), ' · TPS ', Number.isFinite(job.channel.tps) ? job.channel.tps.toFixed(1) : '—', ' tok/s · TTFT ', Number.isFinite(job.channel.ttftMs) ? (job.channel.ttftMs / 1000).toFixed(2) + ' s' : '—')))
      }
      return React.createElement('div', { className: 'dshus-detection-panel' },
        React.createElement('div', { className: 'dshus-detection-layout' },
          React.createElement('section', { className: 'dshus-module dshus-detection-setup', 'aria-labelledby': 'dshus-detection-setup-heading' },
            React.createElement('div', { className: 'dshus-detection-card-head' },
              React.createElement('h3', { id: 'dshus-detection-setup-heading' }, t('模型检测')),
              stateBadge()),
            React.createElement('div', { className: 'dshus-detection-form' },
              field('检测供应商', React.createElement(SelectField, {
                id: 'dshus-detection-provider', variant: 'field', block: true,
                'aria-label': t('检测供应商'),
                value: provider,
                disabled: busy || running || providersLoading,
                options: [{ value: '', name: t(providersLoading ? '正在加载供应商…' : providers.length ? '选择已有供应商' : '没有已配置的供应商') }]
                  .concat(providers.map(function (item) { return { value: item.provider, name: item.name } })),
                onChange: selectProvider,
              })),
              field('检测模型', React.createElement(SelectField, {
                id: 'dshus-detection-model', variant: 'field', block: true,
                'aria-label': t('检测模型'),
                value: model,
                disabled: busy || running || modelsLoading || !provider,
                options: [{ value: '', name: t(modelsLoading ? '正在加载模型…' : models.length ? '选择检测模型' : '没有可用模型') }]
                  .concat(models.map(function (item) { return { value: item.id, name: item.name } })),
                onChange: selectModel,
              }))),
            React.createElement('div', { className: 'dshus-detection-form dshus-detection-limits' },
              field('采样次数', React.createElement(SelectField, {
                id: 'dshus-detection-samples', variant: 'field', block: true,
                'aria-label': t('采样次数'),
                value: count,
                disabled: busy || running,
                options: [{ value: 3, name: t('标准检测（3 次）') }, { value: 1, name: t('低耗初筛（1 次，仅排序）') }],
                onChange: function (value) { setCount(Number(value)) },
              })),
              field('单次输出上限', React.createElement('input', { id: 'dshus-detection-output-limit', type: 'number', className: 'dshus-field', min: 1024, max: 16384, step: 1, value: maxTokens, disabled: busy || running, onChange: function (event) { setMaxTokens(Number(event.target.value)) } })),
              field('Token 预算', React.createElement('input', { id: 'dshus-detection-budget', type: 'number', className: 'dshus-field', min: 1024, max: 50000, step: 1, value: budget, disabled: busy || running, onChange: function (event) { setBudget(Number(event.target.value)) } }))),
            error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
            !quote && !running && React.createElement('div', { className: 'dshus-detection-actions' },
              React.createElement('button', { type: 'button', className: 'dshus-btn dshus-btn-primary dshus-detection-primary', onClick: preview, disabled: busy || running || !selectedReady || !catalog }, t(busy ? '正在处理…' : '查看检测预算'))),
            quote && !running && React.createElement('div', { className: 'dshus-detection-quote', role: 'status' },
              React.createElement('span', { className: 'dshus-detection-quote-title' }, t('检测预算')),
              React.createElement('dl', { className: 'dshus-detection-quote-metrics' },
                [['请求次数', quote.plan.requests], ['Token 预算', quote.plan.budgetTokens], ['输入预估', quote.plan.estimatedInputTokens], ['输出上限', quote.plan.maxOutputTokens]].map(function (entry) {
                  return React.createElement('div', { key: entry[0] },
                    React.createElement('dt', null, t(entry[0])),
                    React.createElement('dd', null, Number.isFinite(Number(entry[1])) ? fmtExact(Number(entry[1])) : '—'))
                })),
              React.createElement('button', { type: 'button', className: 'dshus-btn dshus-btn-primary dshus-detection-primary', onClick: start, disabled: busy || !quote }, t('开始检测（会消耗 Token）')),
              React.createElement('details', { className: 'dshus-detection-quote-details', key: quote.id },
                React.createElement('summary', null, t('本次检测参数')),
                fields(quote.testSelection),
                React.createElement('p', null, t('每次最多 {maxTokens} Token · 所有请求输出最多 {maxOutputTokens} Token', { maxTokens: fmtExact(quote.plan.maxTokens), maxOutputTokens: fmtExact(quote.plan.maxOutputTokens) })))),
            engineView()),
          job ? jobView() : React.createElement('section', { className: 'dshus-module dshus-detection-result dshus-detection-empty', role: 'region', 'aria-label': t('检测结果') },
            React.createElement('div', { className: 'dshus-detection-result-head' }, React.createElement('h3', null, t('检测结果'))),
            React.createElement('div', { className: 'dshus-detection-empty-body' },
              React.createElement('div', { className: 'dshus-detection-empty-mark', 'aria-hidden': true },
                React.createElement('svg', { viewBox: '0 0 48 48', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' },
                  React.createElement('path', { d: 'M8 24h6M34 24h6M24 8v6M24 34v6' }),
                  React.createElement('circle', { cx: 24, cy: 24, r: 10 }),
                  React.createElement('circle', { cx: 24, cy: 24, r: 2, fill: 'currentColor', stroke: 'none' }))),
              React.createElement('p', { className: 'dshus-detection-empty-title' }, t('尚未检测本模型'))))))
    }

function TokenSpeedRanking(props) {
      var expandedState = React.useState(false)
      var expanded = expandedState[0], setExpanded = expandedState[1]
      var speeds = (props.speeds || []).filter(function (item) { return Number.isFinite(item.tokensPerSecond) && item.tokensPerSecond >= 0 && item.samples > 0 })
        .slice().sort(function (a, b) { return b.tokensPerSecond - a.tokensPerSecond || b.samples - a.samples || String(a.key).localeCompare(String(b.key)) })
      var visible = expanded ? speeds : speeds.slice(0, 8)
      var maxTps = speeds.length > 0 ? Math.max(1, speeds[0].tokensPerSecond || 1) : 1
      return React.createElement('section', { className: 'dshus-module dshus-speed-module', 'aria-labelledby': 'dshus-speed-heading' },
        React.createElement('h3', { id: 'dshus-speed-heading' }, t('token输出速度')),
        speeds.length > 0 && React.createElement('div', { className: 'dshus-speed-head' },
          React.createElement('span', { style: { gridColumn: 'span 2' }, 'aria-hidden': true }),
          React.createElement('span', null, 'TPS (tok/s)'),
          React.createElement('span', { 'data-dshus-tip': t('平均首 Token 耗时') }, 'TTFT (s)')),
        speeds.length ? React.createElement('ol', { className: 'dshus-speed-list' }, visible.map(function (item, index) {
          var tps = item.tokensPerSecond >= 10 ? String(Math.round(item.tokensPerSecond)) : String(Math.round(item.tokensPerSecond * 10) / 10)
          var ttft = Number.isFinite(item.averageTtftMs) && item.averageTtftMs >= 0 ? (item.averageTtftMs / 1000).toFixed(1) : '—'
          var speedPct = Math.max(4, Math.min(100, (item.tokensPerSecond / maxTps) * 100))
          return React.createElement('li', { key: item.key, className: 'dshus-speed-row', 'data-model-key': item.key },
            React.createElement('span', { className: 'dshus-speed-rank', 'aria-hidden': true }, index + 1),
            React.createElement('div', { className: 'dshus-speed-model' },
              React.createElement('div', { className: 'dshus-speed-model-head' },
                React.createElement(ModelBrandIcon, { name: item.model, provider: item.provider, size: 15 }),
                React.createElement('span', null, item.model)),
              React.createElement('div', { className: 'dshus-speed-meta' }, item.provider),
              React.createElement('div', { className: 'dshus-speed-bar', 'aria-hidden': 'true' },
                React.createElement('span', { style: { width: speedPct.toFixed(1) + '%' } }))),
            React.createElement('div', { className: 'dshus-speed-value', 'aria-label': 'TPS: ' + tps + ' tok/s', 'data-dshus-tip': t('{tokens} 个输出 Token · {seconds} 秒', { tokens: fmtExact(item.outputTokens), seconds: (item.outputMs / 1000).toFixed(3) }) }, tps),
            React.createElement('div', { className: 'dshus-speed-value', 'aria-label': 'TTFT: ' + ttft + (ttft === '—' ? '' : ' s'), 'data-dshus-tip': t(ttft === '—' ? '暂无 TTFT 数据' : '平均首 Token 耗时') }, ttft))
        })) : React.createElement('p', { className: 'dshus-muted', role: 'status' }, t(props.loading ? '加载中…' : '暂无速度数据')),
        speeds.length > 8 && React.createElement('button', { type: 'button', className: 'dshus-btn', 'aria-expanded': expanded, onClick: function () { setExpanded(!expanded) } }, t(expanded ? '收起速度排名' : '展开全部速度排名（{count}）', { count: speeds.length })))
    }

function fmtTaskDuration(ms) {
      if (!Number.isFinite(ms) || ms < 0) return '—'
      var seconds = Math.round(ms / 1000)
      if (seconds >= 86400) return t('{days}天 {hours}小时', { days: Math.floor(seconds / 86400), hours: Math.floor(seconds % 86400 / 3600) })
      if (seconds >= 3600) return t('{hours}小时 {minutes}分', { hours: Math.floor(seconds / 3600), minutes: Math.floor(seconds % 3600 / 60) })
      if (seconds >= 60) return t('{minutes}分 {seconds}秒', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 })
      return t('{seconds}秒', { seconds: seconds })
    }

function OverviewDetails(props) {
      var overview = props.overview
      if (!overview) return React.createElement('p', { className: 'dshus-setting-help' }, t('暂无数据'))
      var favorite = overview.recentModel
      var entries = [
        ['缓存命中率', Number.isFinite(overview.cacheHitRate) ? (overview.cacheHitRate * 100).toFixed(1) + '%' : '—', t('缓存读取占全部输入的比例')],
        ['Token 使用峰值', overview.peakDay ? fmt(overview.peakDailyBilled) : '—', overview.peakDay ? overview.peakDay + ' · ' + fmtExact(overview.peakDailyBilled) + ' Token' : t('暂无数据')],
        ['最长任务时长', fmtTaskDuration(overview.longestTaskMs), t('有完整起止记录的已结束单轮任务，包含工具调用和等待。')],
        ['当前连续天数', t('{days} 天', { days: overview.currentStreak || 0 }), t('今日尚未使用时，延续至昨日的连续记录。')],
        ['最长使用天数', t('{days} 天', { days: overview.longestStreak || 0 }), t('历史最长连续使用天数')],
        ['最近常使用模型', favorite ? favorite.model : '—', favorite ? t('近 7 天调用 {calls} 次 · {providers}', { calls: fmtExact(favorite.calls), providers: (favorite.providers || []).join(' · ') }) : t('暂无数据')],
      ]
      return React.createElement('dl', { className: 'dshus-overview-grid' }, entries.map(function (entry, index) {
        return React.createElement('div', { key: entry[0] }, React.createElement('dt', null, t(entry[0])),
          React.createElement('dd', { 'data-dshus-tip': entry[2], className: index === 5 ? 'dshus-favorite-model' : undefined }, entry[1]))
      }))
    }

// Every column of the request log is centred - header and value alike - so a
// label always sits over the middle of its numbers. The alignment rides on the
// cells inline, not only in the stylesheet: this table is mounted by two
// different panels and the host also styles `th`, so a class-only rule can lose
// the cascade and leave the header offset from its column.
var LOG_CELL_ALIGN = { textAlign: 'center' }

function logTableHead() {
      var columns = [['时间', 'text'], ['应用', 'text'], ['供应商', 'text'], ['模型', 'text'], ['成本', 'num'], ['新增输入', 'num'], ['输出', 'num'], ['缓存命中', 'num'], ['速度', 'num'], ['首字', 'num']]
      return React.createElement('thead', null,
        React.createElement('tr', null, columns.map(function (column) {
          return React.createElement('th', {
            key: column[0],
            className: 'dshus-log-col-' + column[1],
            style: LOG_CELL_ALIGN,
          }, t(column[0]))
        })),
      )
    }

function logRowElement(row, index) {
      var rawTitle = row.detection ? t('模型检测') : (row.title || '')
      // Session titles sometimes start with a raw code fence ("```json");
      // show the bare title and keep the original under the hover tip.
      var title = rawTitle.replace(/^`{1,3}[A-Za-z0-9+#_-]*\s*/, '').trim() || '—'
      var speed = typeof row.tokensPerSecond === 'number' && row.tokensPerSecond > 0 ? '≈' + row.tokensPerSecond.toFixed(1) + ' tok/s' : '—'
      var ttft = typeof row.ttftMs === 'number' ? '≈' + (row.ttftMs / 1000).toFixed(1) + 's' : '—'
      var numCell = function (value, key) {
        return React.createElement('td', { key: key, className: 'dshus-log-num', style: LOG_CELL_ALIGN, 'data-dshus-tip': fmtExact(value) }, fmt(value))
      }
      return React.createElement('tr', { key: String(row.time) + '-' + index },
        React.createElement('td', { className: 'dshus-log-time', style: LOG_CELL_ALIGN }, fmtInTz(row.time, LOCAL_TZ)),
        React.createElement('td', { className: 'dshus-log-app', style: LOG_CELL_ALIGN, 'data-dshus-tip': rawTitle || title }, title),
        React.createElement('td', { style: LOG_CELL_ALIGN }, row.provider),
        React.createElement('td', { className: 'dshus-log-model', style: LOG_CELL_ALIGN, 'data-dshus-tip': row.rawModel || row.model }, row.model),
        React.createElement('td', { className: 'dshus-log-num dshus-log-cost', style: LOG_CELL_ALIGN }, fmtCost(row.cost)),
        numCell(row.inputTokens, 'in'),
        numCell(row.outputTokens, 'out'),
        numCell(row.cacheReadTokens, 'cache'),
        React.createElement('td', { className: 'dshus-log-num', style: LOG_CELL_ALIGN }, speed),
        React.createElement('td', { className: 'dshus-log-num', style: LOG_CELL_ALIGN }, ttft),
      )
    }

function LogsPanel(props) {
      useLocaleRevision()
      var api = props.api
      var active = props.active === true
      var providerState = React.useState('')
      var provider = providerState[0], setProvider = providerState[1]
      var modelState = React.useState('')
      var model = modelState[0], setModel = modelState[1]
      var pageState = React.useState(1)
      var page = pageState[0], setPage = pageState[1]
      var pageSizeState = React.useState(10)
      var pageSize = pageSizeState[0], setPageSize = pageSizeState[1]
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      var requestRef = React.useRef(0)
      var sessionFilter = props.sessionFilter && props.sessionFilter.id ? props.sessionFilter : null
      var sessionId = sessionFilter ? sessionFilter.id : ''

      function load(fresh, nextPage, nextProvider, nextModel, nextPageSize, nextSession) {
        var request = ++requestRef.current
        setLoading(true)
        setError('')
        api.logs({ provider: nextProvider, model: nextModel, session: nextSession || '', page: nextPage, pageSize: nextPageSize, fresh: fresh })
          .then(function (body) {
            if (request !== requestRef.current) return
            setData(body)
            setLoading(false)
          })
          .catch(function (err) {
            if (request !== requestRef.current) return
            setError(String(err && err.message || err))
            setLoading(false)
          })
      }
      React.useEffect(function () {
        if (!active) return
        load(false, page, provider, model, pageSize, sessionId)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [active, page, provider, model, pageSize, sessionId])

      var providers = (data && data.providers) || []
      var models = (data && data.models) || []
      var rows = (data && data.rows) || []
      var pages = (data && data.pages) || 1
      var currentPage = (data && data.page) || page
      var rowEls = rows.map(logRowElement)

      return React.createElement('div', { className: 'dshus-module dshus-logs-module' },
        React.createElement('div', { className: 'dshus-logs-toolbar' },
          React.createElement(SelectField, {
            id: 'dshus-logs-provider', variant: 'field',
            'aria-label': t('供应商'),
            value: provider,
            options: [{ value: '', name: t('全部供应商') }].concat(providers.map(function (name) { return { value: name, name: name } })),
            onChange: function (value) { setPage(1); setProvider(value) },
          }),
          React.createElement(SelectField, {
            id: 'dshus-logs-model', variant: 'field',
            'aria-label': t('模型'),
            value: model,
            options: [{ value: '', name: t('全部模型') }].concat(models.map(function (name) { return { value: name, name: name } })),
            onChange: function (value) { setPage(1); setModel(value) },
          }),
          React.createElement(SelectField, {
            id: 'dshus-logs-page-size', variant: 'field',
            'aria-label': t('每页行数'),
            value: pageSize,
            options: [10, 20, 50, 100].map(function (size) { return { value: size, name: t('{count} 条/页', { count: size }) } }),
            onChange: function (value) { setPage(1); setPageSize(Number(value)) },
          }),
          sessionFilter && React.createElement('span', { className: 'dshus-filter-chip' },
            React.createElement('span', { className: 'dshus-filter-chip-text', 'data-dshus-tip': sessionFilter.id }, t('会话筛选：{name}', { name: sessionFilter.label || sessionFilter.id })),
            typeof props.onClearSessionFilter === 'function' && React.createElement('button', {
              type: 'button', className: 'dshus-filter-chip-x', 'aria-label': t('清除筛选'),
              onClick: function () { setPage(1); props.onClearSessionFilter() },
            }, '×')),
          React.createElement('span', { className: 'dshus-muted' }, t('共 {count} 条', { count: data ? data.total : 0 })),
          refreshIconButton(function () { load(true, page, provider, model, pageSize, sessionId) }, loading, t('刷新请求日志'), true),
        ),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        React.createElement('div', { className: 'dshus-table-wrap' },
          React.createElement('table', { className: 'dshus-table dshus-logs-table' },
            logTableHead(),
            React.createElement('tbody', null,
              rowEls.length > 0 ? rowEls : data && React.createElement('tr', null,
                React.createElement('td', { colSpan: 10, className: 'dshus-table-empty' }, t('暂无请求记录')),
              ),
            ),
          ),
        ),
        pages > 1 && React.createElement('div', { className: 'dshus-pager' },
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: currentPage <= 1 || loading, onClick: function () { setPage(currentPage - 1) } }, t('上一页')),
          React.createElement('span', { className: 'dshus-muted' }, t('第 {page} / {pages} 页', { page: currentPage, pages: pages })),
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: currentPage >= pages || loading, onClick: function () { setPage(currentPage + 1) } }, t('下一页')),
        ),
      )
    }

/* ------------------------------------------------------------------ */
/* Sidebar dashboard                                                   */
/* ------------------------------------------------------------------ */

var dashboardOpen = false
var dashboardListeners = new Set()

function setDashboardOpen(open) {
      if (dashboardOpen === open) return
      dashboardOpen = open
      dashboardListeners.forEach(function (listener) { listener(open) })
    }

function useDashboardOpen() {
      var state = React.useState(dashboardOpen)
      React.useEffect(function () {
        var listener = function (value) { state[1](value) }
        dashboardListeners.add(listener)
        return function () { dashboardListeners.delete(listener) }
      }, [])
      return state[0]
    }

function usageChartIcon(size) {
      return React.createElement('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        React.createElement('path', { d: 'M4 20h16M7 20v-8M12 20V5M17 20v-5' }))
    }

function priceTagIcon(size) {
      return React.createElement('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        React.createElement('path', { d: 'M20.59 13.41 13.42 20.6a2 2 0 0 1-2.83 0L2 12V4a2 2 0 0 1 2-2h8l8.59 8.59a2 2 0 0 1 0 2.82z' }),
        React.createElement('circle', { cx: '7.5', cy: '7.5', r: '1.5' }))
    }

var RANK_STAT_ICONS = {
      calls: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
      tokens: 'M4 5.5c0-1.66 3.58-3 8-3s8 1.34 8 3v13c0 1.66-3.58 3-8 3s-8-1.34-8-3zM4 5.5c0 1.66 3.58 3 8 3s8-1.34 8-3M4 11.5c0 1.66 3.58 3 8 3s8-1.34 8-3',
      cache: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
      cost: 'M3 7.5h18v9H3zM7.5 12h.01M16.5 12h.01M12 12h.01',
    }

function rankStatIcon(kind) {
      return React.createElement('svg', { viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        React.createElement('path', { d: RANK_STAT_ICONS[kind] || RANK_STAT_ICONS.calls }))
    }

// Last ≤7 days of the current metric as a mini bar row; hover a bar for the
// exact day and value.
function rankDaySpark(entry, metric, group) {
      var days = entry.days.slice(-7)
      var color = dashboardGroupColor(entry, group)
      var values = days.map(function (d) {
        return metric === 'cost' ? (Number(d.cost) || 0) : metric === 'calls' ? (Number(d.calls) || 0) : (Number(d.billed) || 0)
      })
      var max = 0
      for (var i = 0; i < values.length; i++) if (values[i] > max) max = values[i]
      return React.createElement('div', { className: 'dshus-dash-rank-spark' },
        React.createElement('em', { className: 'dshus-dash-rank-spark-label' }, days[0].date.slice(5)),
        React.createElement('div', { className: 'dshus-dash-rank-spark-bars', role: 'img', 'aria-label': t('最近 {count} 天', { count: days.length }) },
          days.map(function (d, index) {
            var value = values[index]
            var height = value > 0 && max > 0 ? Math.max(3, Math.round(value / max * 30)) : 2
            var text = metric === 'cost' ? fmtCost(d.cost) : metric === 'calls' ? fmtExact(d.calls) : fmt(d.billed)
            return React.createElement('i', {
              key: d.date, style: { height: height + 'px', background: color },
              'data-zero': value > 0 ? undefined : '',
              'data-dshus-tip': d.date.slice(5) + ' · ' + text,
            })
          })),
        React.createElement('em', { className: 'dshus-dash-rank-spark-label' }, days[days.length - 1].date.slice(5)),
      )
    }

function UsageDashboardTrigger(props) {
      useLocaleRevision()
      var open = useDashboardOpen()
      var wide = props.wide !== false
      return React.createElement('button', {
        type: 'button',
        className: 'dshus-footer-action' + (wide ? '' : ' dshus-footer-action-rail'),
        onClick: function () { setDashboardOpen(true) },
        'data-dshus-tip': t('用量统计'),
        'aria-label': t('用量统计'),
        'aria-haspopup': 'dialog',
        'aria-expanded': open ? 'true' : undefined,
      },
        usageChartIcon(wide ? 16 : 18),
        wide && React.createElement('span', { className: 'dshus-footer-action-label' }, t('用量统计')),
      )
    }

function dashboardSyncLabel(syncedAt) {
      if (!syncedAt) return ''
      var age = Date.now() - Number(syncedAt)
      return age >= 0 && age < 60000 ? t('刚刚同步') : t('同步于 {time}', { time: fmtFetched(syncedAt) })
    }

var DASHBOARD_RANGES = [
      ['today', '当天'],
      ['24h', '近 24 小时'],
      ['7d', '近 7 天'],
      ['14d', '近 14 天'],
      ['30d', '近 30 天'],
      ['all', '全部'],
    ]

var DASHBOARD_WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

function dashboardPad(value) {
      return String(value).padStart(2, '0')
    }

function dashboardStartOfDay(time) {
      var date = new Date(time)
      date.setHours(0, 0, 0, 0)
      return date.getTime()
    }

function dashboardRange(preset, now) {
      var end = typeof now === 'number' ? now : Date.now()
      if (preset === 'all') return { preset: 'all', from: 0, to: 0 }
      if (preset === '24h') return { preset: preset, from: end - 86400000, to: end }
      var days = preset === '7d' ? 7 : preset === '14d' ? 14 : preset === '30d' ? 30 : 1
      var start = new Date(dashboardStartOfDay(end))
      start.setDate(start.getDate() - (days - 1))
      return { preset: preset, from: start.getTime(), to: end }
    }

/**
 * The window actually queried. A preset means "up to now", so it is re-derived
 * on every request — otherwise a refresh keeps the end frozen at the moment the
 * preset was picked and hides every request made since. Only a custom range has
 * a user-pinned end, and even that follows the clock when asked to.
 */
function dashboardLiveRange(range) {
      if (range.preset === 'all' || range.preset === 'custom') {
        return range.preset === 'custom' && range.follow ? Object.assign({}, range, { to: Date.now() }) : range
      }
      return dashboardRange(range.preset)
    }

function dashboardDateValue(ms) {
      var date = new Date(ms)
      return date.getFullYear() + '-' + dashboardPad(date.getMonth() + 1) + '-' + dashboardPad(date.getDate())
    }

function dashboardTimeValue(ms) {
      var date = new Date(ms)
      return dashboardPad(date.getHours()) + ':' + dashboardPad(date.getMinutes())
    }

function dashboardRangeShort(ms) {
      var date = new Date(ms)
      return dashboardPad(date.getMonth() + 1) + '/' + dashboardPad(date.getDate()) + ' ' + dashboardTimeValue(ms)
    }

function dashboardRangeLabel(range) {
      if (range.preset !== 'custom') {
        for (var i = 0; i < DASHBOARD_RANGES.length; i++) {
          if (DASHBOARD_RANGES[i][0] === range.preset) return t(DASHBOARD_RANGES[i][1])
        }
      }
      return dashboardRangeShort(range.from) + ' — ' + dashboardRangeShort(range.to)
    }

function dashboardCombine(dateValue, timeValue) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateValue || ''))) return NaN
      var date = String(dateValue).split('-'), time = String(timeValue || '00:00').split(':')
      var combined = new Date(Number(date[0]), Number(date[1]) - 1, Number(date[2]), Number(time[0]) || 0, Number(time[1]) || 0, 0, 0)
      return combined.getTime()
    }

function dashboardDaySpan(from, to) {
      return Math.max(1, Math.round((dashboardStartOfDay(to) - dashboardStartOfDay(from)) / 86400000) + 1)
    }

function dashboardCalendarCells(year, month) {
      var first = new Date(year, month, 1)
      var start = new Date(year, month, 1 - first.getDay())
      var cells = []
      for (var index = 0; index < 42; index++) {
        var date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
        cells.push({ key: dashboardDateValue(date.getTime()), date: dashboardDateValue(date.getTime()), day: date.getDate(), current: date.getMonth() === month })
      }
      return cells
    }

function calendarIcon(size) {
      return React.createElement('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        React.createElement('rect', { x: 3, y: 5, width: 18, height: 16, rx: 3 }),
        React.createElement('path', { d: 'M8 3v4M16 3v4M3 10h18' }))
    }

function chevronDownIcon(size) {
      return React.createElement('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        React.createElement('path', { d: 'M6 9l6 6 6-6' }))
    }

var COST_RANGES = [
      ['today', '当天'],
      ['7d', '近 7 天'],
      ['14d', '近 14 天'],
      ['30d', '近 30 天'],
      ['month', '本月'],
    ]

function costPresetRange(preset) {
      var now = new Date()
      var to = dashboardDateValue(now.getTime())
      if (preset === 'month') {
        return { preset: 'month', from: dashboardDateValue(new Date(now.getFullYear(), now.getMonth(), 1).getTime()), to: to }
      }
      var days = preset === '7d' ? 7 : preset === '14d' ? 14 : preset === '30d' ? 30 : 1
      var start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1))
      return { preset: preset, from: dashboardDateValue(start.getTime()), to: to }
    }

/**
 * The window actually queried. A cost preset means "up to today", but the range
 * state is only rebuilt when the picker changes — so a panel first opened
 * before midnight, or before the 1st of a new month, keeps excluding every
 * later day. Only a custom range has a user-pinned end.
 */
function costLiveRange(range) {
      return range.preset === 'custom' ? range : costPresetRange(range.preset)
    }

function dayRangeShort(day) {
      return String(day).slice(5, 7) + '/' + String(day).slice(8, 10)
    }

function costRangeLabel(range) {
      for (var i = 0; i < COST_RANGES.length; i++) {
        if (COST_RANGES[i][0] === range.preset) return t(COST_RANGES[i][1])
      }
      return dayRangeShort(range.from) + ' — ' + dayRangeShort(range.to)
    }

function dayRangeSummary(from, to) {
      var span = dashboardDaySpan(dashboardCombine(from, '00:00'), dashboardCombine(to, '00:00'))
      return dayRangeShort(from) + ' — ' + dayRangeShort(to) + ' · ' + t('{days} 天', { days: span })
    }

/** Day-granularity range picker, matching the sidebar dashboard's picker. */
function DayRangePicker(props) {
      var value = props.value
      var idPrefix = props.idPrefix || 'dshus-day-range'
      var openState = React.useState(false)
      var open = openState[0], setOpen = openState[1]
      var draftState = React.useState(null)
      var draft = draftState[0], setDraft = draftState[1]
      var rootRef = React.useRef(null)

      function startDraft(preset, from, to) {
        var startDate = new Date(dashboardCombine(from, '00:00'))
        return { preset: preset, dateFrom: from, dateTo: to, active: 'from', year: startDate.getFullYear(), month: startDate.getMonth() }
      }
      function openPicker() {
        setDraft(startDraft(value.preset, value.from, value.to))
        setOpen(true)
      }
      function choosePreset(preset) {
        var next = costPresetRange(preset)
        setDraft(startDraft(preset, next.from, next.to))
      }
      function editDate(field, next) {
        setDraft(function (previous) {
          if (!previous) return previous
          var updated = Object.assign({}, previous, { preset: 'custom', active: field })
          if (field === 'from') updated.dateFrom = next
          else updated.dateTo = next
          var parts = String(next).split('-')
          if (parts.length === 3) { updated.year = Number(parts[0]); updated.month = Number(parts[1]) - 1 }
          return updated
        })
      }
      function pickDay(day) {
        setDraft(function (previous) {
          if (!previous) return previous
          var updated = Object.assign({}, previous, { preset: 'custom' })
          if (previous.active === 'to') updated.dateTo = day
          else updated.dateFrom = day
          var parts = day.split('-')
          updated.year = Number(parts[0]); updated.month = Number(parts[1]) - 1
          return updated
        })
      }
      function activateField(field) {
        setDraft(function (previous) {
          if (!previous) return previous
          return Object.assign({}, previous, { active: field })
        })
      }
      function shiftMonth(delta) {
        setDraft(function (previous) {
          if (!previous) return previous
          var next = new Date(previous.year, previous.month + delta, 1)
          return Object.assign({}, previous, { year: next.getFullYear(), month: next.getMonth() })
        })
      }
      function confirm() {
        if (!draft) return
        var from = String(draft.dateFrom || ''), to = String(draft.dateTo || '')
        if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return
        if (from > to) { var swap = from; from = to; to = swap }
        setOpen(false)
        props.onChange({ preset: draft.preset === 'custom' ? 'custom' : draft.preset, from: from, to: to })
      }
      React.useEffect(function () {
        if (!open) return
        function onPointerDown(event) {
          if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
        }
        function onKeyDown(event) {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          setOpen(false)
        }
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return function () {
          document.removeEventListener('pointerdown', onPointerDown)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])

      var cells = draft ? dashboardCalendarCells(draft.year, draft.month) : []
      var selectedDay = draft ? (draft.active === 'to' ? draft.dateTo : draft.dateFrom) : ''
      var validDraft = draft && /^\d{4}-\d{2}-\d{2}$/.test(String(draft.dateFrom)) && /^\d{4}-\d{2}-\d{2}$/.test(String(draft.dateTo))
      var summary = validDraft ? dayRangeSummary(draft.dateFrom, draft.dateTo) : ''

      return React.createElement('div', { className: 'dshus-range-wrap', ref: rootRef },
        React.createElement('button', {
          type: 'button', className: 'dshus-range-trigger', id: props.id,
          onClick: function () { if (open) setOpen(false); else openPicker() },
          'aria-haspopup': 'dialog', 'aria-expanded': open ? 'true' : undefined,
        }, calendarIcon(15), React.createElement('span', null, costRangeLabel(value)), chevronDownIcon(14)),
        open && draft && React.createElement('div', { className: 'dshus-range-popover', role: 'dialog', 'aria-label': t('时间范围') },
          React.createElement('div', { className: 'dshus-range-presets' }, COST_RANGES.map(function (option) {
            return React.createElement('button', {
              type: 'button', key: option[0], className: 'dshus-range-preset',
              'data-active': draft.preset === option[0] ? '' : undefined,
              onClick: function () { choosePreset(option[0]) },
            }, t(option[1]))
          })),
          React.createElement('div', { className: 'dshus-range-body' },
            React.createElement('div', { className: 'dshus-range-fields' },
              React.createElement('p', { className: 'dshus-range-hint' }, t('选择起止日期，包含当天')),
              React.createElement('div', {
                className: 'dshus-range-field', 'data-active': draft.active === 'from' ? '' : undefined,
                onClick: function () { activateField('from') },
              },
                React.createElement('span', { className: 'dshus-range-label' }, t('开始日期')),
                React.createElement('div', { className: 'dshus-range-inputs' },
                  React.createElement('input', {
                    id: idPrefix + '-from', type: 'date', className: 'dshus-field dshus-range-date', value: draft.dateFrom, 'aria-label': t('开始日期'),
                    onChange: function (event) { editDate('from', event.target.value) },
                  }))),
              React.createElement('div', {
                className: 'dshus-range-field', 'data-active': draft.active === 'to' ? '' : undefined,
                onClick: function () { activateField('to') },
              },
                React.createElement('span', { className: 'dshus-range-label' }, t('结束日期')),
                React.createElement('div', { className: 'dshus-range-inputs' },
                  React.createElement('input', {
                    id: idPrefix + '-to', type: 'date', className: 'dshus-field dshus-range-date', value: draft.dateTo, 'aria-label': t('结束日期'),
                    onChange: function (event) { editDate('to', event.target.value) },
                  })))),
            React.createElement('div', { className: 'dshus-range-calendar' },
              React.createElement('div', { className: 'dshus-range-cal-head' },
                React.createElement('button', { type: 'button', className: 'dshus-range-cal-nav', onClick: function () { shiftMonth(-1) }, 'aria-label': t('上一页') }, '‹'),
                React.createElement('span', { className: 'dshus-range-cal-title' }, t('{year}年{month}月', { year: draft.year, month: draft.month + 1 })),
                React.createElement('button', { type: 'button', className: 'dshus-range-cal-nav', onClick: function () { shiftMonth(1) }, 'aria-label': t('下一页') }, '›')),
              React.createElement('div', { className: 'dshus-range-cal-week' }, ['日', '一', '二', '三', '四', '五', '六'].map(function (label) {
                return React.createElement('span', { key: label }, t(label))
              })),
              React.createElement('div', { className: 'dshus-range-cal-grid' }, cells.map(function (cell) {
                return React.createElement('button', {
                  type: 'button', key: cell.key, className: 'dshus-range-cal-day',
                  'data-muted': cell.current ? undefined : '', 'data-selected': selectedDay === cell.date ? '' : undefined,
                  onClick: function () { pickDay(cell.date) },
                }, cell.day)
              })))),
          React.createElement('div', { className: 'dshus-range-foot' },
            React.createElement('span', { className: 'dshus-range-summary' }, summary),
            React.createElement('div', { className: 'dshus-range-actions' },
              React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: function () { setOpen(false) } }, t('取消')),
              React.createElement('button', { type: 'button', className: 'dshus-btn dshus-btn-primary', onClick: confirm }, t('确定'))))))
    }

function dashboardAddCost(total, amount) {
      return Number.isFinite(amount) ? (total || 0) + amount : total
    }

function dashboardCostNote(totals) {
      if (totals && totals.cost === null) return t('请在价格表中补充单价')
      return totals && totals.unpricedCalls ? t('仅统计已定价请求') : t('按价格表折算')
    }

function dashboardMetricValue(point, metric) {
      if (metric === 'calls') return Number(point.calls) || 0
      if (metric === 'billed') return Number(point.billed) || 0
      if (metric === 'cache') return typeof point.cacheHitRate === 'number' ? point.cacheHitRate * 100 : null
      return Number.isFinite(point.cost) ? point.cost : null
    }

function dashboardMetricText(point, metric) {
      var value = dashboardMetricValue(point, metric)
      if (value === null) return metric === 'cost' ? t('未定价') : '—'
      if (metric === 'calls') return fmtExact(value)
      if (metric === 'billed') return fmt(value) + ' Token'
      if (metric === 'cache') return value.toFixed(1) + '%'
      return fmtCost(value)
    }

function dashboardNiceMax(value) {
      if (!(value > 0)) return 0
      var base = Math.pow(10, Math.floor(Math.log10(value))), fraction = value / base
      var steps = [1, 2, 2.5, 3, 4, 5, 6, 8, 10]
      for (var index = 0; index < steps.length; index++) if (fraction <= steps[index]) return steps[index] * base
      return 10 * base
    }

function dashboardSeriesLabel(point, granularity, multiDay) {
      if (granularity === 'hour') {
        var date = new Date(Number(point.key))
        // A hourly window crossing midnight marks the day change at 00:00,
        // the way cc-switch labels its multi-day hourly axis.
        if (multiDay && date.getHours() === 0) return dashboardPad(date.getMonth() + 1) + '/' + dashboardPad(date.getDate())
        return dashboardPad(date.getHours()) + ':00'
      }
      if (granularity === 'month') return point.key
      return point.key.slice(5)
    }

/** Full bucket label for the hover card; the axis keeps the short one. */
function dashboardTipName(point, granularity) {
      var date = granularity === 'hour' ? new Date(Number(point.key))
        : granularity === 'month' ? new Date(point.key + '-01T00:00:00')
          : new Date(point.key + 'T00:00:00')
      var label = granularity === 'month'
        ? t('{year}年{month}月', { year: date.getFullYear(), month: date.getMonth() + 1 })
        : t('{year}年{month}月{day}日', { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() })
      if (granularity !== 'hour') return label
      var hour = dashboardPad(date.getHours())
      return label + ' · ' + hour + ':00–' + hour + ':59'
    }

/**
 * A point's models, folded to one row per model and ordered by the metric the
 * chart is drawing. Folding matches the usage page's default "by model" view:
 * the same model served by two providers would otherwise produce two rows of
 * the same colour, since colour keys off the model name.
 */
function dashboardPointModels(point, metric) {
      var source = (point && point.models) || []
      var merged = []
      var index = Object.create(null)
      for (var i = 0; i < source.length; i++) {
        var entry = source[i]
        var id = sharedNormModelKey(entry.model || entry.key)
        if (index[id] === undefined) {
          index[id] = merged.length
          merged.push({ key: 'by-model:' + id, provider: '', model: sharedModelDisplayName(entry.model || entry.key),
            cost: null, billed: 0, calls: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
        }
        var row = merged[index[id]]
        row.cost = dashboardAddCost(row.cost, entry.cost)
        row.billed += entry.billed || 0
        row.calls += entry.calls || 0
        row.inputTokens += entry.inputTokens || 0
        row.cacheReadTokens += entry.cacheReadTokens || 0
        row.cacheWriteTokens += entry.cacheWriteTokens || 0
      }
      for (var m = 0; m < merged.length; m++) {
        var base = merged[m].inputTokens + merged[m].cacheReadTokens + merged[m].cacheWriteTokens
        merged[m].cacheHitRate = base > 0 ? merged[m].cacheReadTokens / base : null
      }
      return merged.sort(function (a, b) {
        return (dashboardMetricValue(b, metric) || 0) - (dashboardMetricValue(a, metric) || 0)
      })
    }

/**
 * The chart's stack/legend dimension. "model" reuses the by-model fold;
 * "provider" folds the same per-bucket rows by provider so the bars, legend and
 * hover card can all switch between the two without touching the data shape.
 */
function dashboardPointGroups(point, metric, group) {
      if (group !== 'provider') return dashboardPointModels(point, metric)
      var source = (point && point.models) || []
      var merged = []
      var index = Object.create(null)
      for (var i = 0; i < source.length; i++) {
        var entry = source[i]
        var id = entry.provider || 'unknown'
        if (index[id] === undefined) {
          index[id] = merged.length
          merged.push({ key: 'by-provider:' + id, provider: id, model: id,
            cost: null, billed: 0, calls: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
        }
        var row = merged[index[id]]
        row.cost = dashboardAddCost(row.cost, entry.cost)
        row.billed += entry.billed || 0
        row.calls += entry.calls || 0
        row.inputTokens += entry.inputTokens || 0
        row.cacheReadTokens += entry.cacheReadTokens || 0
        row.cacheWriteTokens += entry.cacheWriteTokens || 0
      }
      for (var m = 0; m < merged.length; m++) {
        var base = merged[m].inputTokens + merged[m].cacheReadTokens + merged[m].cacheWriteTokens
        merged[m].cacheHitRate = base > 0 ? merged[m].cacheReadTokens / base : null
      }
      return merged.sort(function (a, b) {
        return (dashboardMetricValue(b, metric) || 0) - (dashboardMetricValue(a, metric) || 0)
      })
    }

function dashboardGroupColor(entry, group) {
      return sharedModelColor(group === 'provider' ? (entry.provider || entry.model) : entry.model)
    }

/**
 * Model ranking rows folded to one row per model name — the same fold the
 * chart's by-model stack uses, so a model served by several providers is one
 * row instead of one row per provider. Each row keeps its per-provider parts
 * for the expanded breakdown, and the raw cache triple keeps the merged hit
 * rate exact instead of averaging per-provider rates.
 */
function dashboardMergedModelRows(source) {
      var merged = []
      var index = Object.create(null)
      for (var i = 0; i < source.length; i++) {
        var r = source[i]
        var id = sharedNormModelKey(r.model || r.key)
        var row = index[id]
        if (row === undefined) {
          row = {
            key: 'by-model:' + id, provider: r.provider, model: sharedModelDisplayName(r.model || r.key),
            providers: [], parts: [],
            cost: null, billed: 0, calls: 0, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0,
            days: Object.create(null),
          }
          index[id] = row
          merged.push(row)
        }
        row.cost = dashboardAddCost(row.cost, r.cost)
        row.billed += Number(r.billed) || 0
        row.calls += Number(r.calls) || 0
        row.inputTokens += Number(r.inputTokens) || 0
        row.cacheReadTokens += Number(r.cacheReadTokens) || 0
        row.cacheWriteTokens += Number(r.cacheWriteTokens) || 0
        if (r.provider && row.providers.indexOf(r.provider) === -1) row.providers.push(r.provider)
        row.parts.push({
          key: r.key, provider: r.provider, model: r.model || r.key,
          cost: Number.isFinite(r.cost) ? r.cost : null, billed: Number(r.billed) || 0, calls: Number(r.calls) || 0,
          cacheHitRate: typeof r.cacheHitRate === 'number' ? r.cacheHitRate : null,
        })
        var days = r.days || []
        for (var d = 0; d < days.length; d++) {
          var day = row.days[days[d].date]
          if (day === undefined) { day = { date: days[d].date, calls: 0, billed: 0, cost: null }; row.days[days[d].date] = day }
          day.calls += Number(days[d].calls) || 0
          day.billed += Number(days[d].billed) || 0
          day.cost = dashboardAddCost(day.cost, days[d].cost)
        }
      }
      for (var m = 0; m < merged.length; m++) {
        var entry = merged[m]
        var base = entry.inputTokens + entry.cacheReadTokens + entry.cacheWriteTokens
        // A host still serving the previous response shape sends no cache
        // triple; a single-provider row then keeps the rate it shipped with.
        entry.cacheHitRate = base > 0 ? entry.cacheReadTokens / base
          : (entry.parts.length === 1 && typeof entry.parts[0].cacheHitRate === 'number' ? entry.parts[0].cacheHitRate : null)
        entry.days = Object.keys(entry.days).sort().slice(-30).map(function (date) { return entry.days[date] })
      }
      return merged
    }

/**
 * Range-wide ranking rows (from the backend aggregates) ordered by the active
 * metric, each with a share of the range total. Works in every granularity,
 * including "all" where the series is empty but the aggregates are not.
 */
function dashboardRankRows(data, metric, group) {
      var source = (data && (group === 'provider' ? data.providerRanking : data.modelRanking)) || []
      var rows = group === 'provider'
        ? source.map(function (r) {
          return {
            key: 'p:' + r.provider, provider: r.provider, model: r.provider,
            cost: r.cost, billed: r.billed, calls: r.calls, cacheHitRate: r.cacheHitRate, days: r.days || [], parts: [],
          }
        })
        : dashboardMergedModelRows(source)
      rows.sort(function (a, b) { return (dashboardMetricValue(b, metric) || 0) - (dashboardMetricValue(a, metric) || 0) })
      var sum = 0
      for (var i = 0; i < rows.length; i++) { var v = dashboardMetricValue(rows[i], metric); if (v !== null) sum += v }
      for (var j = 0; j < rows.length; j++) {
        var value = dashboardMetricValue(rows[j], metric)
        rows[j].share = metric === 'cache' ? (value !== null ? value / 100 : 0) : (value === null ? null : (sum > 0 ? value / sum : 0))
        // The expanded breakdown lists providers in the same order as the rows.
        var parts = rows[j].parts
        parts.sort(function (a, b) { return (dashboardMetricValue(b, metric) || 0) - (dashboardMetricValue(a, metric) || 0) })
        for (var p = 0; p < parts.length; p++) {
          var partValue = dashboardMetricValue(parts[p], metric)
          // A hit rate is a ratio, so the bar mirrors the row: the rate itself.
          parts[p].share = metric === 'cache' ? (partValue !== null ? partValue / 100 : 0)
            : (partValue === null || value === null ? null : (value > 0 ? partValue / value : 0))
        }
      }
      return rows
    }

function dashboardCacheFloor(series) {
      var min = null
      for (var index = 0; index < series.length; index++) {
        var rate = series[index].cacheHitRate
        if (typeof rate !== 'number') continue
        if (min === null || rate < min) min = rate
      }
      if (min === null) return 0
      var pct = min * 100
      if (pct >= 90) return 90
      if (pct >= 75) return 75
      if (pct >= 50) return 50
      return 0
    }

/**
 * Compact teamwork block for the sidebar dashboard dialog. Ranks workspaces by
 * billed tokens inside the dialog's current window; expanding a workspace lists
 * its active sessions ("members") with their share of the workspace usage. The
 * teams fold filters by local day keys, so the window is day-granular here.
 */
function DashboardTeamsSection(props) {
      var api = props.api
      var live = props.live || {}
      var all = live.preset === 'all'
      var fromKey = all ? '' : dashboardDateValue(live.from)
      var toKey = all ? '' : dashboardDateValue(live.to)
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      var expandedState = React.useState({})
      var expanded = expandedState[0], setExpanded = expandedState[1]
      var membersAllState = React.useState({})
      var membersAll = membersAllState[0], setMembersAll = membersAllState[1]
      var showAllState = React.useState(false)
      var showAll = showAllState[0], setShowAll = showAllState[1]
      var requestRef = React.useRef(0)
      function load() {
        var request = ++requestRef.current
        setLoading(true)
        setError('')
        api.teams(all ? { days: 0 } : { from: fromKey, to: toKey })
          .then(function (body) {
            if (request !== requestRef.current) return
            setData(body)
            setLoading(false)
          })
          .catch(function (err) {
            if (request !== requestRef.current) return
            setError(String((err && err.message) || err))
            setLoading(false)
          })
      }
      React.useEffect(function () { if (props.open) load() }, [props.open, fromKey, toKey, all, props.tick])
      var rows = data && Array.isArray(data.rows) ? data.rows : []
      var totals = data && data.totals
      var maxBilled = rows.reduce(function (max, row) { return Math.max(max, row.billed || 0) }, 0)
      var shown = showAll ? rows : rows.slice(0, 3)
      function memberLine(team, member) {
        var name = member.title && member.title !== member.id ? member.title : String(member.id || '').slice(0, 13)
        var firstModel = Array.isArray(member.models) && member.models.length > 0 ? member.models[0] : ''
        var firstProv = Array.isArray(member.providers) && member.providers.length > 0 ? member.providers[0] : ''
        return React.createElement('div', { key: team.key + '|' + member.id, className: 'dshus-teams-member' },
          React.createElement('div', { className: 'dshus-teams-member-head' },
            React.createElement('span', { className: 'dshus-teams-member-title' },
              firstModel ? React.createElement(ModelBrandIcon, { name: firstModel, provider: firstProv, size: 14 }) : null,
              React.createElement('span', { className: 'dshus-teams-member-name', 'data-dshus-tip': member.title }, name)),
            React.createElement('span', { className: 'dshus-teams-member-right' },
              teamCacheBadge(member),
              React.createElement('span', { className: 'dshus-muted' }, t('{count} 次请求', { count: fmtExact(member.calls) })))),
          teamTokenBar(member, team.billed, t('会话用量占比')),
          React.createElement('div', { className: 'dshus-teams-member-meta' },
            React.createElement('span', null, t('计费 Token {tokens}', { tokens: fmt(member.billed) })),
            React.createElement('span', null, member.cost === null ? t('成本未知') : fmtCost(member.cost)),
            member.avgTps !== null && React.createElement('span', null, t('平均速度 {tps} Token/s', { tps: fmt(member.avgTps) }))))
      }
      return React.createElement('section', { className: 'dshus-dash-rank dshus-dash-teams' },
        React.createElement('div', { className: 'dshus-dash-logs-head' },
          React.createElement('h3', null, t('工作区用量')),
          React.createElement('span', { className: 'dshus-muted' },
            t('按{metric}排序', { metric: t('Tokens') }) + (totals ? ' · ' + t('工作区') + ' ' + fmtExact(totals.teamCount || 0) + ' · ' + t('请求次数') + ' ' + fmtExact(totals.calls || 0) : '')),
          React.createElement('button', { type: 'button', className: 'dshus-icon-btn', 'data-dshus-tip': t('刷新'), 'aria-label': t('刷新'), onClick: load, disabled: loading }, loading ? t('刷新中…') : '↻'),
        ),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        rows.length === 0 && !loading && React.createElement('div', { className: 'dshus-muted dshus-teams-empty' }, t('暂无工作区用量数据')),
        React.createElement('div', { className: 'dshus-dash-teams-body' },
          shown.map(function (team) {
            var open = !!expanded[team.key]
            var allMembers = !!membersAll[team.key]
            var members = open ? (allMembers ? team.members : team.members.slice(0, 6)) : []
            return React.createElement('div', { key: team.key, className: 'dshus-teams-card dshus-dash-team-card' },
              React.createElement('button', {
                type: 'button', className: 'dshus-dash-team-head', 'aria-expanded': open,
                onClick: function () { setExpanded(function (prev) { var next = Object.assign({}, prev); next[team.key] = !prev[team.key]; return next }) },
              },
                React.createElement('span', { className: 'dshus-dash-rank-chev' }, chevronDownIcon(14)),
                teamFolderIcon(13),
                React.createElement('span', { className: 'dshus-dash-team-name', 'data-dshus-tip': team.cwd || team.title }, teamWorkspaceName(team) || t('未知工作区')),
                React.createElement('span', { className: 'dshus-muted' }, t('{count} 个会话', { count: team.memberCount })),
                React.createElement('span', { className: 'dshus-muted' }, t('{count} 次请求', { count: fmtExact(team.calls) })),
                teamCacheBadge(team),
                React.createElement('strong', null, fmt(team.billed)),
                React.createElement('span', { className: 'dshus-muted' }, team.cost === null ? t('成本未知') : fmtCost(team.cost))),
              teamModelPills(team.models, team.providers, 3, true),
              teamTokenBar(team, maxBilled, t('会话用量占比'), true),
              open && React.createElement('div', { className: 'dshus-teams-members' }, members.map(function (member) { return memberLine(team, member) })),
              open && team.members.length > 6 && React.createElement('button', {
                type: 'button', className: 'dshus-teams-more',
                onClick: function () { setMembersAll(function (prev) { var next = Object.assign({}, prev); next[team.key] = !prev[team.key]; return next }) },
              }, allMembers ? t('收起清单') : t('展开其余 {count} 个会话', { count: team.members.length - 6 })))
          })),
        rows.length > 3 && React.createElement('button', { type: 'button', className: 'dshus-btn dshus-dash-rank-more', onClick: function () { setShowAll(!showAll) } }, showAll ? t('收起') : t('显示更多')),
      )
    }

function UsageDashboard(props) {
      useLocaleRevision()
      var api = props.api
      var open = useDashboardOpen()
      var appearance = useUiAppearance()
      function cycleDashboardTheme() {
        var idx = UI_THEME_CHOICES.indexOf(appearance.theme)
        var next = UI_THEME_CHOICES[(idx + 1) % UI_THEME_CHOICES.length]
        uiApplyAppearance(next, undefined)
        modelSeatSyncRevision++
        if (api && typeof api.controls === 'function') {
          uiAppearanceWrites++
          try {
            Promise.resolve(api.controls({ uiTheme: next })).then(function (body) {
              uiAppearanceWrites = Math.max(0, uiAppearanceWrites - 1)
              if (uiAppearanceWrites === 0 && body && body.settings && body.settings.uiTheme !== undefined) {
                uiApplyAppearance(body.settings.uiTheme, body.settings.uiAccent)
              }
            }, function () {
              uiAppearanceWrites = Math.max(0, uiAppearanceWrites - 1)
            })
          } catch (e) { uiAppearanceWrites = Math.max(0, uiAppearanceWrites - 1) }
        }
      }
      var dialogRef = React.useRef(null)
      var rangeAnchorRef = React.useRef(null)
      var rangeState = React.useState(function () { return dashboardRange('today') })
      var range = rangeState[0], setRange = rangeState[1]
      var rangeOpenState = React.useState(false)
      var rangeOpen = rangeOpenState[0], setRangeOpen = rangeOpenState[1]
      var draftState = React.useState(null)
      var draft = draftState[0], setDraft = draftState[1]
      var metricState = React.useState('cost')
      var metric = metricState[0], setMetric = metricState[1]
      var providerState = React.useState('')
      var provider = providerState[0], setProvider = providerState[1]
      var modelState = React.useState('')
      var model = modelState[0], setModel = modelState[1]
      var groupState = React.useState('model')
      var group = groupState[0], setGroup = groupState[1]
      var rankOpenState = React.useState({})
      var rankOpen = rankOpenState[0], setRankOpen = rankOpenState[1]
      var rankAllState = React.useState(false)
      var rankAll = rankAllState[0], setRankAll = rankAllState[1]
      var pageState = React.useState(1)
      var page = pageState[0], setPage = pageState[1]
      var pageSizeState = React.useState(10)
      var pageSize = pageSizeState[0], setPageSize = pageSizeState[1]
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      var granularity = data ? data.granularity : 'day'
      var dashTipState = React.useState(null)
      var dashTip = dashTipState[0], setDashTip = dashTipState[1]
      // Hover card position lives outside React state: it is written straight to
      // the node in a rAF (cc-switch style glide), so travelling the cursor across
      // the plot never re-renders the dialog — only a bucket change does.
      var dashTipRef = React.useRef(null)
      var dashBarsRef = React.useRef(null)
      var dashTipPos = React.useRef({ x: 0, y: 0, frame: 0 })
      var dashWidthState = React.useState(0)
      var dashWidth = dashWidthState[0], setDashWidth = dashWidthState[1]
      var requestRef = React.useRef(0)
      var priceOpenState = React.useState(false)
      var priceOpen = priceOpenState[0], setPriceOpen = priceOpenState[1]
      var priceModelState = React.useState([])
      var priceModels = priceModelState[0], setPriceModels = priceModelState[1]
      var priceLoadingState = React.useState(false)
      var priceLoading = priceLoadingState[0], setPriceLoading = priceLoadingState[1]
      var teamsTickState = React.useState(0)
      var teamsTick = teamsTickState[0], setTeamsTick = teamsTickState[1]

      function load(fresh) {
        var request = ++requestRef.current
        if (fresh) setTeamsTick(function (v) { return v + 1 })
        var live = dashboardLiveRange(range)
        setLoading(true)
        setError('')
        api.dashboard({
          all: live.preset === 'all',
          from: live.preset === 'all' ? 0 : live.from,
          to: live.preset === 'all' ? 0 : live.to,
          provider: provider, model: model, page: page, pageSize: pageSize, fresh: fresh,
        })
          .then(function (body) {
            if (request !== requestRef.current) return
            setData(body)
            setLoading(false)
          })
          .catch(function (err) {
            if (request !== requestRef.current) return
            setError(String(err && err.message || err))
            setLoading(false)
          })
      }

      function openPrice() {
        if (priceLoading) return
        setPriceLoading(true)
        // The price editor snapshots its drafts from the model list when it
        // mounts, so it must only open after the all-time costs payload (which
        // carries every model with its saved price) has arrived — opening it
        // earlier would freeze blank drafts on the first click.
        api.costs({ from: 0, to: 0, provider: '', fresh: false })
          .then(function (body) {
            setPriceModels((body && body.priceModels) || [])
            setPriceLoading(false)
            setPriceOpen(true)
          })
          .catch(function () {
            setPriceModels([])
            setPriceLoading(false)
            setPriceOpen(true)
          })
      }

      React.useEffect(function () {
        if (!open) return
        load(false)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [open, range.preset, range.from, range.to, provider, model, page, pageSize])

      React.useEffect(function () {
        var dialog = dialogRef.current
        if (!dialog) return
        if (open && !dialog.open) {
          if (typeof dialog.showModal === 'function') dialog.showModal()
          else dialog.setAttribute('open', '')
        } else if (!open && dialog.open) dialog.close()
      }, [open])

      // Measure the plot before paint (same pattern as the heatmap viewport) so
      // hour labels thin out on narrow windows instead of clipping. Re-attach
      // when the dialog opens or the granularity swaps the chart node.
      var useDashMeasure = React.useLayoutEffect || React.useEffect
      useDashMeasure(function () {
        var node = dashBarsRef.current
        if (!node) return
        var measure = function () {
          var width = Math.max(0, node.clientWidth)
          setDashWidth(width)
          return width
        }
        if (measure() === 0 && window.requestAnimationFrame) {
          // The <dialog> is shown by a passive effect after this layout effect,
          // so the first read can be 0; re-measure next frame to thin labels on
          // the first paint even where ResizeObserver delivery is delayed.
          window.requestAnimationFrame(measure)
        }
        var observer = window.ResizeObserver ? new window.ResizeObserver(measure) : null
        if (observer) observer.observe(node)
        else if (window.addEventListener) window.addEventListener('resize', measure)
        return function () {
          if (observer) observer.disconnect()
          else if (window.removeEventListener) window.removeEventListener('resize', measure)
        }
      }, [open, granularity])

      if (!open) return null

      function openPicker() {
        var now = Date.now()
        var base = range.preset === 'all'
          ? { preset: 'all', from: (data && data.earliest) || dashboardStartOfDay(now), to: now }
          : range.preset === 'custom' ? range : dashboardRange(range.preset, now)
        var start = base.from || dashboardStartOfDay(now), end = base.to || now
        var startDate = new Date(start)
        setDraft({
          preset: base.preset,
          dateFrom: dashboardDateValue(start), timeFrom: dashboardTimeValue(start),
          dateTo: dashboardDateValue(end), timeTo: dashboardTimeValue(end),
          follow: false, active: 'from', year: startDate.getFullYear(), month: startDate.getMonth(),
        })
        setRangeOpen(true)
      }

      function choosePreset(preset) {
        var now = Date.now()
        var next = preset === 'all'
          ? { from: (data && data.earliest) || dashboardStartOfDay(now), to: now }
          : dashboardRange(preset, now)
        var startDate = new Date(next.from)
        setDraft({
          preset: preset,
          dateFrom: dashboardDateValue(next.from), timeFrom: dashboardTimeValue(next.from),
          dateTo: dashboardDateValue(next.to), timeTo: dashboardTimeValue(next.to),
          follow: false, active: 'from', year: startDate.getFullYear(), month: startDate.getMonth(),
        })
      }

      function activateField(field) {
        setDraft(function (previous) {
          if (!previous) return previous
          var parts = String(field === 'from' ? previous.dateFrom : previous.dateTo).split('-')
          return Object.assign({}, previous, {
            active: field,
            year: parts.length === 3 ? Number(parts[0]) : previous.year,
            month: parts.length === 3 ? Number(parts[1]) - 1 : previous.month,
          })
        })
      }

      function editDate(field, value) {
        setDraft(function (previous) {
          if (!previous) return previous
          var next = Object.assign({}, previous, { preset: 'custom', active: field })
          if (field === 'from') next.dateFrom = value
          else next.dateTo = value
          var parts = value.split('-')
          if (parts.length === 3) { next.year = Number(parts[0]); next.month = Number(parts[1]) - 1 }
          return next
        })
      }

      function editTime(field, value) {
        setDraft(function (previous) {
          if (!previous) return previous
          var next = Object.assign({}, previous, { preset: 'custom', active: field })
          if (field === 'from') next.timeFrom = value
          else next.timeTo = value
          return next
        })
      }

      function toggleFollow(checked) {
        setDraft(function (previous) {
          if (!previous) return previous
          var next = Object.assign({}, previous, { follow: checked })
          if (checked) {
            var now = Date.now()
            next.dateTo = dashboardDateValue(now)
            next.timeTo = dashboardTimeValue(now)
            next.active = 'from'
          }
          return next
        })
      }

      function pickDay(value) {
        setDraft(function (previous) {
          if (!previous) return previous
          var next = Object.assign({}, previous, { preset: 'custom' })
          if (previous.active === 'to') next.dateTo = value
          else next.dateFrom = value
          var parts = value.split('-')
          next.year = Number(parts[0]); next.month = Number(parts[1]) - 1
          return next
        })
      }

      function shiftMonth(delta) {
        setDraft(function (previous) {
          if (!previous) return previous
          var next = new Date(previous.year, previous.month + delta, 1)
          return Object.assign({}, previous, { year: next.getFullYear(), month: next.getMonth() })
        })
      }

      function confirmRange() {
        if (!draft) return
        if (draft.preset === 'all') {
          setRange({ preset: 'all', from: 0, to: 0 })
          setRangeOpen(false)
          setPage(1)
          return
        }
        var from = dashboardCombine(draft.dateFrom, draft.timeFrom)
        var to = draft.follow ? Date.now() : dashboardCombine(draft.dateTo, draft.timeTo)
        if (!Number.isFinite(from) || !Number.isFinite(to)) { setError(t('时间范围无效。')); return }
        if (from > to) { var swap = from; from = to; to = swap }
        setRange({ preset: draft.preset === 'custom' ? 'custom' : draft.preset, from: from, to: to, follow: !!draft.follow })
        setRangeOpen(false)
        setPage(1)
      }

      var totals = (data && data.totals) || null
      var series = (data && data.series) || []
      var heatmap = (data && data.heatmap) || null
      var rows = (data && data.rows) || []
      var providers = (data && data.providers) || []
      var models = (data && data.models) || []
      var currentPage = (data && data.page) || page
      var pages = (data && data.pages) || 1
      var total = data ? data.total : 0
      var cacheText = totals && typeof totals.cacheHitRate === 'number' ? (totals.cacheHitRate * 100).toFixed(1) + '%' : '—'
      var stats = [
        { key: 'cost', label: t('总成本'), value: totals ? dashboardMetricText(totals, 'cost') : '—', sub: dashboardCostNote(totals),
          exact: totals && Number.isFinite(totals.cost) ? '$' + totals.cost.toFixed(6) : '' },
        { key: 'calls', label: t('总请求数'), value: totals ? fmtExact(totals.calls) : '—', sub: t('所选时间区间'), exact: totals ? fmtExact(totals.calls) : '' },
        { key: 'billed', label: t('真实消耗 Tokens'), value: totals ? fmt(totals.billed) : '—', sub: t('仅本地'), exact: totals ? fmtExact(totals.billed) + ' Token' : '' },
        { key: 'cache', label: t('缓存命中率'), value: cacheText, sub: t('仅本地'), exact: totals && typeof totals.cacheHitRate === 'number' ? (totals.cacheHitRate * 100).toFixed(2) + '%' : t('缓存读取占全部输入的比例') },
      ]

      var rankRows = dashboardRankRows(data, metric, group)
      var legendRows = rankRows.slice(0, 6)
      var legendRest = rankRows.length - legendRows.length
      var chartTotalText = totals ? dashboardMetricText(totals, metric) : '—'
      var chartRangeText = data ? dashboardRangeShort(data.from) + ' — ' + dashboardRangeShort(data.to) : ''
      var legendEl = legendRows.length > 0 ? React.createElement('div', { className: 'dshus-dash-legend' },
        legendRows.map(function (entry) {
          return React.createElement('span', { className: 'dshus-dash-legend-item', key: entry.key },
            React.createElement('i', { className: 'dshus-dash-legend-dot', style: { background: dashboardGroupColor(entry, group) } }),
            React.createElement('span', { className: 'dshus-dash-legend-name' }, entry.model),
            React.createElement('strong', null, metric === 'cache' ? dashboardMetricText(entry, metric) : entry.share === null ? '—' : formatPct(entry.share * 100)),
          )
        }),
        legendRest > 0 && React.createElement('span', { className: 'dshus-dash-legend-item dshus-dash-legend-rest' }, t('其他 {count} 项', { count: legendRest })),
      ) : null

      var metricValues = []
      var metricMax = 0
      for (var valueIndex = 0; valueIndex < series.length; valueIndex++) {
        var metricValue = dashboardMetricValue(series[valueIndex], metric)
        metricValues.push(metricValue)
        if (metricValue !== null && metricValue > metricMax) metricMax = metricValue
      }
      var cacheFloor = metric === 'cache' ? dashboardCacheFloor(series) : 0
      var axisMax = metric === 'cache' ? 100 : dashboardNiceMax(metricMax)
      var axisTicks = metric === 'cache'
        ? [100, Math.round((cacheFloor + 100) / 2), cacheFloor]
        : [axisMax, axisMax / 2, 0]
      var axisText = function (tick) {
        if (metric === 'cache') return Math.round(tick) + '%'
        if (metric === 'calls') return fmtExact(tick)
        if (metric === 'billed') return fmt(tick)
        return fmtCost(tick)
      }
      var labelStep = Math.max(1, Math.ceil(series.length / 31))
      if (granularity === 'hour' && dashWidth > 0) {
        // A "00:00" tick needs ~34px; thin the labels on narrow plots instead of
        // letting all 24 hours clip into each other.
        labelStep = Math.max(1, Math.ceil(series.length / Math.max(1, Math.floor(dashWidth / 34))))
      }
      var hourMultiDay = granularity === 'hour' && series.length > 24
      // Height of the hovered bar, so the active dot can sit on its top edge.
      var dashActiveHeight = 0
      if (dashTipState[0] && series.length > 0) {
        var activeIndex = series.findIndex(function (p) { return p.key === dashTipState[0].key })
        var activeValue = activeIndex >= 0 ? metricValues[activeIndex] : null
        if (metric === 'cache') { if (activeValue !== null) dashActiveHeight = Math.max(3, (activeValue - cacheFloor) / Math.max(1, 100 - cacheFloor) * 100) }
        else if (activeValue > 0 && axisMax > 0) dashActiveHeight = Math.max(3, activeValue / axisMax * 100)
      }
      var metricLabel = metric === 'calls' ? t('请求数') : metric === 'billed' ? t('Tokens') : metric === 'cache' ? t('缓存命中率') : t('成本')
      var granularityLabel = granularity === 'hour' ? t('按小时') : granularity === 'month' ? t('按月') : t('按天')

      // One hover card per bucket: the bucket total on the selected metric, then
      // every model that contributed to it — the same data structure as before.
      // The card glides after the cursor like cc-switch's chart tooltip: position
      // is written straight to the node in a rAF with a CSS transform transition,
      // so moving across the plot stays smooth without re-rendering the dialog.
      function placeDashTip() {
        var node = dashTipRef.current
        if (!node) return
        var pos = dashTipPos.current
        var width = node.offsetWidth || 260
        var height = node.offsetHeight || 120
        var x = pos.x + 14
        var y = pos.y + 14
        if (x + width > window.innerWidth - 8) x = Math.max(8, pos.x - width - 14)
        if (y + height > window.innerHeight - 8) y = Math.max(8, pos.y - height - 14)
        var first = !node.classList.contains('on')
        if (first) node.style.transition = 'none'
        node.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)'
        if (first) {
          // Flush the un-transitioned position before enabling the glide + fade,
          // so the card appears at the cursor instead of flying in from (0,0).
          void node.offsetWidth
          node.style.transition = ''
          node.classList.add('on')
        }
      }
      function scheduleDashTip() {
        var pos = dashTipPos.current
        if (pos.frame) return
        pos.frame = window.requestAnimationFrame
          ? window.requestAnimationFrame(function () { pos.frame = 0; placeDashTip() })
          : setTimeout(function () { pos.frame = 0; placeDashTip() }, 16)
      }
      // Track the hovered bucket from the cursor's X over the whole plot, so the
      // card keeps following through the gaps between bars instead of flickering
      // off and on. Only a bucket change touches React state.
      function trackDashTip(event) {
        var bars = dashBarsRef.current
        if (!bars || series.length === 0) return
        var rect = bars.getBoundingClientRect()
        if (!(rect.width > 0)) return
        var index = Math.floor((event.clientX - rect.left) / rect.width * series.length)
        index = Math.min(series.length - 1, Math.max(0, index))
        var point = series[index]
        dashTipPos.current.x = event.clientX
        dashTipPos.current.y = event.clientY
        scheduleDashTip()
        setDashTip(function (previous) {
          return previous && previous.key === point.key ? previous : { key: point.key }
        })
      }
      function hideDashTip() { setDashTip(null) }
      var dashTipEl = null
      // Tracked by bucket key rather than index: a reload can change how many
      // buckets there are, and an index would then describe a different hour.
      var dashTipIndex = dashTip ? series.findIndex(function (point) { return point.key === dashTip.key }) : -1
      var dashTipPoint = dashTipIndex >= 0 ? series[dashTipIndex] : null
      if (dashTipPoint) {
        var tipModels = dashboardPointGroups(dashTipPoint, metric, group)
        dashTipEl = React.createElement('div', { className: 'dshus-tip dshus-chart-tip dshus-dash-tip', ref: dashTipRef },
          React.createElement('div', { className: 'dshus-tip-name' }, dashboardTipName(dashTipPoint, granularity)),
          React.createElement('div', { className: 'dshus-tip-row' },
            React.createElement('span', { className: 'dshus-tip-swatch', style: { background: 'color-mix(in srgb, currentColor 55%, transparent)' } }),
            React.createElement('span', { className: 'dshus-tip-label' }, metricLabel),
            React.createElement('strong', null, dashboardMetricText(dashTipPoint, metric)),
          ),
          tipModels.map(function (entry) {
            return React.createElement('div', { className: 'dshus-tip-row', key: entry.key },
              React.createElement('span', { className: 'dshus-tip-swatch', style: { background: dashboardGroupColor(entry, group) } }),
              React.createElement('span', { className: 'dshus-tip-label' }, entry.model),
              React.createElement('strong', null, dashboardMetricText(entry, metric)),
            )
          }),
        )
      }

      var draftSummary = ''
      if (draft) {
        if (draft.preset === 'all') draftSummary = t('全部')
        else {
          var draftFrom = dashboardCombine(draft.dateFrom, draft.timeFrom)
          var draftTo = draft.follow ? Date.now() : dashboardCombine(draft.dateTo, draft.timeTo)
          if (Number.isFinite(draftFrom) && Number.isFinite(draftTo)) {
            var draftMin = Math.min(draftFrom, draftTo), draftMax = Math.max(draftFrom, draftTo)
            draftSummary = dashboardRangeShort(draftMin) + ' — ' + dashboardRangeShort(draftMax) + ' · ' + t('{days} 天', { days: dashboardDaySpan(draftMin, draftMax) })
          }
        }
      }
      var calendarCells = draft ? dashboardCalendarCells(draft.year, draft.month) : []

      var rangePopover = rangeOpen && draft && React.createElement('div', { className: 'dshus-range-popover', role: 'dialog', 'aria-label': t('时间范围') },
        React.createElement('div', { className: 'dshus-range-presets' }, DASHBOARD_RANGES.map(function (option) {
          return React.createElement('button', {
            type: 'button', key: option[0], className: 'dshus-range-preset',
            'data-active': draft.preset === option[0] ? '' : undefined,
            onClick: function () { choosePreset(option[0]) },
          }, t(option[1]))
        })),
        React.createElement('div', { className: 'dshus-range-body' },
          React.createElement('div', { className: 'dshus-range-fields' },
            React.createElement('p', { className: 'dshus-range-hint' }, t('支持日期与时间')),
            React.createElement('div', {
              className: 'dshus-range-field', 'data-active': draft.active === 'from' ? '' : undefined,
              onClick: function () { activateField('from') },
            },
              React.createElement('span', { className: 'dshus-range-label' }, t('开始时间')),
              React.createElement('div', { className: 'dshus-range-inputs' },
                React.createElement('input', {
                  type: 'date', className: 'dshus-field dshus-range-date', value: draft.dateFrom, 'aria-label': t('开始时间'),
                  onChange: function (event) { editDate('from', event.target.value) },
                }),
                React.createElement('input', {
                  type: 'time', className: 'dshus-field dshus-range-time', value: draft.timeFrom, 'aria-label': t('开始时间'),
                  onChange: function (event) { editTime('from', event.target.value) },
                }),
              ),
            ),
            React.createElement('div', {
              className: 'dshus-range-field', 'data-active': draft.active === 'to' ? '' : undefined,
              'data-disabled': draft.follow ? '' : undefined,
              onClick: function () { if (!draft.follow) activateField('to') },
            },
              React.createElement('span', { className: 'dshus-range-label' }, t('结束时间')),
              React.createElement('div', { className: 'dshus-range-inputs' },
                React.createElement('input', {
                  type: 'date', className: 'dshus-field dshus-range-date', value: draft.dateTo, disabled: draft.follow, 'aria-label': t('结束时间'),
                  onChange: function (event) { editDate('to', event.target.value) },
                }),
                React.createElement('input', {
                  type: 'time', className: 'dshus-field dshus-range-time', value: draft.timeTo, disabled: draft.follow, 'aria-label': t('结束时间'),
                  onChange: function (event) { editTime('to', event.target.value) },
                }),
              ),
            ),
            React.createElement('label', { className: 'dshus-range-follow' },
              React.createElement('input', { type: 'checkbox', checked: draft.follow, onChange: function (event) { toggleFollow(event.target.checked) } }),
              React.createElement('span', null, t('结束时间跟随当前时刻')),
            ),
          ),
          React.createElement('div', { className: 'dshus-range-calendar' },
            React.createElement('div', { className: 'dshus-range-cal-head' },
              React.createElement('button', { type: 'button', className: 'dshus-range-cal-nav', onClick: function () { shiftMonth(-1) }, 'aria-label': t('上一页') }, '‹'),
              React.createElement('span', { className: 'dshus-range-cal-title' }, t('{year}年{month}月', { year: draft.year, month: draft.month + 1 })),
              React.createElement('button', { type: 'button', className: 'dshus-range-cal-nav', onClick: function () { shiftMonth(1) }, 'aria-label': t('下一页') }, '›'),
            ),
            React.createElement('div', { className: 'dshus-range-cal-week' }, ['日', '一', '二', '三', '四', '五', '六'].map(function (label) {
              return React.createElement('span', { key: label }, t(label))
            })),
            React.createElement('div', { className: 'dshus-range-cal-grid' }, calendarCells.map(function (cell) {
              var selected = (draft.active === 'to' ? draft.dateTo : draft.dateFrom) === cell.date
              return React.createElement('button', {
                type: 'button', key: cell.key, className: 'dshus-range-cal-day',
                'data-muted': cell.current ? undefined : '', 'data-selected': selected ? '' : undefined,
                onClick: function () { pickDay(cell.date) },
              }, cell.day)
            })),
          ),
        ),
        React.createElement('div', { className: 'dshus-range-foot' },
          React.createElement('span', { className: 'dshus-range-summary' }, draftSummary),
          React.createElement('div', { className: 'dshus-range-actions' },
            React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: function () { setRangeOpen(false) } }, t('取消')),
            React.createElement('button', { type: 'button', className: 'dshus-btn dshus-btn-primary', onClick: confirmRange }, t('确定')),
          ),
        ),
      )

      return React.createElement('dialog', {
        className: 'dshus-dash-dialog',
        ref: dialogRef,
        'data-dshus-theme': appearance.theme,
        'data-dshus-accent': appearance.accent,
        'aria-label': t('用量统计'),
        onCancel: function (event) {
          event.preventDefault()
          if (rangeOpen) setRangeOpen(false)
          else setDashboardOpen(false)
        },
        onClose: function () { setDashboardOpen(false) },
        onClick: function (event) {
          if (rangeOpen && rangeAnchorRef.current && !rangeAnchorRef.current.contains(event.target)) setRangeOpen(false)
          if (event.target !== dialogRef.current) return
          var rect = dialogRef.current.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) setDashboardOpen(false)
        },
      },
        React.createElement('header', { className: 'dshus-dash-head' },
          React.createElement('div', { className: 'dshus-dash-title' }, usageChartIcon(18), React.createElement('h2', null, t('用量统计'))),
          React.createElement('div', { className: 'dshus-dash-head-actions' },
            React.createElement('button', {
              type: 'button',
              className: 'dshus-dash-theme-btn',
              onClick: cycleDashboardTheme,
              'aria-label': t('切换外观皮肤'),
              'data-dshus-tip': t('点击切换外观皮肤（当前：{theme}）', { theme: t(UI_THEME_LABELS[appearance.theme]) }),
            },
              React.createElement('span', { className: 'dshus-dash-theme-dot', 'aria-hidden': 'true' }),
              React.createElement('span', null, t(UI_THEME_LABELS[appearance.theme]))),
            data && React.createElement('span', { className: 'dshus-dash-sync' }, dashboardSyncLabel(data.syncedAt)),
            React.createElement('button', {
              type: 'button', id: 'dshus-dash-price-button', className: 'dshus-dash-iconbtn',
              onClick: openPrice, 'aria-haspopup': 'dialog', disabled: priceLoading,
              'aria-busy': priceLoading ? 'true' : undefined,
              'data-dshus-tip': t('价格表'), 'aria-label': t('价格表'),
            }, priceLoading ? React.createElement('span', { className: 'dshus-spin', 'aria-hidden': 'true' }) : priceTagIcon(16)),
            refreshIconButton(function () { load(true) }, loading, t('刷新用量统计')),
            React.createElement('button', {
              type: 'button', className: 'dshus-dash-close', onClick: function () { setDashboardOpen(false) },
              'data-dshus-tip': t('关闭用量统计'), 'aria-label': t('关闭用量统计'),
            }, React.createElement('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true' },
              React.createElement('path', { d: 'M6 6l12 12M18 6L6 18' }))),
          ),
        ),
        React.createElement('div', { className: 'dshus-dash-body' },
          React.createElement('div', { className: 'dshus-dash-toolbar' },
            React.createElement('div', { className: 'dshus-dash-seg', role: 'group', 'aria-label': t('时间范围') },
              [['today', t('当天')]].map(function (option) {
                return React.createElement('button', {
                  type: 'button', key: option[0], className: 'dshus-dash-seg-btn',
                  'data-active': range.preset === option[0] ? '' : undefined,
                  'aria-pressed': range.preset === option[0],
                  onClick: function () { setRange(dashboardRange(option[0])); setRangeOpen(false); setPage(1) },
                }, option[1])
              }),
            ),
            React.createElement('div', { className: 'dshus-range-wrap', ref: rangeAnchorRef },
              React.createElement('button', {
                type: 'button', className: 'dshus-range-trigger',
                onClick: function () { if (rangeOpen) setRangeOpen(false); else openPicker() },
                'aria-haspopup': 'dialog', 'aria-expanded': rangeOpen ? 'true' : undefined,
              }, calendarIcon(15), React.createElement('span', null, dashboardRangeLabel(dashboardLiveRange(range))), chevronDownIcon(14)),
              rangePopover,
            ),
            React.createElement(SelectField, {
              id: 'dshus-dash-provider', variant: 'field',
              'aria-label': t('供应商'),
              value: provider,
              options: [{ value: '', name: t('全部供应商') }].concat(providers.map(function (name) { return { value: name, name: name } })),
              onChange: function (value) { setPage(1); setModel(''); setProvider(value) },
            }),
            React.createElement(SelectField, {
              id: 'dshus-dash-model', variant: 'field',
              'aria-label': t('模型'),
              value: model,
              options: [{ value: '', name: t('全部模型') }].concat(models.map(function (name) { return { value: name, name: name } })),
              onChange: function (value) { setPage(1); setModel(value) },
            }),
            React.createElement(SelectField, {
              id: 'dshus-dash-group', variant: 'field',
              'aria-label': t('分组维度'),
              value: group,
              options: [{ value: 'model', name: t('按模型') }, { value: 'provider', name: t('按供应商') }],
              onChange: function (value) { setGroup(value); setRankOpen({}) },
            }),
          ),
          error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
          React.createElement('div', { className: 'dshus-dash-stats-wrap' },
            React.createElement('div', { className: 'dshus-dash-stats' }, stats.map(function (entry) {
              return React.createElement('button', {
                type: 'button', key: entry.key, className: 'dshus-dash-stat',
                'data-active': metric === entry.key ? '' : undefined, 'aria-pressed': metric === entry.key,
                'data-dshus-tip': entry.exact || undefined, onClick: function () { setMetric(entry.key) },
              },
                React.createElement('span', { className: 'dshus-dash-stat-label' }, entry.label),
                React.createElement('span', { className: 'dshus-dash-stat-value' }, entry.value),
                entry.sub && React.createElement('span', { className: 'dshus-dash-stat-sub' }, entry.sub),
              )
            })),
            totals && typeof totals.cacheHitRate === 'number' && React.createElement('div', { className: 'dshus-dash-vial-box' },
              React.createElement(OpticalVial, {
                pct: totals.cacheHitRate * 100,
                tone: totals.cacheHitRate >= 0.5 ? 'healthy' : totals.cacheHitRate >= 0.2 ? 'mid' : 'warn',
                compact: true,
                caption: t('缓存水位'),
                valueText: (totals.cacheHitRate * 100).toFixed(0) + '%',
                ariaLabel: t('缓存命中率') + ' ' + cacheText,
                tip: t('缓存命中率') + ' ' + cacheText + ' · ' + t('点击轻晃液面'),
              }),
            ),
          ),
          totals && React.createElement(TokenMetaphorLine, { totalTokens: totals.billed }),
          granularity === 'heatmap' && heatmap
            ? dashboardHeatmapElement(heatmap, metric, { total: chartTotalText, range: chartRangeText, legend: legendEl })
            : React.createElement('section', { className: 'dshus-dash-chart' },
              React.createElement('div', { className: 'dshus-dash-chart-head' },
                React.createElement('h3', null, metricLabel + ' · ' + granularityLabel),
                React.createElement('div', { className: 'dshus-dash-chart-meta' },
                  React.createElement('span', { className: 'dshus-dash-chart-range' }, chartRangeText),
                  React.createElement('strong', { className: 'dshus-dash-chart-total' }, chartTotalText),
                ),
              ),
              React.createElement('div', { className: 'dshus-dash-plot' },
                (metric === 'cache' || axisMax > 0) && React.createElement('div', { className: 'dshus-dash-yaxis' }, axisTicks.map(function (tick, tickIndex) {
                  return React.createElement('span', { key: tickIndex }, axisText(tick))
                })),
                React.createElement('div', { className: 'dshus-dash-plot-main' },
                  React.createElement('div', {
                    className: 'dshus-dash-chart-bars', ref: dashBarsRef, role: 'grid', 'aria-label': metricLabel + ' · ' + granularityLabel,
                    'data-hover': dashTipPoint ? '' : undefined,
                    onMouseMove: trackDashTip, onMouseLeave: hideDashTip,
                  },
                    // cc-switch's cursor band: a subtle column highlight that glides
                    // to the hovered bucket, behind the bars.
                    dashTipPoint && React.createElement('div', {
                      className: 'dshus-dash-cursor',
                      style: { left: (dashTipIndex / series.length * 100) + '%', width: (100 / series.length) + '%' },
                    }),
                    // ChatGPT-style crosshair + a dot riding the active bar's top.
                    dashTipPoint && React.createElement('div', {
                      className: 'dshus-dash-crosshair',
                      style: { left: ((dashTipIndex + 0.5) / series.length * 100) + '%' },
                    }),
                    dashTipPoint && React.createElement('div', {
                      className: 'dshus-dash-dot',
                      style: { left: ((dashTipIndex + 0.5) / series.length * 100) + '%', bottom: dashActiveHeight + '%' },
                    }),
                    series.map(function (point, pointIndex) {
                    var pointValue = metricValues[pointIndex]
                    var height = '2px'
                    if (metric === 'cache') {
                      if (pointValue !== null) height = Math.max(3, (pointValue - cacheFloor) / Math.max(1, 100 - cacheFloor) * 100) + '%'
                    } else if (pointValue > 0 && axisMax > 0) height = Math.max(3, pointValue / axisMax * 100) + '%'
                    var models = dashboardPointGroups(point, metric, group)
                    // A hit rate is a ratio rather than a sum, so that bar stays
                    // solid; the hover card still splits it per model.
                    var segments = metric === 'cache' ? [] : models
                    // Segment heights are percentages of the stack total. Feeding
                    // raw metric values to flex-grow breaks on small numbers: cost
                    // is in dollars, and when the grow factors sum to less than 1
                    // CSS only distributes that fraction of the bar, exposing the
                    // fill's blue fallback background as a phantom second segment.
                    var segTotal = 0
                    for (var segI = 0; segI < segments.length; segI++) segTotal += Math.max(0, dashboardMetricValue(segments[segI], metric) || 0)
                    var ariaLabel = dashboardTipName(point, granularity) + ': ' + dashboardMetricText(point, metric)
                    if (models.length > 1) ariaLabel += '；' + models.map(function (entry) {
                      return entry.model + ' ' + dashboardMetricText(entry, metric)
                    }).join('；')
                    return React.createElement('div', {
                      key: point.key, className: 'dshus-dash-bar', 'data-empty': pointValue === null || pointValue <= 0 ? '' : undefined,
                      'data-active': dashTipPoint && dashTipPoint.key === point.key ? '' : undefined,
                      role: 'gridcell', tabIndex: 0, 'aria-label': ariaLabel,
                      onClick: function (event) {
                        dashTipPos.current.x = event.clientX
                        dashTipPos.current.y = event.clientY
                        scheduleDashTip()
                        setDashTip({ key: point.key })
                      },
                      onFocus: function (event) {
                        var rect = event.currentTarget.getBoundingClientRect()
                        dashTipPos.current.x = rect.left + rect.width / 2
                        dashTipPos.current.y = rect.top + rect.height / 2
                        scheduleDashTip()
                        setDashTip({ key: point.key })
                      },
                      onBlur: hideDashTip,
                    }, React.createElement('div', { className: 'dshus-dash-bar-fill', style: { height: height } },
                      segments.map(function (entry) {
                        var segValue = Math.max(0, dashboardMetricValue(entry, metric) || 0)
                        return React.createElement('div', {
                          key: entry.key, className: 'dshus-dash-bar-seg',
                          style: { height: (segTotal > 0 ? segValue / segTotal * 100 : 0) + '%', background: dashboardGroupColor(entry, group) },
                        })
                      })))
                  })),
                  React.createElement('div', { className: 'dshus-dash-axis' }, series.map(function (point, pointIndex) {
                    return React.createElement('span', { key: point.key }, pointIndex % labelStep === 0 ? dashboardSeriesLabel(point, granularity, hourMultiDay) : '')
                  })),
                  dashTipEl,
                ),
              ),
              legendEl,
            ),
          React.createElement('section', { className: 'dshus-dash-rank' },
            React.createElement('div', { className: 'dshus-dash-logs-head' },
              React.createElement('h3', null, group === 'provider' ? t('供应商排行') : t('模型排行')),
              React.createElement('span', { className: 'dshus-muted' }, t('按{metric}排序', { metric: metricLabel })),
            ),
            React.createElement('div', { className: 'dshus-dash-rank-body' },
              (rankAll ? rankRows : rankRows.slice(0, 5)).map(function (entry) {
                var open = !!rankOpen[entry.key]
                return React.createElement('div', { className: 'dshus-dash-rank-row', key: entry.key, 'data-open': open ? '' : undefined },
                  React.createElement('button', {
                    type: 'button', className: 'dshus-dash-rank-main', 'aria-expanded': open,
                    onClick: function () { setRankOpen(function (prev) { var next = Object.assign({}, prev); next[entry.key] = !prev[entry.key]; return next }) },
                  },
                    React.createElement('span', { className: 'dshus-dash-rank-chev' }, chevronDownIcon(14)),
                    React.createElement('i', { className: 'dshus-dash-legend-dot', style: { background: dashboardGroupColor(entry, group) } }),
                    React.createElement('span', { className: 'dshus-dash-rank-name' },
                      group === 'provider'
                        ? React.createElement(ProviderBrandIcon, { id: entry.provider || entry.model, name: entry.model, size: 14 })
                        : React.createElement(ModelBrandIcon, { name: entry.model, provider: entry.provider, size: 14 }),
                      React.createElement('span', { className: 'dshus-dash-rank-model' }, entry.model),
                      group !== 'provider' && entry.providers && entry.providers.length > 0
                        ? React.createElement('em', null, entry.providers.length > 1 ? t('{count} 个供应商', { count: entry.providers.length }) : entry.providers[0])
                        : null),
                    React.createElement('span', { className: 'dshus-dash-rank-bar' },
                      React.createElement('i', { style: { width: (entry.share > 0 ? Math.max(2, entry.share * 100) : 0) + '%', background: dashboardGroupColor(entry, group) } })),
                    React.createElement('strong', { className: 'dshus-dash-rank-value' }, metric === 'billed' ? fmt(dashboardMetricValue(entry, metric)) : dashboardMetricText(entry, metric)),
                    React.createElement('span', { className: 'dshus-dash-rank-pct' }, metric === 'cache' ? '' : entry.share === null ? '—' : formatPct(entry.share * 100)),
                  ),
                  open && React.createElement('div', { className: 'dshus-dash-rank-detail' },
                    React.createElement('div', { className: 'dshus-dash-rank-stats' },
                      React.createElement('span', { className: 'dshus-dash-rank-stat', 'data-dshus-tip': t('请求数') },
                        rankStatIcon('calls'), React.createElement('strong', null, fmtExact(entry.calls))),
                      React.createElement('span', { className: 'dshus-dash-rank-stat', 'data-dshus-tip': t('真实消耗 Tokens') },
                        rankStatIcon('tokens'), React.createElement('strong', null, fmt(entry.billed))),
                      React.createElement('span', { className: 'dshus-dash-rank-stat', 'data-dshus-tip': t('缓存命中率') },
                        rankStatIcon('cache'), React.createElement('strong', null, typeof entry.cacheHitRate === 'number' ? (entry.cacheHitRate * 100).toFixed(1) + '%' : '—')),
                      React.createElement('span', { className: 'dshus-dash-rank-stat', 'data-dshus-tip': t('成本') },
                        rankStatIcon('cost'), React.createElement('strong', null, dashboardMetricText(entry, 'cost'))),
                    ),
                    entry.parts.length > 1 && React.createElement('div', { className: 'dshus-dash-rank-parts' },
                      entry.parts.map(function (part) {
                        return React.createElement('div', { className: 'dshus-dash-rank-part', key: part.key },
                          React.createElement(ProviderBrandIcon, { id: part.provider, name: part.provider, size: 13 }),
                          React.createElement('span', { className: 'dshus-dash-rank-part-name' },
                            part.provider,
                            part.model !== entry.model ? React.createElement('em', null, part.model) : null),
                          React.createElement('span', { className: 'dshus-dash-rank-part-bar' },
                            React.createElement('i', { style: { width: (part.share > 0 ? Math.max(2, part.share * 100) : 0) + '%' } })),
                          React.createElement('strong', { className: 'dshus-dash-rank-part-value' }, metric === 'billed' ? fmt(dashboardMetricValue(part, metric)) : dashboardMetricText(part, metric)),
                          React.createElement('span', { className: 'dshus-dash-rank-part-pct' }, metric === 'cache' ? '' : part.share === null ? '—' : formatPct(part.share * 100)),
                        )
                      })),
                    entry.days.length > 0 && rankDaySpark(entry, metric, group),
                  ),
                )
              }),
              rankRows.length === 0 && React.createElement('div', { className: 'dshus-muted', style: { padding: '12px 0' } }, t('暂无数据')),
            ),
            rankRows.length > 5 && React.createElement('button', { type: 'button', className: 'dshus-btn dshus-dash-rank-more', onClick: function () { setRankAll(!rankAll) } }, rankAll ? t('收起') : t('显示更多')),
          ),
          React.createElement(DashboardAgentTeamsSection, { api: api, open: open, live: dashboardLiveRange(range), tick: teamsTick }),
          React.createElement(DashboardTeamsSection, { api: api, open: open, live: dashboardLiveRange(range), tick: teamsTick }),
          React.createElement('section', { className: 'dshus-dash-logs' },
            React.createElement('div', { className: 'dshus-dash-logs-head' },
              React.createElement('h3', null, t('请求日志')),
              React.createElement('span', { className: 'dshus-muted' }, t('共 {count} 条', { count: total })),
              React.createElement('label', { className: 'dshus-dash-page-size' },
                React.createElement('span', { className: 'dshus-muted' }, t('每页行数')),
                React.createElement(SelectField, {
                  id: 'dshus-dash-page-size', variant: 'field', inline: true,
                  'aria-label': t('每页行数'),
                  value: pageSize,
                  options: [10, 20, 50, 100].map(function (size) { return { value: size, name: t('{count} 条/页', { count: size }) } }),
                  onChange: function (value) { setPage(1); setPageSize(Number(value)) },
                }),
              ),
            ),
            React.createElement('div', { className: 'dshus-dash-logs-body' },
              React.createElement('div', { className: 'dshus-table-wrap' },
                React.createElement('table', { className: 'dshus-table dshus-logs-table' },
                  logTableHead(),
                  React.createElement('tbody', null,
                    rows.length > 0 ? rows.map(logRowElement) : data && React.createElement('tr', null,
                      React.createElement('td', { colSpan: 10, className: 'dshus-table-empty' }, t('暂无请求记录')),
                    ),
                  ),
                ),
              ),
            ),
            pages > 1 && React.createElement('div', { className: 'dshus-dash-pager' },
              React.createElement('span', { className: 'dshus-muted' }, t('第 {page} / {pages} 页', { page: currentPage, pages: pages })),
              React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: currentPage <= 1 || loading, onClick: function () { setPage(currentPage - 1) } }, t('上一页')),
              React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: currentPage >= pages || loading, onClick: function () { setPage(currentPage + 1) } }, t('下一页')),
            ),
          ),
        ),
        priceOpen && React.createElement(PriceTableDialog, {
          api: api, models: priceModels,
          returnFocusId: 'dshus-dash-price-button',
          onClose: function () { setPriceOpen(false) },
          onSaved: function () { load(true) },
        }),
      )
    }

function dashboardHeatmapElement(heatmap, metric, extra) {
      extra = extra || {}
      var dayMap = {}
      var days = heatmap.days || []
      for (var index = 0; index < days.length; index++) dayMap[days[index].date] = days[index]
      var startMs = Date.parse(heatmap.start + 'T00:00:00Z')
      var endMs = Date.parse(heatmap.end + 'T00:00:00Z')
      var max = 0
      for (index = 0; index < days.length; index++) {
        var metricValue = dashboardMetricValue(days[index], metric)
        if (metricValue !== null && metricValue > max) max = metricValue
      }
      var weeks = []
      var labels = []
      var previousMonth = ''
      for (var week = 0; week < 53; week++) {
        var cells = []
        for (var day = 0; day < 7; day++) {
          var ms = startMs + (week * 7 + day) * 86400000
          var key = new Date(ms).toISOString().slice(0, 10)
          var entry = dayMap[key] || null
          var future = ms > endMs
          var value = entry ? dashboardMetricValue(entry, metric) : null
          var level = 0
          if (!future && value !== null && value > 0 && max > 0) level = Math.min(4, Math.max(1, Math.ceil(value / max * 4)))
          cells.push({ key: key, entry: entry, future: future, level: level, weekday: DASHBOARD_WEEKDAYS[(new Date(ms).getUTCDay() + 6) % 7] })
        }
        weeks.push(cells)
        var monthKey = cells[0].key.slice(0, 7)
        labels.push(week === 0 || monthKey !== previousMonth ? monthKey : '')
        previousMonth = monthKey
      }
      return React.createElement('section', { className: 'dshus-dash-chart dshus-dash-heatmap' },
        React.createElement('div', { className: 'dshus-dash-chart-head' },
          React.createElement('h3', null, t('用量热力图')),
          React.createElement('div', { className: 'dshus-dash-chart-meta' },
            React.createElement('span', { className: 'dshus-dash-chart-range' }, extra.range || (heatmap.start + ' — ' + heatmap.end)),
            React.createElement('strong', { className: 'dshus-dash-chart-total' }, extra.total || ''),
          ),
        ),
        React.createElement('p', { className: 'dshus-dash-heatmap-summary' },
          React.createElement('span', { className: 'dshus-dash-heatmap-range' }, heatmap.start + ' — ' + heatmap.end),
          React.createElement('span', { className: 'dshus-muted' }, t('{tokens} Token · {calls} 次请求 · {cost}', {
            tokens: fmt(heatmap.totals.billed), calls: fmtExact(heatmap.totals.calls), cost: fmtCost(heatmap.totals.cost),
          })),
        ),
        React.createElement('div', { className: 'dshus-heatmap-wrap' },
          React.createElement('div', { className: 'dshus-heatmap-months' }, labels.map(function (label, labelIndex) {
            return React.createElement('span', { key: labelIndex }, label ? t('{month}月', { month: Number(label.slice(5)) }) : '')
          })),
          React.createElement('div', { className: 'dshus-heatmap-body' },
            React.createElement('div', { className: 'dshus-heatmap-weekdays' }, DASHBOARD_WEEKDAYS.map(function (label, weekdayIndex) {
              return React.createElement('span', { key: label }, weekdayIndex % 2 === 0 ? t(label) : '')
            })),
            React.createElement('div', { className: 'dshus-heatmap-weeks' }, weeks.map(function (cells, weekIndex) {
              return React.createElement('div', { key: weekIndex, className: 'dshus-heatmap-week' }, cells.map(function (cell) {
                var title = ''
                if (!cell.future && cell.entry) {
                  title = cell.key + ' ' + t(cell.weekday) + '\n' + t('Tokens') + ' ' + fmtExact(cell.entry.billed)
                    + '\n' + t('请求数') + ' ' + fmtExact(cell.entry.calls)
                    + '\n' + t('成本') + ' ' + fmtCost(cell.entry.cost)
                }
                return React.createElement('span', {
                  key: cell.key, className: 'dshus-heatmap-cell', 'data-level': cell.level,
                  'data-future': cell.future ? '' : undefined, 'data-dshus-tip': title || undefined,
                })
              }))
            })),
          ),
        ),
        extra.legend || null,
      )
    }

function localDayString(date) {
      var d = date instanceof Date ? date : new Date(date)
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    }

function PriceTableDialog(props) {
      useLocaleRevision()
      var api = props.api
      var models = props.models || []
      var fields = [['input', t('输入')], ['output', t('输出')], ['cacheRead', t('缓存读取')], ['cacheWrite', t('缓存写入')]]
      var draftState = React.useState(function () {
        var drafts = {}
        for (var i = 0; i < models.length; i++) {
          var row = models[i]
          drafts[row.model] = row.price
            ? { input: String(row.price.input), output: String(row.price.output), cacheRead: String(row.price.cacheRead), cacheWrite: String(row.price.cacheWrite) }
            : { input: '', output: '', cacheRead: '', cacheWrite: '' }
        }
        return drafts
      })
      var drafts = draftState[0], setDrafts = draftState[1]
      var savingState = React.useState('')
      var saving = savingState[0], setSaving = savingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]

      function edit(model, field, value) {
        setDrafts(function (previous) {
          var next = Object.assign({}, previous)
          next[model] = Object.assign({}, previous[model])
          next[model][field] = value
          return next
        })
      }
      function save(row) {
        var draft = drafts[row.model] || {}, values = {}
        for (var i = 0; i < fields.length; i++) {
          var field = fields[i][0], raw = String(draft[field] == null ? '' : draft[field]).trim(), value = Number(raw)
          if (raw === '' || !Number.isFinite(value) || value < 0) { setError(t('请输入有效价格。')); return }
          values[field] = value
        }
        setSaving(row.model)
        setError('')
        api.savePrice(Object.assign({ model: row.model }, values)).then(function () {
          setSaving('')
          props.onSaved()
        }).catch(function (err) {
          setSaving('')
          setError(String(err && err.message || err))
        })
      }

      return React.createElement(ControlDialog, { id: 'dshus-price-dialog', title: t('价格表'), onClose: props.onClose, returnFocusId: props.returnFocusId || 'dshus-price-button' },
        React.createElement('p', { className: 'dshus-setting-help' }, t('美元 / 百万 Tokens')),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        models.length === 0
          ? React.createElement('p', { className: 'dshus-setting-help' }, t('暂无数据'))
          : React.createElement('div', { className: 'dshus-table-wrap dshus-price-table-wrap' },
            React.createElement('table', { className: 'dshus-table dshus-price-table' },
              React.createElement('thead', null,
                React.createElement('tr', null,
                  React.createElement('th', null, t('模型')),
                  fields.map(function (field) { return React.createElement('th', { key: field[0] }, field[1]) }),
                  React.createElement('th', { 'aria-label': t('保存') }),
                ),
              ),
              React.createElement('tbody', null,
                models.map(function (row) {
                  var draft = drafts[row.model] || {}
                  return React.createElement('tr', { key: row.model },
                    React.createElement('td', { 'data-dshus-tip': (row.providers || []).join(' · ') },
                      React.createElement('div', { className: 'dshus-table-model-cell' }, React.createElement('span', null, row.model)),
                    ),
                    fields.map(function (field) {
                      return React.createElement('td', { key: field[0], style: { textAlign: 'right' } },
                        React.createElement('input', {
                          type: 'number', min: 0, step: 'any', className: 'dshus-field dshus-price-input',
                          'aria-label': row.model + ' ' + field[1],
                          value: draft[field[0]] == null ? '' : draft[field[0]],
                          onChange: function (event) { edit(row.model, field[0], event.target.value) },
                        }))
                    }),
                    React.createElement('td', { style: { textAlign: 'right' } },
                      React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: saving !== '', onClick: function () { save(row) } },
                        saving === row.model ? t('保存中…') : t('保存'))),
                  )
                }),
              ),
            ),
          ),
      )
    }

/* ------------------------------------------------------------------ */
/* Model name rules                                                    */
/* ------------------------------------------------------------------ */

var RULE_SPLIT = /[,，、;；\n\r]+/

function splitRuleNames(text) {
      var parts = String(text || '').split(RULE_SPLIT), out = [], seen = {}
      for (var i = 0; i < parts.length; i++) {
        var name = parts[i].trim()
        if (!name) continue
        var key = name.toLowerCase()
        if (seen[key]) continue
        seen[key] = true
        out.push(name)
      }
      return out
    }

/** Shared add/edit form: one canonical name and the raw models folded into it. */
function RuleEditor(props) {
      useLocaleRevision()
      var models = props.models || []
      var blocked = props.blocked || {}
      var initial = props.initial || { canonical: '', originals: [] }
      var canonicalState = React.useState(initial.canonical || '')
      var canonical = canonicalState[0], setCanonical = canonicalState[1]
      var suggestState = React.useState(false)
      var suggestOpen = suggestState[0], setSuggestOpen = suggestState[1]
      var suggestRootRef = React.useRef(null)
      var originalState = React.useState(initial.originals || [])
      var originals = originalState[0], setOriginals = originalState[1]
      var draftState = React.useState('')
      var draft = draftState[0], setDraft = draftState[1]
      var pickerState = React.useState(false)
      var pickerOpen = pickerState[0], setPickerOpen = pickerState[1]
      var searchState = React.useState('')
      var search = searchState[0], setSearch = searchState[1]
      var searchRef = React.useRef(null)
      var busyState = React.useState(false)
      var busy = busyState[0], setBusy = busyState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]

      React.useEffect(function () {
        if (!suggestOpen) return
        function outside(event) { if (suggestRootRef.current && !suggestRootRef.current.contains(event.target)) setSuggestOpen(false) }
        document.addEventListener('pointerdown', outside)
        return function () { document.removeEventListener('pointerdown', outside) }
      }, [suggestOpen])

      function addNames(names) {
        setOriginals(function (previous) {
          var next = previous.slice()
          for (var i = 0; i < names.length; i++) {
            var name = String(names[i] || '').trim()
            if (!name) continue
            var key = name.toLowerCase(), exists = false
            for (var j = 0; j < next.length; j++) if (next[j].toLowerCase() === key) { exists = true; break }
            if (!exists) next.push(name)
          }
          return next
        })
      }
      function removeName(name) {
        setOriginals(function (previous) {
          return previous.filter(function (item) { return item.toLowerCase() !== name.toLowerCase() })
        })
      }
      function commitDraft() {
        if (!draft.trim()) return
        addNames(splitRuleNames(draft))
        setDraft('')
      }
      function submit() {
        var name = canonical.trim()
        if (!name || originals.length === 0) { setError('请填写归一名称和至少一个原始模型。'); return }
        setBusy(true)
        setError('')
        var result
        try { result = props.onSubmit(name, originals.slice()) } catch (err) { result = Promise.reject(err) }
        Promise.resolve(result).then(function () {
          setBusy(false)
          props.onDone()
        }).catch(function (err) {
          setBusy(false)
          setError(String(err && err.message || err))
        })
      }

      var suggestions = [], seenNames = {}
      ;(props.suggestions || []).concat(models).forEach(function (name) {
        var key = String(name || '').toLowerCase()
        if (!key || seenNames[key]) return
        seenNames[key] = true
        suggestions.push(name)
      })
      var suggestNeedle = canonical.trim().toLowerCase()
      var suggestMatches = suggestions.filter(function (name) {
        return !suggestNeedle || name.toLowerCase().indexOf(suggestNeedle) !== -1
      })
      var needle = search.trim().toLowerCase()
      var available = []
      for (var mi = 0; mi < models.length; mi++) {
        var modelName = models[mi], modelKey = modelName.toLowerCase()
        if (blocked[modelKey]) continue
        if (originals.some(function (item) { return item.toLowerCase() === modelKey })) continue
        if (needle && modelKey.indexOf(needle) === -1) continue
        available.push(modelName)
      }

      return React.createElement('div', { className: 'dshus-rule-editor' },
        React.createElement('div', { className: 'dshus-rule-field', ref: suggestRootRef },
          React.createElement('span', { className: 'dshus-setting-label' }, t('归一名称')),
          React.createElement('input', {
            type: 'text', className: 'dshus-field', value: canonical,
            placeholder: t('例如 Claude Sonnet 4.5'), autoComplete: 'off', 'aria-label': t('归一名称'),
            onChange: function (event) { setCanonical(event.target.value); setSuggestOpen(true) },
            onFocus: function () { setSuggestOpen(true) },
            onClick: function () { setSuggestOpen(true) },
            onKeyDown: function (event) {
              if (event.key === 'Escape' && suggestOpen) { event.preventDefault(); event.stopPropagation(); setSuggestOpen(false) }
            },
          }),
          suggestOpen && suggestMatches.length > 0 && React.createElement('div', { className: 'dshus-rule-suggest' },
            React.createElement('ul', { className: 'dshus-rule-options' }, suggestMatches.slice(0, 100).map(function (name) {
              return React.createElement('li', { key: name },
                React.createElement('button', {
                  type: 'button', className: 'dshus-rule-option',
                  onMouseDown: function (event) { event.preventDefault() },
                  onClick: function () { setCanonical(name); setSuggestOpen(false) },
                }, name))
            })))),
        React.createElement('div', { className: 'dshus-rule-field' },
          React.createElement('span', { className: 'dshus-setting-label' }, t('原始模型')),
          originals.length > 0 && React.createElement('div', { className: 'dshus-rule-chips' },
            originals.map(function (name) {
              return React.createElement('span', { key: name, className: 'dshus-rule-chip' },
                React.createElement('span', null, name),
                React.createElement('button', {
                  type: 'button', className: 'dshus-rule-chip-remove', 'aria-label': t('移除 {name}', { name: name }),
                  onClick: function () { removeName(name) },
                }, '×'))
            })),
          React.createElement('div', { className: 'dshus-rule-add' },
            React.createElement('input', {
              type: 'text', className: 'dshus-field', value: draft,
              placeholder: t('输入模型名称，回车添加'),
              onChange: function (event) { setDraft(event.target.value) },
              onKeyDown: function (event) {
                if (event.key === 'Enter' || event.key === ',' || event.key === '，') { event.preventDefault(); commitDraft() }
                else if (event.key === 'Backspace' && draft === '' && originals.length > 0) removeName(originals[originals.length - 1])
              },
            }),
            React.createElement('button', {
              type: 'button', className: 'dshus-btn',
              'aria-expanded': pickerOpen, 'aria-controls': pickerOpen ? props.idPrefix + '-picker' : undefined,
              onClick: function () { setPickerOpen(!pickerOpen) },
            }, t('选择模型'))),
          pickerOpen && React.createElement('div', { id: props.idPrefix + '-picker', className: 'dshus-rule-picker' },
            React.createElement('input', {
              type: 'search', className: 'dshus-field', value: search, ref: searchRef,
              placeholder: t('搜索模型名称'), 'aria-label': t('搜索模型名称'),
              onChange: function (event) { setSearch(event.target.value) },
            }),
            available.length > 0
              ? React.createElement('ul', { className: 'dshus-rule-options' }, available.slice(0, 100).map(function (name) {
                return React.createElement('li', { key: name },
                  React.createElement('button', {
                    type: 'button', className: 'dshus-rule-option',
                    onClick: function () {
                      addNames([name])
                      // The search text stays so several matches can be picked
                      // in a row; only the user clears it.
                      if (searchRef.current) searchRef.current.focus()
                    },
                  }, name))
              }))
              : React.createElement('p', { className: 'dshus-setting-help' }, models.length === 0 ? t('还没有模型使用记录') : needle ? t('没有匹配的模型') : t('没有可添加的模型'))),
        ),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        React.createElement('div', { className: 'dshus-rule-editor-actions' },
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: busy, onClick: submit }, busy ? t('保存中…') : props.submitLabel),
          props.onCancel && React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: busy, onClick: props.onCancel }, t('取消'))),
      )
    }

function RuleRemoveDialog(props) {
      useLocaleRevision()
      var busyState = React.useState(false)
      var busy = busyState[0], setBusy = busyState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      function confirm() {
        setBusy(true)
        setError('')
        Promise.resolve(props.onConfirm()).then(function () {
          setBusy(false)
          props.onClose()
        }).catch(function (err) {
          setBusy(false)
          setError(String(err && err.message || err))
        })
      }
      return React.createElement(ControlDialog, { id: 'dshus-rule-remove-dialog', title: t('移除规则'), onClose: props.onClose, returnFocusId: props.returnFocusId },
        React.createElement('p', null, t('移除“{name}”规则？这些原始模型会恢复各自独立的名称。', { name: props.canonical })),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        React.createElement('div', { className: 'dshus-control-actions' },
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: busy, onClick: confirm }, busy ? t('移除中…') : t('移除')),
          React.createElement('button', { type: 'button', className: 'dshus-btn', disabled: busy, onClick: props.onClose }, t('取消'))),
      )
    }

function RulesPanel(props) {
      useLocaleRevision()
      var api = props.api
      var active = props.active === true
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      var editingState = React.useState('')
      var editing = editingState[0], setEditing = editingState[1]
      var removingState = React.useState(null)
      var removing = removingState[0], setRemoving = removingState[1]
      var addRevisionState = React.useState(0)
      var addRevision = addRevisionState[0], setAddRevision = addRevisionState[1]
      var requestRef = React.useRef(0)

      function load() {
        var request = ++requestRef.current
        setLoading(true)
        setError('')
        api.rules().then(function (body) {
          if (request !== requestRef.current) return
          setData(body)
          setLoading(false)
        }).catch(function (err) {
          if (request !== requestRef.current) return
          setError(String(err && err.message || err))
          setLoading(false)
        })
      }
      React.useEffect(function () {
        if (active) load()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [active])

      function submit(body) {
        var request = ++requestRef.current
        return api.saveRules(body).then(function (result) {
          if (request === requestRef.current) {
            setData(function (previous) {
              return { rules: result.rules || [], models: result.models || (previous && previous.models) || [] }
            })
          }
          return result
        })
      }

      var groups = (data && data.rules) || []
      var models = (data && data.models) || []
      var canonicalNames = groups.map(function (group) { return group.canonical })
      var blockedFor = function (group) {
        var blocked = {}
        groups.forEach(function (item) {
          if (group && item.canonical.toLowerCase() === group.canonical.toLowerCase()) return
          item.originals.forEach(function (name) { blocked[name.toLowerCase()] = true })
        })
        return blocked
      }
      var allBlocked = blockedFor(null)

      var rows = groups.map(function (group) {
        var key = group.canonical.toLowerCase()
        if (editing === key) {
          return React.createElement('div', { key: key, className: 'dshus-rule-card dshus-rule-card-editing' },
            React.createElement(RuleEditor, {
              idPrefix: 'dshus-rule-edit-' + key, initial: group, models: models, suggestions: canonicalNames, blocked: blockedFor(group),
              submitLabel: t('保存'),
              onSubmit: function (canonical, originals) { return submit({ action: 'update', removed: group.originals, canonical: canonical, originals: originals }) },
              onDone: function () { setEditing('') },
              onCancel: function () { setEditing('') },
            }))
        }
        return React.createElement('div', { key: key, className: 'dshus-rule-card' },
          React.createElement('div', { className: 'dshus-rule-main' },
            React.createElement('strong', { className: 'dshus-rule-name' }, group.canonical),
            React.createElement('div', { className: 'dshus-rule-originals', 'data-dshus-tip': group.originals.join(' · ') }, group.originals.join(' · '))),
          React.createElement('span', { className: 'dshus-rule-count' }, t('{count} 个原始模型', { count: group.originals.length })),
          React.createElement('div', { className: 'dshus-rule-actions' },
            React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: function () { setEditing(key) } }, t('编辑')),
            React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: function () { setRemoving(group) } }, t('移除'))))
      })

      return React.createElement('div', { className: 'dshus-rules' },
        React.createElement('div', { className: 'dshus-module' },
          React.createElement('h3', null, t('新增规则')),
          React.createElement(RuleEditor, {
            key: 'dshus-rule-add-' + addRevision,
            idPrefix: 'dshus-rule-add', models: models, suggestions: canonicalNames, blocked: allBlocked,
            submitLabel: t('添加'),
            onSubmit: function (canonical, originals) { return submit({ action: 'add', canonical: canonical, originals: originals }) },
            onDone: function () { setError(''); setAddRevision(function (value) { return value + 1 }) },
            onCancel: function () { setAddRevision(function (value) { return value + 1 }) },
          }),
        ),
        React.createElement('div', { className: 'dshus-module' },
          React.createElement('h3', null,
            t('已有规则'),
            React.createElement('span', { className: 'dshus-muted' }, String(groups.length)),
            refreshIconButton(load, loading, t('刷新规则'), true)),
          error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
          rows.length > 0 ? React.createElement('div', { className: 'dshus-rule-list' }, rows) : React.createElement('p', { className: 'dshus-setting-help' }, t('还没有模型规则。')),
        ),
        removing && React.createElement(RuleRemoveDialog, {
          canonical: removing.canonical, returnFocusId: 'dshus-tab-rules',
          onConfirm: function () { return submit({ action: 'remove', canonical: removing.canonical }) },
          onClose: function () { setRemoving(null) },
        }),
      )
    }

function CostsPanel(props) {
      useLocaleRevision()
      var api = props.api
      var active = props.active === true
      var rangeState = React.useState(function () { return costPresetRange('month') })
      var range = rangeState[0], setRange = rangeState[1]
      var providerState = React.useState('')
      var provider = providerState[0], setProvider = providerState[1]
      var priceOpenState = React.useState(false)
      var priceOpen = priceOpenState[0], setPriceOpen = priceOpenState[1]
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      var requestRef = React.useRef(0)

      function load(fresh, nextRange, nextProvider) {
        var request = ++requestRef.current
        var live = costLiveRange(nextRange || range)
        setLoading(true)
        setError('')
        api.costs({ from: live.from, to: live.to, provider: nextProvider, fresh: fresh })
          .then(function (body) {
            if (request !== requestRef.current) return
            setData(body)
            setLoading(false)
          })
          .catch(function (err) {
            if (request !== requestRef.current) return
            setError(String(err && err.message || err))
            setLoading(false)
          })
      }
      React.useEffect(function () {
        if (!active) return
        load(false, range, provider)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [active, range, provider])

      var merged = [], index = Object.create(null)
      var sourceRows = (data && data.rows) || []
      for (var i = 0; i < sourceRows.length; i++) {
        var row = sourceRows[i]
        var modelId = sharedNormModelKey(row.model)
        var group = index[modelId]
        if (group === undefined) {
          group = {
            key: modelId, model: modelId === 'glm-5.3-flash' ? 'glm-5.3-flash' : sharedModelDisplayName(row.model),
            providers: [], rangeCost: null, totalCost: null, rangeTokens: 0, calls: 0,
          }
          index[modelId] = group
          merged.push(group)
        }
        if (row.provider && group.providers.indexOf(row.provider) === -1) group.providers.push(row.provider)
        if (row.rangeCost !== null) group.rangeCost = (group.rangeCost === null ? 0 : group.rangeCost) + row.rangeCost
        if (row.totalCost !== null) group.totalCost = (group.totalCost === null ? 0 : group.totalCost) + row.totalCost
        group.rangeTokens += (row.range && row.range.billed) || 0
        group.calls += (row.total && row.total.calls) || 0
      }
      merged.sort(function (a, b) {
        var av = a.rangeCost === null ? -1 : a.rangeCost
        var bv = b.rangeCost === null ? -1 : b.rangeCost
        return bv - av || b.rangeTokens - a.rangeTokens
      })

      var stat = function (value, label) {
        return React.createElement('div', { className: 'dshus-stat' },
          React.createElement('div', { className: 'v' }, fmtCost(value)),
          React.createElement('div', { className: 'k' }, label),
        )
      }
      var providers = (data && data.providers) || []
      var coverage = data ? (data.pricedModels || 0) + '/' + (data.totalModels || 0) : '—'
      var coverageLabel = data ? t('已收录 {priced} / 共 {total} 个模型', { priced: data.pricedModels || 0, total: data.totalModels || 0 }) : ''

      return React.createElement('div', { className: 'dshus-module' },
        React.createElement('h3', null,
          React.createElement('span', { className: 'dshus-muted', 'data-dshus-tip': coverageLabel || undefined, 'aria-label': coverageLabel || undefined }, coverage),
          React.createElement('div', { className: 'dshus-head-tools' },
            React.createElement(DayRangePicker, {
              id: 'dshus-cost-range', idPrefix: 'dshus-cost-range',
              value: range, onChange: function (next) { setRange(next) },
            }),
            React.createElement(SelectField, {
              id: 'dshus-cost-provider', variant: 'field',
              'aria-label': t('供应商'),
              value: provider,
              options: [{ value: '', name: t('全部供应商') }].concat(providers.map(function (name) { return { value: name, name: name } })),
              onChange: function (value) { setProvider(value) },
            }),
            React.createElement('button', { id: 'dshus-price-button', type: 'button', className: 'dshus-btn', disabled: !data, onClick: function () { setPriceOpen(true) } }, t('价格表')),
            refreshIconButton(function () { load(true, range, provider) }, loading, t('刷新成本统计'), true),
          ),
        ),
        React.createElement('div', { className: 'dshus-statbar', role: 'group', 'aria-label': t('成本') },
          stat(data ? data.totalCost : null, t('总成本')),
          stat(data ? data.rangeCost : null, t('区间成本')),
        ),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        React.createElement('div', { className: 'dshus-table-wrap' },
          React.createElement('table', { className: 'dshus-table' },
            React.createElement('thead', null,
              React.createElement('tr', null,
                React.createElement('th', null, t('模型')),
                React.createElement('th', null, t('区间成本')),
                React.createElement('th', null, t('总成本')),
                React.createElement('th', null, t('区间 Tokens')),
                React.createElement('th', null, t('调用次数')),
              ),
            ),
            React.createElement('tbody', null,
              merged.length > 0 ? merged.map(function (group) {
                return React.createElement('tr', { key: group.key },
                  React.createElement('td', { 'data-dshus-tip': group.providers.join(' · ') },
                    React.createElement('div', { className: 'dshus-table-model-cell' }, React.createElement('span', null, group.model)),
                  ),
                  React.createElement('td', { style: { textAlign: 'right', fontWeight: 600 } }, fmtCost(group.rangeCost)),
                  React.createElement('td', { style: { textAlign: 'right' } }, fmtCost(group.totalCost)),
                  React.createElement('td', { style: { textAlign: 'right' }, 'data-dshus-tip': fmtExact(group.rangeTokens) }, fmt(group.rangeTokens)),
                  React.createElement('td', { style: { textAlign: 'right' } }, fmtExact(group.calls)),
                )
              }) : data && React.createElement('tr', null,
                React.createElement('td', { colSpan: 5, className: 'dshus-table-empty' }, t('暂无成本数据')),
              ),
            ),
          ),
        ),
        priceOpen && React.createElement(PriceTableDialog, {
          api: api, models: (data && data.priceModels) || [],
          onClose: function () { setPriceOpen(false) },
          onSaved: function () { load(false, range, provider) },
        }),
      )
    }

function teamFolderIcon(size) {
  var sz = size || 14
  return React.createElement('svg', {
    className: 'dshus-teams-folder', width: sz, height: sz, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
  }, React.createElement('path', {
    d: 'M2 4.2A1.2 1.2 0 0 1 3.2 3h2.9c.34 0 .66.15.88.41l.82.99h5a1.2 1.2 0 0 1 1.2 1.2v6.2a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 11.8V4.2z',
    stroke: 'currentColor', strokeWidth: '1.35', strokeLinejoin: 'round',
  }))
}

function teamCacheRate(row) {
  if (!row) return null
  if (typeof row.cacheHitRate === 'number' && Number.isFinite(row.cacheHitRate)) return row.cacheHitRate
  var denom = (Number(row.inputTokens) || 0) + (Number(row.cacheReadTokens) || 0)
  return denom > 0 ? (Number(row.cacheReadTokens) || 0) / denom : null
}

function teamCacheBadge(row) {
  var rate = teamCacheRate(row)
  if (rate === null) return null
  var pct = Math.round(rate * 100)
  var tone = pct >= 70 ? 'good' : pct >= 30 ? 'mid' : 'low'
  return React.createElement('span', {
    className: 'dshus-teams-cache-pill ' + tone,
    'data-dshus-tip': t('缓存命中率') + ' ' + (rate * 100).toFixed(1) + '%',
  }, t('缓存 {pct}%', { pct: pct }))
}

function teamModelPills(models, providers, maxCount, compact) {
  if (!Array.isArray(models) || models.length === 0) return null
  var limit = maxCount || 3
  var prov = Array.isArray(providers) && providers.length === 1 ? providers[0] : ''
  var shown = models.slice(0, limit)
  var extra = models.length - shown.length
  return React.createElement('div', { className: 'dshus-teams-models' + (compact ? ' compact' : '') },
    shown.map(function (name) {
      return React.createElement('span', { key: name, className: 'dshus-teams-model-chip', 'data-dshus-tip': name },
        React.createElement(ModelBrandIcon, { name: name, provider: prov, size: compact ? 12 : 13 }),
        React.createElement('span', null, name))
    }),
    extra > 0 && React.createElement('span', { className: 'dshus-teams-model-chip more', 'data-dshus-tip': models.slice(limit).join(', ') }, '+' + extra))
}

function teamTokenBar(row, totalRef, ariaLabel, isTotal) {
  var billed = Number(row && row.billed) || 0
  var width = totalRef > 0 && billed > 0 ? Math.max(2, Math.round(billed / totalRef * 100)) : 0
  var inp = Number(row && row.inputTokens) || 0
  var out = Number(row && row.outputTokens) || 0
  var cache = (Number(row && row.cacheReadTokens) || 0) + (Number(row && row.cacheWriteTokens) || 0)
  var partsTotal = inp + out + cache
  var tip = billed > 0 ? t('输入 {input} · 输出 {output} · 缓存 {cache}', { input: fmt(inp), output: fmt(out), cache: fmt(cache) }) : ''
  if (partsTotal > 0 && width > 0) {
    var inpPct = Math.round(inp / partsTotal * 100)
    var outPct = Math.round(out / partsTotal * 100)
    var cachePct = Math.max(0, 100 - inpPct - outPct)
    return React.createElement('div', { className: 'dshus-teams-bar' + (isTotal ? ' dshus-teams-bar-total' : ''), role: 'img', 'aria-label': ariaLabel, 'data-dshus-tip': tip },
      React.createElement('span', { className: 'dshus-teams-bar-fill', style: { width: width + '%' } },
        inpPct > 0 && React.createElement('i', { className: 'seg-in', style: { width: inpPct + '%' } }),
        outPct > 0 && React.createElement('i', { className: 'seg-out', style: { width: outPct + '%' } }),
        cachePct > 0 && React.createElement('i', { className: 'seg-cache', style: { width: cachePct + '%' } })))
  }
  return React.createElement('div', { className: 'dshus-teams-bar' + (isTotal ? ' dshus-teams-bar-total' : ''), role: 'img', 'aria-label': ariaLabel },
    React.createElement('span', { style: { width: width + '%' } }))
}

function TeamsPanel(props) {
  useLocaleRevision()
  var api = props.api
  var rangeState = React.useState('7')
  var range = rangeState[0], setRange = rangeState[1]
  var sortState = React.useState('billed')
  var sort = sortState[0], setSort = sortState[1]
  var queryState = React.useState('')
  var query = queryState[0], setQuery = queryState[1]
  var expandedState = React.useState({})
  var expanded = expandedState[0], setExpanded = expandedState[1]
  var dataState = React.useState(null)
  var data = dataState[0], setData = dataState[1]
  var loadingState = React.useState(false)
  var loading = loadingState[0], setLoading = loadingState[1]
  var errorState = React.useState('')
  var error = errorState[0], setError = errorState[1]
  var requestRef = React.useRef(0)
  function load(fresh) {
    var request = ++requestRef.current
    setLoading(true)
    setError('')
    api.teams({ days: range === 'all' ? 0 : Number(range), q: query, sort: sort, fresh: fresh === true })
      .then(function (body) { if (request !== requestRef.current) return; setData(body); setLoading(false) })
      .catch(function (err) { if (request !== requestRef.current) return; setError(String(err && err.message || err)); setLoading(false) })
  }
  React.useEffect(function () { if (props.active) load(false) }, [props.active, range, sort])
  var rows = data && Array.isArray(data.rows) ? data.rows : []
  var totals = data && data.totals
  var maxBilled = rows.reduce(function (max, row) { return Math.max(max, row.billed || 0) }, 0)
  var totalCacheRate = teamCacheRate(totals)
  function metric(label, value, sub) {
    return React.createElement('div', { className: 'dshus-teams-metric' },
      React.createElement('span', { className: 'dshus-teams-metric-label' }, label),
      React.createElement('strong', null, value),
      sub && React.createElement('span', { className: 'dshus-teams-metric-sub' }, sub))
  }
  function memberRow(team, member) {
    var firstModel = Array.isArray(member.models) && member.models.length > 0 ? member.models[0] : ''
    var firstProv = Array.isArray(member.providers) && member.providers.length > 0 ? member.providers[0] : ''
    var canDrillLogs = typeof props.onOpenSessionLogs === 'function' && member.id
    return React.createElement('div', { key: team.key + '|' + member.id, className: 'dshus-teams-member' },
      React.createElement('div', { className: 'dshus-teams-member-head' },
        React.createElement('span', { className: 'dshus-teams-member-title' },
          firstModel ? React.createElement(ModelBrandIcon, { name: firstModel, provider: firstProv, size: 14 }) : null,
          React.createElement('span', { className: 'dshus-teams-member-name', 'data-dshus-tip': member.title }, member.title)),
        React.createElement('span', { className: 'dshus-teams-member-right' },
          teamCacheBadge(member),
          React.createElement('span', { className: 'dshus-muted' }, t('{count} 次请求', { count: fmtExact(member.calls) })),
          canDrillLogs && React.createElement('button', {
            type: 'button', className: 'dshus-teams-drill', 'data-dshus-tip': t('查看请求明细'),
            onClick: function () { props.onOpenSessionLogs(member.id, member.title || member.id) },
          }, t('明细') + ' ›'))),
      teamTokenBar(member, team.billed, t('会话用量占比')),
      React.createElement('div', { className: 'dshus-teams-member-meta' },
        React.createElement('span', null, t('计费 Token {tokens}', { tokens: fmt(member.billed) })),
        React.createElement('span', null, member.cost === null ? t('成本未知') : fmtCost(member.cost)),
        member.avgTps !== null && React.createElement('span', null, t('平均速度 {tps} Token/s', { tps: fmt(member.avgTps) })),
        member.avgTtftMs !== null && React.createElement('span', null, t('平均首 Token {ms}', { ms: fmt(Math.round(member.avgTtftMs)) + ' ms' }))))
  }
  return React.createElement('div', { className: 'dshus-module dshus-teams-module' },
    React.createElement('div', { className: 'dshus-logs-toolbar' },
      React.createElement('select', { className: 'dshus-field', value: range, 'aria-label': t('时间范围'), onChange: function (event) { setRange(event.currentTarget.value) } },
        React.createElement('option', { value: '7' }, t('近 7 天')),
        React.createElement('option', { value: '30' }, t('近 30 天')),
        React.createElement('option', { value: 'all' }, t('全部时间'))),
      React.createElement('select', { className: 'dshus-field', value: sort, 'aria-label': t('排序方式'), onChange: function (event) { setSort(event.currentTarget.value) } },
        React.createElement('option', { value: 'billed' }, t('按 Token 排序')),
        React.createElement('option', { value: 'cost' }, t('按成本排序')),
        React.createElement('option', { value: 'calls' }, t('按请求数排序')),
        React.createElement('option', { value: 'recent' }, t('按最近活跃排序'))),
      React.createElement('input', { className: 'dshus-field dshus-teams-search', value: query, placeholder: t('搜索工作区或会话'), onChange: function (event) { setQuery(event.currentTarget.value) }, onKeyDown: function (event) { if (event.key === 'Enter') load(true) } }),
      React.createElement('button', { type: 'button', className: 'dshus-icon-btn', 'data-dshus-tip': t('刷新'), onClick: function () { load(true) }, disabled: loading }, loading ? t('刷新中…') : '↻')),
    error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
    totals && React.createElement('div', { className: 'dshus-teams-summary' },
      metric(t('工作区'), fmtExact(totals.teamCount || 0), totals.sessionCount ? t('{count} 个会话', { count: totals.sessionCount }) : ''),
      metric(t('请求次数'), fmtExact(totals.calls || 0)),
      metric(t('计费 Token'), fmt(totals.billed || 0)),
      metric(t('缓存命中率'), totalCacheRate === null ? '—' : (totalCacheRate * 100).toFixed(1) + '%'),
      metric(t('估算成本'), totals.cost === null ? t('成本未知') : fmtCost(totals.cost)),
      totals.lastTime ? metric(t('最后活动'), fmtInTz(totals.lastTime, LOCAL_TZ)) : null),
    rows.length === 0 && !loading && React.createElement('div', { className: 'dshus-muted dshus-teams-empty' }, t('暂无工作区用量数据')),
    rows.map(function (team) {
      var shown = expanded[team.key] ? team.members : team.members.slice(0, 6)
      var wsName = teamWorkspaceName(team) || t('未知工作区')
      var canJumpTeams = typeof props.onOpenWorkspaceTeams === 'function' && team.cwd && (team.agentTeamCount || 0) > 0
      return React.createElement('section', { key: team.key, className: 'dshus-teams-card' },
        React.createElement('header', { className: 'dshus-teams-card-head' },
          React.createElement('div', { className: 'dshus-teams-card-id' },
            React.createElement('h3', null,
              teamFolderIcon(15),
              React.createElement('span', null, wsName),
              canJumpTeams && React.createElement('button', {
                type: 'button', className: 'dshus-teams-link-pill', 'data-dshus-tip': t('查看该工作区的智能体团队'),
                onClick: function () { props.onOpenWorkspaceTeams(team.cwd, wsName) },
              }, t('{count} 个智能体团队', { count: team.agentTeamCount }) + ' ›')),
            team.cwd && React.createElement('div', { className: 'dshus-muted dshus-teams-cwd', 'data-dshus-tip': team.cwd }, team.cwd)),
          React.createElement('div', { className: 'dshus-teams-card-meta' },
            React.createElement('span', null, t('{count} 个会话', { count: team.memberCount })),
            React.createElement('span', null, t('{count} 次请求', { count: fmtExact(team.calls) })),
            teamCacheBadge(team),
            React.createElement('strong', null, fmt(team.billed)),
            React.createElement('span', null, team.cost === null ? t('成本未知') : fmtCost(team.cost)))),
        teamModelPills(team.models, team.providers, 4),
        teamTokenBar(team, maxBilled, t('会话用量占比'), true),
        React.createElement('div', { className: 'dshus-teams-members' }, shown.map(function (member) { return memberRow(team, member) })),
        team.members.length > 6 && React.createElement('button', { type: 'button', className: 'dshus-teams-more', onClick: function () { var next = Object.assign({}, expanded); next[team.key] = !expanded[team.key]; setExpanded(next) } }, expanded[team.key] ? t('收起清单') : t('展开其余 {count} 个会话', { count: team.members.length - 6 })))
    }))
}

/**
 * Agent Teams tab: real teams reconstructed from the host session tree (root
 * session + subagents), with the shared task board and per-teammate usage.
 * Distinct from the workspace view, which groups unrelated sessions by cwd.
 */
function AgentTeamsPanel(props) {
      useLocaleRevision()
      var api = props.api
      var rangeState = React.useState('7')
      var range = rangeState[0], setRange = rangeState[1]
      var queryState = React.useState('')
      var query = queryState[0], setQuery = queryState[1]
      var statusState = React.useState('all')
      var status = statusState[0], setStatus = statusState[1]
      var activeOnlyState = React.useState(false)
      var activeOnly = activeOnlyState[0], setActiveOnly = activeOnlyState[1]
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var errorState = React.useState('')
      var error = errorState[0], setError = errorState[1]
      var expandedState = React.useState({})
      var expanded = expandedState[0], setExpanded = expandedState[1]
      var boardOpenState = React.useState({})
      var boardOpen = boardOpenState[0], setBoardOpen = boardOpenState[1]
      var boardFilterState = React.useState({})
      var boardFilter = boardFilterState[0], setBoardFilter = boardFilterState[1]
      var boardMoreState = React.useState({})
      var boardMore = boardMoreState[0], setBoardMore = boardMoreState[1]
      var requestRef = React.useRef(0)
      var wsFilter = props.workspaceFilter && props.workspaceFilter.cwd ? props.workspaceFilter : null
      var wsCwd = wsFilter ? wsFilter.cwd : ''
      function load(fresh) {
        var request = ++requestRef.current
        setLoading(true)
        setError('')
        var opts = range === 'all' ? { days: 0, fresh: fresh } : { days: Number(range), fresh: fresh }
        if (query.trim()) opts.q = query.trim()
        if (status !== 'all') opts.status = status
        if (wsCwd) opts.cwd = wsCwd
        if (activeOnly) opts.activeOnly = true
        api.agentTeams(opts)
          .then(function (body) { if (request !== requestRef.current) return; setData(body); setLoading(false) })
          .catch(function (err) { if (request !== requestRef.current) return; setError(String((err && err.message) || err)); setLoading(false) })
      }
      React.useEffect(function () { if (props.active) load(false) }, [props.active, range, status, activeOnly, wsCwd])
      var rows = data && Array.isArray(data.rows) ? data.rows : []
      var totals = data && data.totals
      var maxBilled = rows.reduce(function (max, row) { return Math.max(max, row.billed || 0) }, 0)
      var totalCacheRate = teamCacheRate(totals)
      var hasActiveFilters = !!(query.trim() || status !== 'all' || activeOnly || wsCwd)
      function metric(label, value, sub) {
        return React.createElement('div', { className: 'dshus-teams-metric' },
          React.createElement('span', { className: 'dshus-teams-metric-label' }, label),
          React.createElement('strong', null, value),
          sub && React.createElement('span', { className: 'dshus-teams-metric-sub' }, sub))
      }
      function modeBadge(mode) {
        var on = mode === 'on'
        return React.createElement('span', { className: 'dshus-agent-badge' + (on ? ' on' : '') }, on ? t('已开启') : t('未开启'))
      }
      function taskRow(task) {
        var blocked = task.status === 'pending' && task.blockedBy && task.blockedBy.length > 0
        var dot = task.status === 'completed' ? 'done' : task.status === 'in-progress' ? 'ongoing' : blocked ? 'blocked' : 'idle'
        return React.createElement('div', { key: task.id, className: 'dshus-agent-task' },
          React.createElement('span', { className: 'dshus-agent-task-dot ' + dot }),
          React.createElement('span', { className: 'dshus-agent-task-subject', 'data-dshus-tip': task.subject }, task.subject || task.id),
          blocked && React.createElement('span', { className: 'dshus-agent-task-blocked' }, t('被依赖阻塞')),
          React.createElement('span', { className: 'dshus-muted dshus-agent-task-owner', 'data-dshus-tip': task.ownerName || task.ownerId }, t('负责人') + ': ' + (task.ownerName || task.ownerId || t('无负责人'))))
      }
      function memberRow(team, member) {
        var name = member.name || member.title || String(member.id || '').slice(0, 13)
        var depth = member.role === 'lead' ? 0 : Math.min(4, Math.max(1, Number(member.depth) || 1))
        var firstModel = Array.isArray(member.models) && member.models.length > 0 ? member.models[0] : ''
        var firstProv = Array.isArray(member.providers) && member.providers.length > 0 ? member.providers[0] : ''
        var canDrillLogs = typeof props.onOpenSessionLogs === 'function' && member.id && (member.calls || 0) > 0
        return React.createElement('div', {
          key: team.key + '|' + member.id,
          className: 'dshus-teams-member' + (depth > 0 ? ' dshus-agent-member-child' : ''),
          style: depth > 0 ? { '--dshus-tree-depth': String(depth) } : undefined,
        },
          React.createElement('div', { className: 'dshus-teams-member-head' },
            React.createElement('span', { className: 'dshus-teams-member-title' },
              depth > 0 && React.createElement('span', { className: 'dshus-agent-branch', 'aria-hidden': true }, '└'),
              firstModel ? React.createElement(ModelBrandIcon, { name: firstModel, provider: firstProv, size: 14 }) : null,
              React.createElement('span', { className: 'dshus-teams-member-name', 'data-dshus-tip': member.label || member.title || member.name }, name),
              React.createElement('span', { className: 'dshus-agent-role' + (member.role === 'lead' ? ' lead' : '') }, member.role === 'lead' ? t('主导') : t('队友'))),
            React.createElement('span', { className: 'dshus-teams-member-right' },
              teamCacheBadge(member),
              React.createElement('span', { className: 'dshus-muted' }, t('{count} 次请求', { count: fmtExact(member.calls) })),
              canDrillLogs && React.createElement('button', {
                type: 'button', className: 'dshus-teams-drill', 'data-dshus-tip': t('查看请求明细'),
                onClick: function () { props.onOpenSessionLogs(member.id, name) },
              }, t('明细') + ' ›'))),
          teamTokenBar(member, team.billed, t('成员用量占比')),
          React.createElement('div', { className: 'dshus-teams-member-meta' },
            React.createElement('span', null, t('计费 Token {tokens}', { tokens: fmt(member.billed) })),
            React.createElement('span', null, member.cost === null ? t('成本未知') : fmtCost(member.cost)),
            member.avgTps !== null && React.createElement('span', null, t('平均速度 {tps} Token/s', { tps: fmt(member.avgTps) })),
            member.avgTtftMs !== null && member.avgTtftMs !== undefined && React.createElement('span', null, t('平均首 Token {ms}', { ms: fmt(Math.round(member.avgTtftMs)) + ' ms' }))))
      }
      var statusOptions = [
        { key: 'all', label: t('全部') },
        { key: 'on', label: t('已开启') },
        { key: 'tasks', label: t('有待办') },
      ]
      return React.createElement('div', { className: 'dshus-module dshus-teams-module' },
        React.createElement('div', { className: 'dshus-logs-toolbar' },
          React.createElement('select', { className: 'dshus-field', value: range, 'aria-label': t('时间范围'), onChange: function (event) { setRange(event.currentTarget.value) } },
            React.createElement('option', { value: '7' }, t('近 7 天')),
            React.createElement('option', { value: '30' }, t('近 30 天')),
            React.createElement('option', { value: 'all' }, t('全部时间'))),
          React.createElement('input', {
            className: 'dshus-field dshus-teams-search', value: query, placeholder: t('搜索团队、成员或工作区'),
            onChange: function (event) { setQuery(event.currentTarget.value) },
            onKeyDown: function (event) { if (event.key === 'Enter') load(true) },
          }),
          React.createElement('div', { className: 'dshus-seg-group', role: 'group', 'aria-label': t('状态筛选') },
            statusOptions.map(function (opt) {
              return React.createElement('button', {
                key: opt.key, type: 'button',
                className: 'dshus-seg-btn' + (status === opt.key ? ' on' : ''),
                onClick: function () { setStatus(opt.key) },
              }, opt.label)
            })),
          React.createElement('button', {
            type: 'button', className: 'dshus-toggle-pill' + (activeOnly ? ' on' : ''),
            'aria-pressed': activeOnly, 'data-dshus-tip': t('仅显示时间窗内活跃团队'),
            onClick: function () { setActiveOnly(!activeOnly) },
          }, t('仅活跃')),
          wsFilter && React.createElement('span', { className: 'dshus-filter-chip' },
            React.createElement('span', { className: 'dshus-filter-chip-text', 'data-dshus-tip': wsFilter.cwd }, t('工作区筛选：{name}', { name: wsFilter.label || wsFilter.cwd })),
            typeof props.onClearWorkspaceFilter === 'function' && React.createElement('button', {
              type: 'button', className: 'dshus-filter-chip-x', 'aria-label': t('清除筛选'),
              onClick: function () { props.onClearWorkspaceFilter() },
            }, '×')),
          React.createElement('button', { type: 'button', className: 'dshus-icon-btn', 'data-dshus-tip': t('刷新'), onClick: function () { load(true) }, disabled: loading }, loading ? t('刷新中…') : '↻')),
        error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(error)),
        totals && React.createElement('div', { className: 'dshus-teams-summary' },
          metric(t('智能体团队'), fmtExact(totals.teamCount || 0), t('已开启') + ' ' + fmtExact(totals.modeOnCount || 0)),
          metric(t('待办 / 总任务'), fmtExact(totals.openTaskCount || 0) + ' / ' + fmtExact(totals.taskCount || 0)),
          metric(t('计费 Token'), fmt(totals.billed || 0)),
          metric(t('缓存命中率'), totalCacheRate === null ? '—' : (totalCacheRate * 100).toFixed(1) + '%'),
          metric(t('估算成本'), totals.cost === null ? t('成本未知') : fmtCost(totals.cost))),
        rows.length === 0 && !loading && React.createElement('div', { className: 'dshus-muted dshus-teams-empty' },
          React.createElement('div', null, hasActiveFilters ? t('无匹配的智能体团队') : t('暂无智能体团队数据')),
          !hasActiveFilters && React.createElement('div', { className: 'dshus-agent-hint' }, t('在模型菜单开启智能体团队协作后，这里会显示会话树的任务板与成员用量。'))),
        rows.map(function (team) {
          var shown = expanded[team.key] ? team.members : team.members.slice(0, 6)
          var counts = team.taskCounts || {}
          var allTasks = Array.isArray(team.tasks) ? team.tasks : []
          var isBoardOpen = boardOpen[team.key] !== false
          var activeTaskFilter = boardFilter[team.key] || 'all'
          var filteredTasks = activeTaskFilter === 'all' ? allTasks : allTasks.filter(function (tk) { return tk.status === activeTaskFilter })
          var showAllTasks = !!boardMore[team.key]
          var shownTasks = showAllTasks ? filteredTasks : filteredTasks.slice(0, 4)
          return React.createElement('section', { key: team.key, className: 'dshus-teams-card' },
            React.createElement('header', { className: 'dshus-teams-card-head' },
              React.createElement('div', { className: 'dshus-teams-card-id' },
                React.createElement('h3', null,
                  React.createElement('span', null, team.title || String(team.key || '').slice(0, 13)),
                  modeBadge(team.mode)),
                team.cwd && React.createElement('div', { className: 'dshus-muted dshus-teams-cwd', 'data-dshus-tip': team.cwd }, team.cwd)),
              React.createElement('div', { className: 'dshus-teams-card-meta' },
                React.createElement('span', null, t('{count} 个成员', { count: team.memberCount })),
                React.createElement('span', null, t('{count} 次请求', { count: fmtExact(team.calls) })),
                teamCacheBadge(team),
                React.createElement('strong', null, fmt(team.billed)),
                React.createElement('span', null, team.cost === null ? t('成本未知') : fmtCost(team.cost)))),
            teamModelPills(team.models, team.providers, 4),
            teamTokenBar(team, maxBilled, t('成员用量占比'), true),
            React.createElement('div', { className: 'dshus-agent-board' },
              React.createElement('div', { className: 'dshus-agent-board-head' },
                React.createElement('button', {
                  type: 'button', className: 'dshus-agent-board-toggle', 'aria-expanded': isBoardOpen,
                  'data-dshus-tip': isBoardOpen ? t('收起任务板') : t('展开任务板'),
                  onClick: function () { var next = Object.assign({}, boardOpen); next[team.key] = !isBoardOpen; setBoardOpen(next) },
                }, React.createElement('span', { className: 'dshus-dash-rank-chev' }, chevronDownIcon(13)), React.createElement('span', null, t('任务板'))),
                React.createElement('span', { className: 'dshus-muted' }, t('进行中') + ' ' + (counts.inProgress || 0) + ' · ' + t('待处理') + ' ' + (counts.pending || 0) + ' · ' + t('已完成') + ' ' + (counts.completed || 0)),
                isBoardOpen && allTasks.length > 0 && React.createElement('div', { className: 'dshus-agent-task-filters' },
                  [
                    { key: 'all', label: t('全部任务') },
                    { key: 'in-progress', label: t('进行中') },
                    { key: 'pending', label: t('待处理') },
                    { key: 'completed', label: t('已完成') },
                  ].map(function (tf) {
                    return React.createElement('button', {
                      key: tf.key, type: 'button',
                      className: 'dshus-agent-tfilter' + (activeTaskFilter === tf.key ? ' on' : ''),
                      onClick: function () { var next = Object.assign({}, boardFilter); next[team.key] = tf.key; setBoardFilter(next) },
                    }, tf.label)
                  }))),
              isBoardOpen && (shownTasks.length > 0
                ? React.createElement(React.Fragment, null,
                  shownTasks.map(taskRow),
                  filteredTasks.length > 4 && React.createElement('button', {
                    type: 'button', className: 'dshus-teams-more dshus-agent-more-tasks',
                    onClick: function () { var next = Object.assign({}, boardMore); next[team.key] = !showAllTasks; setBoardMore(next) },
                  }, showAllTasks ? t('收起任务') : t('展开其余 {count} 个任务', { count: filteredTasks.length - 4 })))
                : React.createElement('div', { className: 'dshus-muted dshus-agent-notasks' }, t('暂无任务')))),
            React.createElement('div', { className: 'dshus-agent-members-head' }, t('成员用量')),
            React.createElement('div', { className: 'dshus-teams-members' }, shown.map(function (member) { return memberRow(team, member) })),
            team.members.length > 6 && React.createElement('button', { type: 'button', className: 'dshus-teams-more', onClick: function () { var next = Object.assign({}, expanded); next[team.key] = !expanded[team.key]; setExpanded(next) } }, expanded[team.key] ? t('收起清单') : t('展开其余 {count} 个成员', { count: team.members.length - 6 })))
        }))
    }

/** Compact Agent Teams card for the sidebar dashboard dialog. Hidden entirely
 * when no teams exist so the quick view stays quiet for solo users. */
function DashboardAgentTeamsSection(props) {
      var api = props.api
      var live = props.live || {}
      var all = live.preset === 'all'
      var fromKey = all ? '' : dashboardDateValue(live.from)
      var toKey = all ? '' : dashboardDateValue(live.to)
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(false)
      var loading = loadingState[0], setLoading = loadingState[1]
      var expandedState = React.useState({})
      var expanded = expandedState[0], setExpanded = expandedState[1]
      var requestRef = React.useRef(0)
      function load() {
        var request = ++requestRef.current
        setLoading(true)
        api.agentTeams(all ? { days: 0 } : { from: fromKey, to: toKey })
          .then(function (body) { if (request !== requestRef.current) return; setData(body); setLoading(false) })
          .catch(function () { if (request !== requestRef.current) return; setLoading(false) })
      }
      React.useEffect(function () { if (props.open) load() }, [props.open, fromKey, toKey, all, props.tick])
      var rows = data && Array.isArray(data.rows) ? data.rows : []
      if (rows.length === 0) return null
      var totals = data.totals || {}
      return React.createElement('section', { className: 'dshus-dash-rank dshus-dash-teams dshus-dash-agent-teams' },
        React.createElement('div', { className: 'dshus-dash-logs-head' },
          React.createElement('h3', null, t('智能体团队')),
          React.createElement('span', { className: 'dshus-muted' }, t('已开启') + ' ' + fmtExact(totals.modeOnCount || 0) + ' · ' + t('任务') + ' ' + fmtExact(totals.taskCount || 0)),
          React.createElement('button', { type: 'button', className: 'dshus-icon-btn', 'data-dshus-tip': t('刷新'), 'aria-label': t('刷新'), onClick: load, disabled: loading }, loading ? t('刷新中…') : '↻')),
        React.createElement('div', { className: 'dshus-dash-teams-body' },
          rows.slice(0, 2).map(function (team) {
            var open = !!expanded[team.key]
            var counts = team.taskCounts || {}
            return React.createElement('div', { key: team.key, className: 'dshus-teams-card dshus-dash-team-card' },
              React.createElement('button', {
                type: 'button', className: 'dshus-dash-team-head', 'aria-expanded': open,
                onClick: function () { setExpanded(function (prev) { var next = Object.assign({}, prev); next[team.key] = !prev[team.key]; return next }) },
              },
                React.createElement('span', { className: 'dshus-dash-rank-chev' }, chevronDownIcon(14)),
                React.createElement('span', { className: 'dshus-dash-team-name', 'data-dshus-tip': team.title || team.key }, team.title || String(team.key || '').slice(0, 13)),
                React.createElement('span', { className: 'dshus-agent-badge' + (team.mode === 'on' ? ' on' : '') }, team.mode === 'on' ? t('已开启') : t('未开启')),
                React.createElement('span', { className: 'dshus-muted' }, t('进行中') + ' ' + (counts.inProgress || 0) + ' · ' + t('待处理') + ' ' + (counts.pending || 0)),
                teamCacheBadge(team),
                React.createElement('strong', null, fmt(team.billed))),
              teamModelPills(team.models, team.providers, 3, true),
              open && React.createElement('div', { className: 'dshus-teams-members' },
                team.members.slice(0, 4).map(function (member) {
                  var name = member.name || member.title || String(member.id || '').slice(0, 13)
                  var depth = member.role === 'lead' ? 0 : Math.min(3, Math.max(1, Number(member.depth) || 1))
                  var firstModel = Array.isArray(member.models) && member.models.length > 0 ? member.models[0] : ''
                  var firstProv = Array.isArray(member.providers) && member.providers.length > 0 ? member.providers[0] : ''
                  return React.createElement('div', {
                    key: member.id,
                    className: 'dshus-teams-member' + (depth > 0 ? ' dshus-agent-member-child' : ''),
                    style: depth > 0 ? { '--dshus-tree-depth': String(depth) } : undefined,
                  },
                    React.createElement('div', { className: 'dshus-teams-member-head' },
                      React.createElement('span', { className: 'dshus-teams-member-title' },
                        depth > 0 && React.createElement('span', { className: 'dshus-agent-branch', 'aria-hidden': true }, '└'),
                        firstModel ? React.createElement(ModelBrandIcon, { name: firstModel, provider: firstProv, size: 13 }) : null,
                        React.createElement('span', { className: 'dshus-teams-member-name' }, name),
                        React.createElement('span', { className: 'dshus-agent-role' + (member.role === 'lead' ? ' lead' : '') }, member.role === 'lead' ? t('主导') : t('队友'))),
                      React.createElement('span', { className: 'dshus-muted' }, t('计费 Token {tokens}', { tokens: fmt(member.billed) }))))
                })))
          })))
    }

function UsageStatsSection(props) {
      useLocaleRevision()
      var api = props.api
      var intl = props.intl
      var overviewExpandedState = React.useState(false)
      var overviewExpanded = overviewExpandedState[0]
      var setOverviewExpanded = overviewExpandedState[1]
      var modelState = React.useState('')
      var model = modelState[0]
      var setModel = modelState[1]

      var heatModeState = React.useState('daily')
      var heatMode = heatModeState[0]
      var setHeatMode = heatModeState[1]

      // Heatmap paging is owned here rather than inside Heatmap: the arrows sit
      // in the card header, so the header needs the page count and the current
      // range that only the heatmap layout math can compute. Heatmap publishes
      // them through onPageInfo and consumes the resulting index back.
      var heatNavState = React.useState({ mode: null, index: 0 })
      var heatNav = heatNavState[0]
      var setHeatNav = heatNavState[1]
      var heatInfoState = React.useState(null)
      var heatInfo = heatInfoState[0]
      var setHeatInfo = heatInfoState[1]
      // Stable identity (ref-backed) so the heatmap's reporting effect does not
      // re-fire on every render; the setter itself is already stable.
      var reportHeatInfoRef = React.useRef(null)
      if (reportHeatInfoRef.current === null) {
        reportHeatInfoRef.current = function (next) {
          setHeatInfo(function (previous) {
            if (previous && previous.page === next.page && previous.pageCount === next.pageCount &&
              previous.first === next.first && previous.last === next.last) return previous
            return next
          })
        }
      }
      var reportHeatInfo = reportHeatInfoRef.current
      // Paging resets whenever the mode changes, so a weekly page index can
      // never leak into the daily grid (their week counts differ).
      var stepHeatPage = function (delta) {
        setHeatNav(function (previous) {
          var base = previous.mode === heatMode ? previous.index : 0
          var next = base + delta
          if (heatInfo && (next < 0 || next > heatInfo.pageCount - 1)) return previous
          return { mode: heatMode, index: next }
        })
      }
      var heatPageIndex = heatNav.mode === heatMode ? heatNav.index : 0

      var trendPeriodState = React.useState('week')
      var trendPeriod = trendPeriodState[0]
      var setTrendPeriod = trendPeriodState[1]

      var tableExpandedState = React.useState(false)
      var tableExpanded = tableExpandedState[0]
      var setTableExpanded = tableExpandedState[1]

      // "按模型" view: merge the same model name across providers.
      var groupModelState = React.useState(true)
      var groupByModel = groupModelState[0]
      var setGroupByModel = groupModelState[1]

      var chartGroupState = React.useState(true)
      var chartGroupByModel = chartGroupState[0]
      var setChartGroupByModel = chartGroupState[1]

      var dataState = React.useState(null)
      var data = dataState[0]
      var setData = dataState[1]

      var loadingState = React.useState(false)
      var loading = loadingState[0]
      var setLoading = loadingState[1]

      var errorState = React.useState(null)
      var error = errorState[0]
      var setError = errorState[1]

      var staleState = React.useState(false)
      var stale = staleState[0]
      var setStale = staleState[1]

      var searchState = React.useState('')
      var searchQuery = searchState[0]
      var setSearchQuery = searchState[1]

      // Legend focus: the normalised model name pinned from the shared time-view
      // legend. It only re-weights the three charts visually — no request is
      // re-issued, so the view stays consistent with the legend's own merging.
      var focusState = React.useState('')
      var focusModel = focusState[0]
      var setFocusModel = focusState[1]

      var tabState = React.useState(props.initialTab || 'usage')
      var tab = tabState[0]
      var setTab = tabState[1]

      var controlState = React.useState({ settings: { autoQuota: false, intervalMinutes: 10, showModelDetails: false, showTokenSpeed: true, showModelDetection: true, showLogs: true, showCosts: true, showRules: true, advancedModelSelect: true, modelSeatColor: 'blue', customQueries: [] } })
      var control = controlState[0], setControl = controlState[1]
      // The controls body comes from the host and may lack its settings block:
      // a degraded endpoint or a proxy error page must degrade the page's
      // switches, not crash the whole settings section during render.
      var controlSettings = (control && control.settings) || {}
      var showModelDetection = controlSettings.showModelDetection === true
      var showLogs = controlSettings.showLogs !== false
      var showCosts = controlSettings.showCosts !== false
      var showRules = controlSettings.showRules !== false
      if (tab === 'detection' && !showModelDetection) tab = 'usage'
      if (tab === 'logs' && !showLogs) tab = 'usage'
      if (tab === 'costs' && !showCosts) tab = 'usage'
      if (tab === 'rules' && !showRules) tab = 'usage'
      var configActive = !props.cardViews || Object.keys(props.cardViews).some(function (view) { return props.cardViews[view] })
      var controlReadyState = React.useState(false)
      var controlReady = controlReadyState[0], setControlReady = controlReadyState[1]
      var controlErrorState = React.useState('')
      var controlError = controlErrorState[0], setControlError = controlErrorState[1]
      var quotaRevisionState = React.useState(0)
      var quotaRevision = quotaRevisionState[0], setQuotaRevision = quotaRevisionState[1]
      var detectionVisitedState = React.useState(props.initialTab === 'detection')
      var detectionVisited = detectionVisitedState[0], setDetectionVisited = detectionVisitedState[1]
      var quotaVisitedState = React.useState(props.initialTab === 'quota')
      var quotaVisited = quotaVisitedState[0], setQuotaVisited = quotaVisitedState[1]
      var logsVisitedState = React.useState(props.initialTab === 'logs')
      var logsVisited = logsVisitedState[0], setLogsVisited = logsVisitedState[1]
      var costsVisitedState = React.useState(props.initialTab === 'costs')
      var costsVisited = costsVisitedState[0], setCostsVisited = costsVisitedState[1]
      var rulesVisitedState = React.useState(props.initialTab === 'rules')
      var rulesVisited = rulesVisitedState[0], setRulesVisited = rulesVisitedState[1]
      var teamsVisitedState = React.useState(props.initialTab === 'teams')
      var teamsVisited = teamsVisitedState[0], setTeamsVisited = teamsVisitedState[1]
      var agentTeamsVisitedState = React.useState(props.initialTab === 'agent-teams')
      var agentTeamsVisited = agentTeamsVisitedState[0], setAgentTeamsVisited = agentTeamsVisitedState[1]
      var logsSessionState = React.useState(null)
      var logsSession = logsSessionState[0], setLogsSession = logsSessionState[1]
      var agentTeamsCwdState = React.useState(null)
      var agentTeamsCwd = agentTeamsCwdState[0], setAgentTeamsCwd = agentTeamsCwdState[1]
      var quickStartState = React.useState(false)
      var quickStartOpen = quickStartState[0], setQuickStartOpen = quickStartState[1]
      var quotaSnapshotsState = React.useState({})
      var quotaSnapshots = quotaSnapshotsState[0], setQuotaSnapshots = quotaSnapshotsState[1]
      var quotaLoadingState = React.useState(false)
      var quotaLoading = quotaLoadingState[0], setQuotaLoading = quotaLoadingState[1]
      var quotaErrorState = React.useState('')
      var quotaError = quotaErrorState[0], setQuotaError = quotaErrorState[1]

      function changeTab(next) {
        if (next === 'detection' && !showModelDetection) return
        if (next === 'logs' && !showLogs) return
        if (next === 'costs' && !showCosts) return
        if (next === 'rules' && !showRules) return
        if (next === tab) return
        // A short tab must not inherit the long usage page's scroll position.
        if (scrollPortRef.current) scrollPortRef.current.scrollTop = 0
        if (next === 'quota') setQuotaVisited(true)
        if (next === 'detection') setDetectionVisited(true)
        if (next === 'logs') setLogsVisited(true)
        if (next === 'costs') setCostsVisited(true)
        if (next === 'rules') setRulesVisited(true)
        if (next === 'teams') setTeamsVisited(true)
        if (next === 'agent-teams') setAgentTeamsVisited(true)
        if (next === 'usage') load()
        setTab(next)
      }
      function openSessionLogs(sessionId, label) {
        if (!sessionId || !showLogs) return
        setLogsSession({ id: sessionId, label: label || sessionId })
        changeTab('logs')
      }
      function openWorkspaceAgentTeams(cwd, label) {
        if (!cwd) return
        setAgentTeamsCwd({ cwd: cwd, label: label || cwd })
        changeTab('agent-teams')
      }
      function onTabKeyDown(event) {
        var names = ['usage']
        if (showLogs) names.push('logs')
        if (showCosts) names.push('costs')
        if (showRules) names.push('rules')
        names.push('teams')
        names.push('agent-teams')
        names.push('quota')
        if (showModelDetection) names.push('detection')
        names.push('control')
        var index = names.indexOf(tab)
        var next = event.key === 'ArrowRight' ? names[(index + 1) % names.length] : event.key === 'ArrowLeft' ? names[(index + names.length - 1) % names.length] : event.key === 'Home' ? 'usage' : event.key === 'End' ? names[names.length - 1] : null
        if (next === null) return
        event.preventDefault()
        changeTab(next)
        var tabs = event.currentTarget.parentElement.querySelectorAll('[role="tab"]')
        tabs[names.indexOf(next)].focus({ preventScroll: true })
      }

      var tz = LOCAL_TZ
      var requestRef = React.useRef(0)
      var retryTimerRef = React.useRef(null)
      var successfulQueryRef = React.useRef({ model: '' })
      var controlRequestRef = React.useRef(0)
      var controlWritesRef = React.useRef(0)
      var pageRef = React.useRef(null)
      var scrollPortRef = React.useRef(null)

      function load(opts) {
        var optModel = opts && opts.model !== undefined ? opts.model : model
        var fresh = opts && opts.fresh === true
        var request = ++requestRef.current
        var attempt = 0
        if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current)
        retryTimerRef.current = null
        function pull(isFresh) {
          attempt++
          setLoading(true)
          setError(null)
          api.stats({ days: 0, model: optModel, fresh: isFresh })
            .then(function (body) {
              if (request !== requestRef.current) return
              setData(body)
              successfulQueryRef.current = { model: optModel }
              setLoading(false)
              setStale(!!body.stale)
              if (body.stale && attempt < 40) retryTimerRef.current = setTimeout(function () { pull(false) }, 2500)
            })
            .catch(function (err) {
              if (request !== requestRef.current) return
              setError(String(err && err.message || err))
              setLoading(false)
              setStale(true)
              setModel(successfulQueryRef.current.model)
            })
        }
        pull(fresh)
      }

      React.useEffect(function () {
        if (props.embedded) return
        load({ model: model })
        return function () {
          requestRef.current++
          if (retryTimerRef.current !== null) clearTimeout(retryTimerRef.current)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      function loadControls() {
        if (controlWritesRef.current > 0) return
        var request = ++controlRequestRef.current
        setControlError('')
        api.controls().then(function (body) {
          if (request === controlRequestRef.current) acceptControls(body)
        }).catch(function (err) {
          if (request === controlRequestRef.current) { setControlError(String(err.message || err)); setControlReady(false) }
        })
      }
      React.useEffect(function () {
        if (!configActive) return
        loadControls()
        return function () { controlRequestRef.current++ }
      }, [configActive])
      React.useEffect(function () {
        var page = pageRef.current
        if (!page) return
        var port = page.parentElement
        while (port && !/(auto|scroll)/.test(window.getComputedStyle(port).overflowY)) port = port.parentElement
        if (!port) return
        scrollPortRef.current = port
        var previous = port.style.scrollbarGutter
        port.style.scrollbarGutter = 'stable'
        return function () {
          if (port.style.scrollbarGutter === 'stable') port.style.scrollbarGutter = previous
          scrollPortRef.current = null
        }
      }, [])
      React.useEffect(function () {
        if (!configActive || tab === 'usage' || typeof setInterval !== 'function') return
        var timer = setInterval(loadControls, 30000)
        return function () { clearInterval(timer) }
      }, [tab, configActive])
      var appearance = useUiAppearance()
      React.useEffect(function () {
        var applyTab = function (nextTab) {
          if (!nextTab) return
          if (nextTab === 'quota') setQuotaVisited(true)
          setTab(nextTab)
        }
        if (pendingSettingsTab) {
          var target = pendingSettingsTab
          pendingSettingsTab = null
          applyTab(target)
        }
        settingsTabListeners.add(applyTab)
        return function () { settingsTabListeners.delete(applyTab) }
      }, [])
      function acceptControls(body) {
        setControl(body); syncModelFeaturesFromControls(body); setControlReady(true)
        if (body.settings?.showModelDetection !== true) { setTab(function (previous) { return previous === 'detection' ? 'usage' : previous }); setDetectionVisited(false) }
        if (body.settings?.showLogs === false) { setTab(function (previous) { return previous === 'logs' ? 'usage' : previous }); setLogsVisited(false) }
        if (body.settings?.showCosts === false) { setTab(function (previous) { return previous === 'costs' ? 'usage' : previous }); setCostsVisited(false) }
        if (body.settings?.showRules === false) { setTab(function (previous) { return previous === 'rules' ? 'usage' : previous }); setRulesVisited(false) }
      }
      function saveControls(patch) {
        var request = ++controlRequestRef.current
        controlWritesRef.current++
        setControlError('')
        return api.controls(patch).then(function (body) {
          if (request === controlRequestRef.current) acceptControls(body)
          if (patch.action === 'save-query' || patch.action === 'remove-query') setQuotaRevision(function (value) { return value + 1 })
          return body
        }).finally(function () { controlWritesRef.current-- })
      }
      function refreshQuotas() {
        setQuotaLoading(true)
        setQuotaError('')
        Promise.allSettled([api.providerQuotas({ fresh: true }), api.accountQuotas({ fresh: true })]).then(function (results) {
          if (results.some(function (result) { return result.status === 'rejected' || quotaFailed(result.value) || result.value.refreshErrors && result.value.refreshErrors.length })) setQuotaError('部分配额未能更新，请稍后刷新重试。')
          setQuotaSnapshots(function (previous) {
            var next = Object.assign({}, previous)
            ;['providers', 'accounts'].forEach(function (key, index) { if (results[index].status === 'fulfilled' && !quotaFailed(results[index].value)) next[key] = results[index].value })
            return next
          })
          setQuotaLoading(false)
        }).catch(function (err) { setQuotaLoading(false); setQuotaError(String(err.message || err)) })
      }

      var changeModel = function (m) {
        setModel(m)
        load({ model: m })
      }
      var refresh = function () {
        load({ model: model, fresh: true })
      }

      var controlsBody = React.createElement(ControlsPanel, { api: api, control: control, ready: controlReady, error: controlError, onReload: loadControls, onSave: saveControls })
      if (props.embedded) return controlsBody

      var totals = data && data.totals
      var byModel = data ? data.byModel : []
      var displayedModel = data && Object.prototype.hasOwnProperty.call(data, 'model') ? (data.model || '') : model
      var dayMap = new Map()
      var dayModelMap = new Map()
      if (data) {
        for (var i = 0; i < data.byDay.length; i++) dayMap.set(data.byDay[i].date, data.byDay[i])
        for (var j = 0; j < (data.byDayModels || []).length; j++) dayModelMap.set(data.byDayModels[j].date, data.byDayModels[j].models)
      }
      // A running host can still serve the previous response shape until it
      // reloads. For that version, subtract adjacent cumulative model ranges
      // on hover to recover the exact per-day breakdown without a full rescan.
      var loadDayModels = data && !Array.isArray(data.byDayModels) ? function (date) {
        var today = new Date(Date.now() - tz * 60000).toISOString().slice(0, 10)
        var span = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400000) + 1
        if (!(span >= 1 && span <= 3650)) return Promise.resolve([])
        return Promise.all([
          api.stats({ days: span, model: displayedModel }),
          span > 1 ? api.stats({ days: span - 1, model: displayedModel }) : Promise.resolve({ byModel: [] }),
        ]).then(function (results) {
          var later = new Map()
          var models = []
          for (var li = 0; li < (results[1].byModel || []).length; li++) later.set(results[1].byModel[li].key, results[1].byModel[li])
          for (var mi = 0; mi < (results[0].byModel || []).length; mi++) {
            var current = results[0].byModel[mi]
            var following = later.get(current.key)
            var billed = Math.max(0, (current.billed || 0) - (following && following.billed || 0))
            var calls = Math.max(0, (current.calls || 0) - (following && following.calls || 0))
            if (billed > 0 || calls > 0) models.push({ key: current.key, provider: current.provider, model: current.model, billed: billed, calls: calls })
          }
          models.sort(function (a, b) { return b.billed - a.billed })
          return models
        })
      } : null
      // Fixed colour per model, persisted in localStorage: the first time a
      // model is seen it is assigned the next unused colour from a
      // golden-angle palette and keeps it forever — never tied to the usage
      // ranking, so the most-used model is not always the same colour. The
      // donut and the 24-hour bars agree because they share this map.
      var STORAGE_KEY = 'dshus.modelColors.v1'
      var modelColor = {}
      try {
        var storedColors = window.localStorage.getItem(STORAGE_KEY)
        if (storedColors) {
          var parsedColors = JSON.parse(storedColors)
          if (parsedColors && typeof parsedColors === 'object') {
            for (var pk in parsedColors) modelColor[pk] = parsedColors[pk]
          }
        }
      } catch (e) { /* storage unavailable — fall back to ephemeral colours */ }
      var usedColors = {}
      for (var uk in modelColor) usedColors[modelColor[uk]] = true
      for (var ci = 0; ci < byModel.length; ci++) {
        var key = byModel[ci].key
        if (modelColor[key]) continue
        var hue = 0
        for (var hc = 0; hc < 360; hc++) {
          hue = Math.round((hc * 137.508) % 360)
          if (!usedColors['hsl(' + hue + ', 70%, 55%)']) break
        }
        modelColor[key] = 'hsl(' + hue + ', 70%, 55%)'
        usedColors[modelColor[key]] = true
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(modelColor))
      } catch (e) { /* ignore quota / private-mode errors */ }
      modelColor['__rest__'] = '#94a3b8'
      modelColor['__all__'] = 'var(--dsw-alias-brand-primary, #3b82f6)'
      var colorOf = function (key) { return modelColor[key] || '#94a3b8' }
      // "按模型" view: fold the provider/model entries into one entry per
      // model name (provider ignored), sorted by usage. The merge key is the
      // model display name's basename (after last '/') lowercased, so
      // "GLM-4.7" vs "glm-4.7" and "stealth/ox-alpha" vs "OX-ALPHA" land in
      // one bucket; the displayed name keeps the casing of the variant that
      // carries the most usage (ties keep the first-seen spelling).
      var normModelKey = sharedNormModelKey
      // Display name for a merged group: the basename of the winning
      // variant (text after the last '/', original casing). Model ids on
      // OpenRouter-style gateways carry a namespace prefix ("z-ai/glm-
      // 5.3-flash" on cline-gw); showing the full id in the merged view
      // makes the group look like a provider leaked in ("z-ai/…"), so the
      // merged label always drops the prefix — the same rule the merge key
      // (normModelKey) already uses, only case-preserving.
      var modelDisplayName = sharedModelDisplayName
      var donutModels = byModel
      if (groupByModel && byModel.length > 0) {
        var mergedMap = {}
        var mergedOrder = []
        for (var gmI = 0; gmI < byModel.length; gmI++) {
          var gmItem = byModel[gmI]
          var gmName = gmItem.model || gmItem.key
          var gmKey = normModelKey(gmName)
          var gmCur = mergedMap[gmKey]
          var canonical = gmKey === 'glm-5.3-flash' ? 'glm-5.3-flash' : null
          if (gmCur === undefined) {
            gmCur = { key: 'by-model:' + gmKey, provider: '', providers: [gmItem.provider || ''], model: canonical || modelDisplayName(gmName), lastTime: gmItem.lastTime || 0, billed: gmItem.billed || 0, _topBilled: gmItem.billed || 0 }
            mergedMap[gmKey] = gmCur
            mergedOrder.push(gmCur)
          } else {
            gmCur.billed += gmItem.billed || 0
            if (gmCur.providers.indexOf(gmItem.provider || '') === -1) gmCur.providers.push(gmItem.provider || '')
            if ((gmItem.lastTime || 0) > gmCur.lastTime) gmCur.lastTime = gmItem.lastTime || 0
            if (canonical === null && (gmItem.billed || 0) > (gmCur._topBilled || 0)) {
              gmCur.model = modelDisplayName(gmName)
              gmCur._topBilled = gmItem.billed || 0
            } else if ((gmItem.billed || 0) > (gmCur._topBilled || 0)) {
              gmCur._topBilled = gmItem.billed || 0
            }
          }
        }
        mergedOrder.sort(function (a, b) { return b.billed - a.billed })
        donutModels = mergedOrder
      }
      // Merged "by-model:*" keys have no persisted colour — give them a stable
      // palette colour by current rank; everything else keeps its own colour.
      var donutColorFor = function (key) {
        if (groupByModel && key.indexOf('by-model:') === 0) {
          return sharedModelColor(key.slice('by-model:'.length))
        }
        return colorOf(key)
      }
      // Per-model hour breakdown for the stacked 24h bars. Older hosts (before
      // this feature) do not serve byHourModels: fall back to the aggregated
      // byHour series as a single "全部" segment so the chart still renders.
      var hourModels = []
      if (data) {
        if (data.byHourModels && data.byHourModels.length > 0) {
          hourModels = data.byHourModels
        } else {
          hourModels = data.byHour.map(function (h) {
            return { hour: h.hour, models: [{ key: '__all__', provider: '', model: t('全部'), billed: h.billed }] }
          })
        }
        // The chart has its own grouping control, independent of the donut.
        // When "按模型" is on, fold hourModels by the same basename
        // lowercased key so case variants like "stealth/ox-alpha" vs
        // "STEALTH/OX-ALPHA" share one stack segment per hour, consistent
        // with the donut.
        if (chartGroupByModel && hourModels.length > 0) {
          var mergedHourModels = []
          for (var hi = 0; hi < hourModels.length; hi++) {
            var hm = hourModels[hi]
            var ms = hm.models || []
            // Do not reuse a single raw provider/model segment here. Even a
            // one-segment hour must pass through the merged-model projection
            // so its provider is cleared and namespaced model ids are reduced
            // to the same display name used by the donut.
            if (ms.length === 0) { mergedHourModels.push(hm); continue }
            var hMap = {}
            var hOrder = []
            for (var mi = 0; mi < ms.length; mi++) {
              var mm = ms[mi]
              var mmName = mm.model || mm.key
              var mmKey = normModelKey(mmName)
              var canonicalH = mmKey === 'glm-5.3-flash' ? 'glm-5.3-flash' : null
              var cur = hMap[mmKey]
              if (cur === undefined) {
                cur = { key: 'by-model:' + mmKey, provider: '', model: canonicalH || modelDisplayName(mm.model), billed: mm.billed || 0, _topBilled: mm.billed || 0 }
                hMap[mmKey] = cur
                hOrder.push(cur)
              } else {
                cur.billed += mm.billed || 0
                if (canonicalH === null && (mm.billed || 0) > (cur._topBilled || 0)) { cur.model = modelDisplayName(mmName); cur._topBilled = mm.billed || 0 }
                else if ((mm.billed || 0) > (cur._topBilled || 0)) cur._topBilled = mm.billed || 0
              }
            }
            mergedHourModels.push({ hour: hm.hour, models: hOrder })
          }
          hourModels = mergedHourModels
        }
      }
      // Every time view colours a model by its name, so the three charts and the
      // shared legend can never disagree. Only the synthetic "__all__" /
      // "__rest__" rows keep their own semantic colour.
      var chartColorFor = function (key, model) {
        if (key === '__all__' || key === '__rest__') return colorOf(key)
        if (key.indexOf('by-model:') === 0) return sharedModelColor(key.slice('by-model:'.length))
        return model ? sharedModelColor(model) : colorOf(key)
      }
      // Legend shared by the three time views: one entry per model name, taken
      // from the all-history breakdown and coloured by the same resolver.
      var TIME_LEGEND_LIMIT = 6
      var legendModels = []
      if (data) {
        var legendIndex = Object.create(null)
        for (var lgi = 0; lgi < byModel.length; lgi++) {
          var lgItem = byModel[lgi]
          var lgKey = normModelKey(lgItem.model || lgItem.key)
          var lgBilled = lgItem.billed || 0
          if (legendIndex[lgKey] === undefined) {
            legendIndex[lgKey] = legendModels.length
            legendModels.push({ key: lgKey, name: modelDisplayName(lgItem.model || lgItem.key), billed: lgBilled })
          } else {
            legendModels[legendIndex[lgKey]].billed += lgBilled
          }
        }
        legendModels.sort(function (a, b) { return b.billed - a.billed })
      }

      var tools = React.createElement('div', { className: 'dshus-tools' },
        tab === 'usage' && refreshIconButton(refresh, loading, t('刷新用量统计'), false),
        tab === 'quota' && refreshIconButton(refreshQuotas, quotaLoading, t('刷新全部配额'), false),
        React.createElement('button', { id: 'dshus-quickstart-button', type: 'button', className: 'dshus-btn', onClick: function () { setQuickStartOpen(true) } }, t('快速上手')),
        React.createElement('a', { className: 'dshus-btn dshus-icon-btn', href: 'https://github.com/Jockjrop/dsh-usage-stats/issues', target: '_blank', rel: 'noopener noreferrer', 'data-dshus-tip': t('问题反馈'), 'aria-label': t('问题反馈') },
          React.createElement('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
            React.createElement('path', { d: 'M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z' }))),
      )

      var cards
      if (totals) {
        var overview = data.overview || {
          todayBilled: (data.byHour || []).reduce(function (sum, h) { return sum + (h.billed || 0) }, 0),
          usedDays: (data.byDay || []).filter(function (d) { return d.calls > 0 }).length,
          totalBilled: totals.billed,
        }
        var favorite = overview.recentModel
        var todayBilled = Number(overview.todayBilled != null ? overview.todayBilled : (data.byHour || []).reduce(function (sum, h) { return sum + (h.billed || 0) }, 0)) || 0
        var peakDaily = Number(overview.peakDailyBilled) || 0
        // Dates are tz-local (the same keys byDay carries), so the mini trend
        // ends on the user's "today" rather than on the UTC day.
        var todayOrdinal = Date.parse(new Date(Date.now() - tz * 60000).toISOString().slice(0, 10) + 'T00:00:00Z') / 86400000
        var yesterdayBucket = dayMap.get(new Date((todayOrdinal - 1) * 86400000).toISOString().slice(0, 10))
        var yesterdayBilled = yesterdayBucket ? yesterdayBucket.billed || 0 : 0
        var deltaPct = yesterdayBilled > 0 ? Math.round((todayBilled - yesterdayBilled) / yesterdayBilled * 100) : null
        var deltaText = deltaPct === null ? '' : t('较昨日 {delta}', { delta: (deltaPct > 0 ? '+' : '') + deltaPct + '%' })
        var heroSub = overview.peakDay && peakDaily > 0
          ? t('历史单日峰值 {peak} · 今日占 {pct}', { peak: fmt(peakDaily), pct: Math.round(todayBilled / peakDaily * 100) + '%' })
          : t('仅本地')
        var heroTip = fmtExact(todayBilled) + (overview.peakDay && peakDaily > 0 ? ' · ' + overview.peakDay + ' ' + fmtExact(peakDaily) : '')
        // 14-day mini trend under the headline number: zero-filled so a quiet day
        // still occupies its slot and the shape stays honest.
        var sparkValues = []
        for (var si = 13; si >= 0; si--) {
          var sparkBucket = dayMap.get(new Date((todayOrdinal - si) * 86400000).toISOString().slice(0, 10))
          sparkValues.push(sparkBucket ? sparkBucket.billed || 0 : 0)
        }
        var sparkMax = 0
        for (var smi = 0; smi < sparkValues.length; smi++) if (sparkValues[smi] > sparkMax) sparkMax = sparkValues[smi]
        var sparkPoints = sparkValues.map(function (value, index) {
          return [4 + index * (192 / (sparkValues.length - 1)), 58 - (sparkMax > 0 ? (value / sparkMax) * 50 : 0)]
        })
        var sparkLine = sparkPoints.map(function (point) { return point.join(',') }).join(' ')
        var sparkLast = sparkPoints[sparkPoints.length - 1]
        var sparkEl = React.createElement('svg', { className: 'dshus-spark', viewBox: '0 0 200 64', preserveAspectRatio: 'none', 'aria-hidden': true },
          React.createElement('defs', null,
            React.createElement('linearGradient', { id: 'dshus-spark-fill', x1: 0, y1: 0, x2: 0, y2: 1 },
              React.createElement('stop', { offset: 0, stopColor: 'var(--dshus-accent, #4f8bff)', stopOpacity: 0.34 }),
              React.createElement('stop', { offset: 1, stopColor: 'var(--dshus-accent, #4f8bff)', stopOpacity: 0 }),
            ),
          ),
          React.createElement('polygon', { points: '4,60 ' + sparkLine + ' 196,60', fill: 'url(#dshus-spark-fill)' }),
          React.createElement('polyline', { points: sparkLine, fill: 'none', style: { stroke: 'var(--dshus-accent, #4f8bff)' }, strokeWidth: 2, vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round' }),
          React.createElement('circle', { cx: sparkLast[0], cy: sparkLast[1], r: 3.5, style: { fill: 'var(--dshus-accent, #4f8bff)' }, strokeWidth: 1.5 }),
        )
        var bentoItems = [
          {
            key: 'days',
            label: t('使用天数'),
            value: fmtExact(overview.usedDays || 0),
            sub: (overview.currentStreak || overview.longestStreak)
              ? t('连续 {current} 天 · 最长 {longest} 天', { current: overview.currentStreak || 0, longest: overview.longestStreak || 0 })
              : t('仅本地'),
            tip: fmtExact(overview.usedDays || 0),
          },
          {
            key: 'total',
            label: t('累计tokens数'),
            value: fmt(overview.totalBilled != null ? overview.totalBilled : totals.billed),
            sub: t('仅本地'),
            tip: fmtExact(overview.totalBilled != null ? overview.totalBilled : totals.billed),
          },
          {
            key: 'cache',
            label: t('缓存命中率'),
            value: Number.isFinite(overview.cacheHitRate) ? (overview.cacheHitRate * 100).toFixed(1) + '%' : '—',
            sub: t('仅本地'),
            tip: t('缓存读取占全部输入的比例'),
          },
          {
            key: 'task',
            label: t('最长任务时长'),
            value: fmtTaskDuration(overview.longestTaskMs),
            sub: t('单轮完整耗时'),
            tip: t('有完整起止记录的已结束单轮任务，包含工具调用和等待。'),
          },
          {
            key: 'favorite',
            label: t('最近常使用模型'),
            value: favorite ? React.createElement(React.Fragment, null,
              React.createElement(ModelBrandIcon, { name: favorite.model, size: 16 }),
              React.createElement('span', null, favorite.model)) : '—',
            sub: favorite ? t('近 7 天调用 {calls} 次', { calls: fmtExact(favorite.calls) }) : t('暂无数据'),
            tip: favorite ? t('近 7 天调用 {calls} 次 · {providers}', { calls: fmtExact(favorite.calls), providers: (favorite.providers || []).join(' · ') }) : t('暂无数据'),
            cls: 'dshus-favorite-model',
          },
        ]
        cards = React.createElement('div', { className: 'dshus-overview', role: 'group', 'aria-label': t('概览指标') },
          React.createElement('div', { className: 'dshus-overview-hero' },
            React.createElement('div', { className: 'dshus-hero-main' },
              React.createElement('div', { className: 'dshus-bento-k' }, t('今日tokens数')),
              React.createElement('div', { className: 'dshus-hero-v', 'data-dshus-tip': heroTip },
                fmt(todayBilled),
                deltaText ? React.createElement('small', null, deltaText) : null,
              ),
              React.createElement('div', { className: 'dshus-bento-sub' }, heroSub),
            ),
            sparkEl,
          ),
          React.createElement('div', { className: 'dshus-spark-cap' },
            React.createElement('span', null, t('14 天前')),
            React.createElement('span', null, t('今日')),
          ),
          React.createElement('div', { className: 'dshus-bento-grid dshus-sec-row' }, bentoItems.map(function (item) {
            return React.createElement('div', { key: item.key, className: 'dshus-bento-card' },
              React.createElement('div', { className: 'dshus-bento-k' }, item.label),
              React.createElement('div', { className: 'dshus-bento-v' + (item.cls ? ' ' + item.cls : ''), 'data-dshus-tip': item.tip }, item.value),
              React.createElement('div', { className: 'dshus-bento-sub' }, item.sub),
            )
          })),
        )
      } else {
        cards = loading ? React.createElement(UsageSkeleton, { rows: 5 }) : React.createElement(EmptyState, { text: t('暂无数据'), hint: t('发起一次对话后，这里会显示每小时用量') })
      }

      // Filter models for the breakdown table
      var filterText = searchQuery.trim().toLowerCase()
      var tableModels = donutModels.filter(function (m) {
        if (!filterText) return true
        var name = (m.model || m.key || '').toLowerCase()
        var prov = ((m.provider || '') + ' ' + (m.providers || []).join(' ')).toLowerCase()
        return name.indexOf(filterText) !== -1 || prov.indexOf(filterText) !== -1
      })

      // Show only the top model until the list is expanded or searched.
      var tableVisibleModels = (!filterText && !tableExpanded) ? tableModels.slice(0, 1) : tableModels

      // Breakdown table element
      var totalDonutBilled = 0
      for (var tdi = 0; tdi < donutModels.length; tdi++) totalDonutBilled += donutModels[tdi].billed || 0

      var tableRows = tableVisibleModels.map(function (m, idx) {
        var pct = totalDonutBilled > 0 ? ((m.billed || 0) / totalDonutBilled) * 100 : 0
        var mColor = donutColorFor(m.key)
        var label = m.provider ? m.provider + ' · ' + m.model : m.model
        var isRest = m.key === '__rest__'
        return React.createElement('tr', { key: m.key || idx },
          React.createElement('td', null,
            React.createElement('div', { className: 'dshus-table-model-cell' },
              React.createElement('span', { className: 'dshus-donut-dot', style: { background: mColor } }),
              !isRest ? React.createElement(ModelBrandIcon, { name: m.model, provider: m.provider, size: 14 }) : null,
              React.createElement('span', null, label),
            ),
          ),
          React.createElement('td', { 'data-dshus-tip': fmtExact(m.billed || 0), className: 'dshus-table-num-strong' }, fmt(m.billed || 0)),
          React.createElement('td', { className: 'dshus-table-share' },
            React.createElement('div', { className: 'dshus-table-share-row' },
              React.createElement('span', { className: 'dshus-table-share-pct' }, formatPct(pct)),
              React.createElement('div', { className: 'dshus-table-bar-bg' },
                React.createElement('div', { className: 'dshus-table-bar-fill', style: { width: Math.min(100, Math.max(1, pct)) + '%', background: mColor } }),
              ),
            ),
          ),
          React.createElement('td', { className: 'dshus-table-time', 'data-dshus-tip': m.lastTime ? fmtInTz(m.lastTime, tz) : undefined },
            m.lastTime ? fmtRelative(m.lastTime, tz) : (isRest ? '—' : t('近期调用')),
          ),
        )
      })

      return React.createElement('div', { className: 'dshus-page' + (props.embedded ? ' dshus-plugin-controls' : ''), ref: pageRef, 'data-dshus-theme': appearance.theme, 'data-dshus-accent': appearance.accent, 'data-plugin-controls': props.embedded ? 'usage-stats' : undefined },
        React.createElement('div', { className: 'dshus-toolbar' },
        !props.embedded && React.createElement('div', { className: 'dshus-head' },
          React.createElement('div', { className: 'dshus-brand' },
            React.createElement('span', { className: 'dshus-brand-icon', 'aria-hidden': 'true' }),
            React.createElement('h2', { className: 'dshus-title' }, t('用量统计')),
            React.createElement('a', { className: 'dshus-brand-meta dshus-brand-link', href: 'https://github.com/Jockjrop/dsh-usage-stats', target: '_blank', rel: 'noopener noreferrer', 'data-dshus-tip': t('在 GitHub 查看 dsh-usage-stats') }, 'dsh-usage-stats'),
            PLUGIN_VERSION !== '__DSH_USAGE_STATS_VERSION__' && React.createElement('span', { className: 'dshus-brand-meta' }, 'v' + PLUGIN_VERSION),
          ),
          tools,
        ),
        React.createElement('div', { className: 'dshus-tabs', role: 'tablist', 'aria-label': t('用量统计页面') },
          React.createElement('button', { id: 'dshus-tab-usage', type: 'button', role: 'tab', 'aria-selected': tab === 'usage', 'aria-controls': 'dshus-usage-panel', tabIndex: tab === 'usage' ? 0 : -1, className: 'dshus-tab' + (tab === 'usage' ? ' on' : ''), onClick: function () { changeTab('usage') }, onKeyDown: onTabKeyDown }, t('用量')),
          showLogs && React.createElement('button', { id: 'dshus-tab-logs', type: 'button', role: 'tab', 'aria-selected': tab === 'logs', 'aria-controls': 'dshus-logs-panel', tabIndex: tab === 'logs' ? 0 : -1, className: 'dshus-tab' + (tab === 'logs' ? ' on' : ''), onClick: function () { changeTab('logs') }, onKeyDown: onTabKeyDown }, t('日志')),
          showCosts && React.createElement('button', { id: 'dshus-tab-costs', type: 'button', role: 'tab', 'aria-selected': tab === 'costs', 'aria-controls': 'dshus-costs-panel', tabIndex: tab === 'costs' ? 0 : -1, className: 'dshus-tab' + (tab === 'costs' ? ' on' : ''), onClick: function () { changeTab('costs') }, onKeyDown: onTabKeyDown }, t('成本')),
          showRules && React.createElement('button', { id: 'dshus-tab-rules', type: 'button', role: 'tab', 'aria-selected': tab === 'rules', 'aria-controls': 'dshus-rules-panel', tabIndex: tab === 'rules' ? 0 : -1, className: 'dshus-tab' + (tab === 'rules' ? ' on' : ''), onClick: function () { changeTab('rules') }, onKeyDown: onTabKeyDown }, t('规则')),
          React.createElement('button', { id: 'dshus-tab-teams', type: 'button', role: 'tab', 'aria-selected': tab === 'teams', 'aria-controls': 'dshus-teams-panel', tabIndex: tab === 'teams' ? 0 : -1, className: 'dshus-tab' + (tab === 'teams' ? ' on' : ''), onClick: function () { changeTab('teams') }, onKeyDown: onTabKeyDown }, t('工作区用量')),
          React.createElement('button', { id: 'dshus-tab-agent-teams', type: 'button', role: 'tab', 'aria-selected': tab === 'agent-teams', 'aria-controls': 'dshus-agent-teams-panel', tabIndex: tab === 'agent-teams' ? 0 : -1, className: 'dshus-tab' + (tab === 'agent-teams' ? ' on' : ''), onClick: function () { changeTab('agent-teams') }, onKeyDown: onTabKeyDown }, t('智能体团队')),
          React.createElement('button', { id: 'dshus-tab-quota', type: 'button', role: 'tab', 'aria-selected': tab === 'quota', 'aria-controls': 'dshus-quota-panel', tabIndex: tab === 'quota' ? 0 : -1, className: 'dshus-tab' + (tab === 'quota' ? ' on' : ''), onClick: function () { changeTab('quota') }, onKeyDown: onTabKeyDown }, t('配额')),
          showModelDetection && React.createElement('button', { id: 'dshus-tab-detection', type: 'button', role: 'tab', 'aria-selected': tab === 'detection', 'aria-controls': 'dshus-detection-panel', tabIndex: tab === 'detection' ? 0 : -1, className: 'dshus-tab' + (tab === 'detection' ? ' on' : ''), onClick: function () { changeTab('detection') }, onKeyDown: onTabKeyDown }, t('检测')),
          React.createElement('button', { id: 'dshus-tab-control', type: 'button', role: 'tab', 'aria-selected': tab === 'control', 'aria-controls': 'dshus-control-panel', tabIndex: tab === 'control' ? 0 : -1, className: 'dshus-tab' + (tab === 'control' ? ' on' : ''), onClick: function () { changeTab('control') }, onKeyDown: onTabKeyDown }, t('控制')),
        ),
        ),
        // The size container wraps only the panels, so the sticky header above it
        // is not inside a containment context.
        React.createElement('div', { className: 'dshus-panels' },
        tab === 'usage' && React.createElement('div', { id: 'dshus-usage-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-usage', tabIndex: 0 },
          error !== null && React.createElement('div', { className: 'dshus-error' }, uiError(error)),
          data && data.detectionUsageWarning && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(data.detectionUsageWarning)),
          stale && data && data.partial && React.createElement('div', { className: 'dshus-error' }, t('部分会话读取失败')),
          stale && data && !data.partial && React.createElement('div', { className: 'dshus-muted', role: 'status' }, t('后台同步中，当前显示上次数据。')),
          displayedModel && React.createElement('div', { className: 'dshus-control-actions', role: 'status' },
            React.createElement('span', null, t('当前模型筛选：{model}', { model: displayedModel })),
            React.createElement('button', { type: 'button', className: 'dshus-btn', onClick: function () { changeModel('') } }, t('清除筛选'))),

        /* Area 1: 概览指标 — directly visible 3x2 left-aligned Bento grid */
        React.createElement('div', { className: 'dshus-module' },
          React.createElement('h3', null, t('概览指标')),
          totals ? (function () {
            var ov = data.overview || {}
            var todayVal = Number(ov.todayBilled != null ? ov.todayBilled : (data.byHour || []).reduce(function (sum, h) { return sum + (h.billed || 0) }, 0)) || 0
            var peakVal = Number(ov.peakDailyBilled) || 0
            var totalVal = ov.totalBilled != null ? ov.totalBilled : totals.billed
            var vialPct = peakVal > 0 ? Math.min(100, (todayVal / peakVal) * 100) : (Number.isFinite(ov.cacheHitRate) ? ov.cacheHitRate * 100 : (todayVal > 0 ? 50 : 0))
            var vialCaption = peakVal > 0 ? t('今日 / 峰值') : (Number.isFinite(ov.cacheHitRate) ? t('缓存水位') : t('今日水位'))
            var vialTone = peakVal > 0 ? (vialPct >= 80 ? 'high' : 'mid') : 'healthy'
            var vialTip = peakVal > 0
              ? t('今日用量占历史单日峰值比例（{today} / {peak}）· 点击轻晃液面', { today: fmt(todayVal), peak: fmt(peakVal) })
              : t('今日用量活跃水位 · 点击轻晃液面')
            return React.createElement(React.Fragment, null,
              cards,
              // One strip carries the trend indicators: the vial leads, the
              // insights sit inline in the same surface, and the metaphor
              // sentence drops to muted sub-copy under them.
              React.createElement('div', { className: 'dshus-overview-strip' },
                React.createElement(OpticalVial, {
                  pct: vialPct,
                  tone: vialTone,
                  caption: vialCaption,
                  ariaLabel: vialCaption + ' ' + Math.round(vialPct) + '%',
                  tip: vialTip,
                  compact: true,
                }),
                React.createElement('div', { className: 'dshus-overview-strip-body' },
                  React.createElement(UsageInsightsRibbon, {
                    overview: ov,
                    byHour: data.byHour,
                    showCache: false,
                    showModel: false,
                    plain: true,
                  }),
                  React.createElement('div', { className: 'dshus-overview-sub' },
                    React.createElement(TokenMetaphorLine, { totalTokens: totalVal }),
                  ),
                ),
              ),
            )
          })() : cards,
          React.createElement('div', { className: 'dshus-local-foot', role: 'status' }, t('仅统计本机已保存会话（不含云端）'), ' · ', t('上次同步：{time}', { time: fmtFetched(data && data.syncedAt) })),
          displayedModel && React.createElement('p', { className: 'dshus-setting-help' }, t('概览为全部历史；图表按当前模型筛选。')),
        ),

        /* Area 2: 时间视图 — 今日柱状 / 热力图 / 每日趋势共用一张卡、一套图例 */
        React.createElement('div', { className: 'dshus-module dshus-time-module' },
          React.createElement('h3', null, t('时间视图')),
          legendModels.length > 0 && React.createElement('div', { className: 'dshus-time-legend', role: 'group', 'aria-label': t('模型图例') },
            legendModels.slice(0, TIME_LEGEND_LIMIT).map(function (entry) {
              var focused = focusModel === entry.key
              return React.createElement('button', {
                type: 'button', className: 'dshus-time-legend-item' + (focused ? ' on' : ''), key: entry.key,
                'aria-pressed': focused,
                'data-dshus-tip': entry.name + ' · ' + fmtExact(entry.billed) + ' tokens',
                onClick: function () { setFocusModel(focused ? '' : entry.key) },
              },
                React.createElement(ModelBrandIcon, { name: entry.name, size: 14 }),
                React.createElement('span', { className: 'dshus-time-legend-dot', style: { background: sharedModelColor(entry.name) } }),
                React.createElement('span', { className: 'dshus-time-legend-name' }, entry.name),
              )
            }),
            legendModels.length > TIME_LEGEND_LIMIT && React.createElement('span', { className: 'dshus-time-legend-more' },
              t('其他 {count} 项', { count: legendModels.length - TIME_LEGEND_LIMIT }),
            ),
          ),
          React.createElement('section', { className: 'dshus-time-block' },
            React.createElement('h4', { className: 'dshus-time-head' },
              t('今日Token用量'),
              React.createElement('div', { className: 'dshus-range', style: { marginLeft: 'auto' }, 'aria-label': t('今日Token用量统计模式') },
                React.createElement('button', { type: 'button', className: 'dshus-range-btn' + (!chartGroupByModel ? ' on' : ''), onClick: function () { setChartGroupByModel(false) } }, t('供应商·模型')),
                React.createElement('button', { type: 'button', className: 'dshus-range-btn' + (chartGroupByModel ? ' on' : ''), onClick: function () { setChartGroupByModel(true) } }, t('按模型')),
              ),
            ),
            React.createElement(Bars, { hourModels: hourModels, byHour: data ? data.byHour : [], colorOf: chartColorFor, focusKey: focusModel }),
          ),
          React.createElement('section', { className: 'dshus-time-block' },
            React.createElement('h4', { className: 'dshus-time-head' },
              t('使用量热力图'),
              React.createElement('div', { className: 'dshus-head-tools' },
                React.createElement(HeatPager, {
                  info: heatInfo,
                  onStep: stepHeatPage,
                }),
                React.createElement('div', { className: 'dshus-range dshus-heat-modes', 'aria-label': t('热力图时长') },
                  React.createElement('button', { type: 'button', className: 'dshus-range-btn' + (heatMode === 'daily' ? ' on' : ''), onClick: function () { setHeatNav({ mode: 'daily', index: 0 }); setHeatInfo(null); setHeatMode('daily') } }, t('每日')),
                  React.createElement('button', { type: 'button', className: 'dshus-range-btn' + (heatMode === 'weekly' ? ' on' : ''), onClick: function () { setHeatNav({ mode: 'weekly', index: 0 }); setHeatInfo(null); setHeatMode('weekly') } }, t('每周')),
                ),
              ),
            ),
            React.createElement(Heatmap, { dayMap: dayMap, dayModelMap: dayModelMap, days: 0, mode: heatMode, tz: tz, colorOf: colorOf, modelKey: displayedModel, syncedAt: data && data.syncedAt, loadDayModels: loadDayModels, pageIndex: heatPageIndex, onPageInfo: reportHeatInfo, focusKey: focusModel }),
          ),
          React.createElement('section', { className: 'dshus-time-block' },
            React.createElement('h4', { className: 'dshus-time-head' },
              t('每日Token趋势图'),
              React.createElement('div', { className: 'dshus-range', style: { marginLeft: 'auto' }, 'aria-label': t('每日Token趋势时长') },
                React.createElement('button', { type: 'button', className: 'dshus-range-btn' + (trendPeriod === 'week' ? ' on' : ''), onClick: function () { setTrendPeriod('week') } }, t('7天')),
                React.createElement('button', { type: 'button', className: 'dshus-range-btn' + (trendPeriod === 'month' ? ' on' : ''), onClick: function () { setTrendPeriod('month') } }, t('30天')),
              ),
            ),
            React.createElement(DailyTrend, { dayMap: dayMap, dayModelMap: dayModelMap, colorOf: chartColorFor, tz: tz, period: trendPeriod, focusKey: focusModel }),
          ),
        ),

        controlSettings.showTokenSpeed !== false && React.createElement(TokenSpeedRanking, { speeds: data && data.tokenSpeeds, loading: loading && !data }),

        /* Area 5: 模型明细 */
        controlSettings.showModelDetails && React.createElement('div', { className: 'dshus-module' },
          React.createElement('h3', null,
            t('模型明细与分布'),
            React.createElement('div', { className: 'dshus-range', style: { marginLeft: 'auto' } },
              React.createElement('button', {
                type: 'button',
                className: 'dshus-range-btn' + (!groupByModel ? ' on' : ''),
                onClick: function () { setGroupByModel(false); setTableExpanded(false) },
                'data-dshus-tip': t('每个供应商 · 模型组合单独统计'),
              }, t('供应商·模型')),
              React.createElement('button', {
                type: 'button',
                className: 'dshus-range-btn' + (groupByModel ? ' on' : ''),
                onClick: function () { setGroupByModel(true); setTableExpanded(false) },
                'data-dshus-tip': t('合并同名模型，不区分供应商'),
              }, t('按模型')),
            ),
          ),
          React.createElement(Donut, {
            byModel: donutModels,
            colorOf: donutColorFor,
            onSelect: groupByModel ? undefined : function (key) { changeModel(key === model ? '' : key) },
          }),
          React.createElement('div', { className: 'dshus-model-toolbar' },
            React.createElement('span', { className: 'dshus-model-toolbar-count' },
              t('模型用量清单 ({count})', { count: tableModels.length }),
            ),
            React.createElement('input', {
              type: 'text',
              className: 'dshus-search-input',
              placeholder: t('搜索模型或供应商名称…'),
              value: searchQuery,
              onChange: function (e) { setSearchQuery(e.target.value) },
            }),
          ),
          React.createElement('div', { className: 'dshus-table-wrap' },
            React.createElement('table', { className: 'dshus-table' },
              React.createElement('thead', null,
                React.createElement('tr', null,
                  React.createElement('th', null, t('模型名称')),
                  React.createElement('th', null, t('用量 Tokens')),
                  React.createElement('th', { className: 'dshus-table-share' }, t('占比')),
                  React.createElement('th', null, t('最后活跃时间')),
                ),
              ),
              React.createElement('tbody', null,
                tableRows.length > 0 ? tableRows : React.createElement('tr', null,
                  React.createElement('td', { colSpan: 4, className: 'dshus-table-empty' }, t('没有找到匹配的模型')),
                ),
              ),
            ),
          ),
          (!filterText && tableModels.length > 1) && React.createElement('div', { className: 'dshus-table-more' },
            React.createElement('button', {
              type: 'button',
              className: 'dshus-btn',
              onClick: function () { setTableExpanded(!tableExpanded) },
            }, tableExpanded ? t('收起清单') : t('展开其余 {count} 个模型', { count: tableModels.length - 1 }))
          ),
        ),

        ),
        showLogs && logsVisited && React.createElement('div', { id: 'dshus-logs-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-logs', tabIndex: 0, hidden: tab !== 'logs' },
          React.createElement(LogsPanel, { api: api, active: tab === 'logs', sessionFilter: logsSession, onClearSessionFilter: function () { setLogsSession(null) } }),
        ),
        showCosts && costsVisited && React.createElement('div', { id: 'dshus-costs-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-costs', tabIndex: 0, hidden: tab !== 'costs' },
          React.createElement(CostsPanel, { api: api, active: tab === 'costs' }),
        ),
        showRules && rulesVisited && React.createElement('div', { id: 'dshus-rules-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-rules', tabIndex: 0, hidden: tab !== 'rules' },
          React.createElement(RulesPanel, { api: api, active: tab === 'rules' }),
        ),
        teamsVisited && React.createElement('div', { id: 'dshus-teams-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-teams', tabIndex: 0, hidden: tab !== 'teams' },
          React.createElement(TeamsPanel, { api: api, active: tab === 'teams', onOpenSessionLogs: showLogs ? openSessionLogs : null, onOpenWorkspaceTeams: openWorkspaceAgentTeams }),
        ),
        agentTeamsVisited && React.createElement('div', { id: 'dshus-agent-teams-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-agent-teams', tabIndex: 0, hidden: tab !== 'agent-teams' },
          React.createElement(AgentTeamsPanel, { api: api, active: tab === 'agent-teams', workspaceFilter: agentTeamsCwd, onClearWorkspaceFilter: function () { setAgentTeamsCwd(null) }, onOpenSessionLogs: showLogs ? openSessionLogs : null }),
        ),
        quotaVisited && React.createElement('div', { id: 'dshus-quota-panel', className: 'dshus-quota-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-quota', tabIndex: 0, hidden: tab !== 'quota', 'data-empty-label': t('连接模型服务后，可读取的配额会显示在这里') },
          quotaError && React.createElement('div', { className: 'dshus-error', role: 'alert' }, uiError(quotaError)),
          React.createElement(ProviderQuotasPanel, { api: api, key: 'providers', active: tab === 'quota', revision: quotaRevision, refreshing: quotaLoading, snapshot: quotaSnapshots.providers },
            React.createElement(AccountQuotasPanel, { api: api, key: 'accounts', active: tab === 'quota', revision: quotaRevision, refreshing: quotaLoading, snapshot: quotaSnapshots.accounts })),
        ),
        showModelDetection && detectionVisited && React.createElement('div', { id: 'dshus-detection-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-detection', hidden: tab !== 'detection' }, React.createElement(DetectionPanel, { api: api, active: tab === 'detection', onUsageUpdated: load, uiSession: props.uiSession, uiWorkspace: props.uiWorkspace, modelDirectories: props.modelDirectories })),
        tab === 'control' && React.createElement('div', { id: 'dshus-control-panel', role: 'tabpanel', 'aria-labelledby': 'dshus-tab-control' },
          React.createElement('section', { className: 'dshus-star-banner', role: 'note', 'aria-label': t('支持这个插件') },
            React.createElement('span', { className: 'dshus-star-banner-icon', 'aria-hidden': 'true' },
              React.createElement('svg', { viewBox: '0 0 24 24', fill: 'currentColor' },
                React.createElement('path', { d: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z' }))),
            React.createElement('p', { className: 'dshus-star-banner-text' }, t('如果 dsh-usage-stats 帮到了你，请在 GitHub 点个 Star')),
            React.createElement('a', { className: 'dshus-btn dshus-star-banner-action', href: 'https://github.com/Jockjrop/dsh-usage-stats', target: '_blank', rel: 'noopener noreferrer' }, t('去点 Star'))),
          controlsBody),
        ),
        quickStartOpen && React.createElement(QuickStartDialog, {
          showModelDetails: controlSettings.showModelDetails === true,
          showTokenSpeed: controlSettings.showTokenSpeed !== false,
          showLogs: showLogs, showCosts: showCosts, showRules: showRules, showModelDetection: showModelDetection,
          onClose: function () { setQuickStartOpen(false) },
        }),
      )
    }

// __DSH_ACCOUNT_QUOTAS_CLIENT__
var accountQuotasClient = typeof createAccountQuotasClient === 'function' ? createAccountQuotasClient(React, t, useLocaleRevision) : null

function UsageDisplayControls(props) {
  useLocaleRevision()
  var state = React.useState({ settings: { showModelDetails: false, showTokenSpeed: true } }), control = state[0], setControl = state[1]
  var errorState = React.useState(''), error = errorState[0], setError = errorState[1]
  var readyState = React.useState(false), ready = readyState[0], setReady = readyState[1]
  var savingState = React.useState(false), saving = savingState[0], setSaving = savingState[1]
  var request = React.useRef(0)
  React.useEffect(function () {
    var id = ++request.current
    props.api.controls().then(function (body) { if (id === request.current) { setControl(body); setReady(true) } }).catch(function (err) { if (id === request.current) setError(String(err.message || err)) })
    return function () { request.current++ }
  }, [props.api])
  function save(key, value) {
    var id = ++request.current, patch = {}; patch[key] = value; setSaving(true); setError('')
    props.api.controls(patch).then(function (body) { if (id === request.current) setControl(body) }).catch(function (err) { if (id === request.current) setError(String(err.message || err)) }).finally(function () { if (id === request.current) setSaving(false) })
  }
  return React.createElement('div', { className: 'dshus-page dshus-controls', 'data-plugin-controls': 'usage-stats' },
    error && React.createElement('p', { className: 'dshus-error', role: 'alert' }, uiError(error)),
    [['showModelDetails', '模型明细与分布'], ['showTokenSpeed', 'token输出速度']].map(function (entry) {
      var enabled = control.settings && (entry[0] === 'showModelDetails' ? control.settings.showModelDetails === true : control.settings.showTokenSpeed !== false)
      return React.createElement('div', { className: 'dshus-setting-row', key: entry[0] },
        React.createElement('span', { className: 'dshus-setting-label' }, t(entry[1])),
        React.createElement('button', { type: 'button', role: 'switch', className: 'dshus-switch' + (enabled ? ' on' : ''), 'aria-label': t(entry[1]), 'aria-checked': enabled, disabled: !ready || saving, onClick: function () { save(entry[0], !enabled) } }))
    }))
}

var SEAT_STYLE_ID = 'dsh-usage-stats-seat-styles'

var SEAT_ENABLED_KEY = 'dsh-usage-stats-advanced-model-select'

var SEAT_COLOR_DEFAULT = 'blue'

var SEAT_COLOR_LABELS = { red: '红色', green: '绿色', yellow: '黄色', blue: '蓝色', purple: '紫色' }

// A missing or unknown value (an older store, a hand-edited file) falls back
// to the blue palette instead of leaving the selector unthemed.
function seatNormalizeColor(color) {
      for (var i = 0; i < SEAT_COLOR_CHOICES.length; i++) {
        if (SEAT_COLOR_CHOICES[i].name === color) return color
      }
      return SEAT_COLOR_DEFAULT
    }

// The seat is painted in the page, so one attribute on <html> retints every
// mounted selector — including ones the host has cached for other sessions.
function seatApplyColor(color) {
      var next = seatNormalizeColor(color)
      try {
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset) {
          document.documentElement.dataset.dshusSeatColor = next
        }
      } catch (error) { /* best-effort theming */ }
      return next
    }

function seatClearColor() {
      try {
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset) {
          delete document.documentElement.dataset.dshusSeatColor
        }
      } catch (error) { /* best-effort theming */ }
    }

function seatFindEntry(groups, provider, model) {
      if (!groups) return undefined
      for (var i = 0; i < groups.length; i++) {
        var group = groups[i]
        if (group.id !== provider) continue
        for (var j = 0; j < group.models.length; j++) {
          if (group.models[j].id === model) return group.models[j]
        }
      }
      return undefined
    }

function seatClamp(rect, vw, vh, margin) {
      var gap = typeof margin === 'number' ? margin : 12
      if (!rect || !(vw > 0) || !(vh > 0) || !(rect.width > 0)) return { shift: 0, maxHeight: null }
      // Horizontal. When the box is wider than the usable width no shift can
      // satisfy both edges, so pin the left edge and let CSS clamp the width.
      var shift = 0
      var usable = vw - gap * 2
      if (rect.width > usable) shift = gap - rect.left
      else if (rect.left < gap) shift = gap - rect.left
      else if (rect.right > vw - gap) shift = (vw - gap) - rect.right
      // Vertical. The box grows upward, so only its TOP can escape the window;
      // cap the height by exactly the overflow so nothing is lost.
      var maxHeight = null
      if (rect.top < gap) maxHeight = Math.max(120, Math.round(rect.height - (gap - rect.top)))
      return { shift: Math.round(shift), maxHeight: maxHeight }
    }

/**
 * Measure the real visible clipping box around an element (handling split-pane
 * overflow containers and opaque sidebars like the right-side terminal panel).
 */
function seatClipBounds(el) {
      var win = typeof window !== 'undefined' ? window : null
      var vw = win && win.innerWidth > 0 ? win.innerWidth : 1280
      var vh = win && win.innerHeight > 0 ? win.innerHeight : 800
      var bounds = { left: 8, right: vw - 8, top: 8, bottom: vh - 8 }
      if (!el || !win || typeof win.getComputedStyle !== 'function') return bounds
      var docBody = typeof document !== 'undefined' ? document.body : null
      var docEl = typeof document !== 'undefined' ? document.documentElement : null
      for (var parent = el.parentElement; parent && parent !== docBody && parent !== docEl; parent = parent.parentElement) {
        var cs
        try { cs = win.getComputedStyle(parent) } catch (e) { continue }
        if (!cs) continue
        var ox = cs.overflowX || cs.overflow || ''
        var oy = cs.overflowY || cs.overflow || ''
        var contain = cs.contain || ''
        var clipX = /(?:hidden|clip|scroll|auto)/.test(ox) || /(?:paint|strict|content)/.test(contain)
        var clipY = /(?:hidden|clip|scroll|auto)/.test(oy) || /(?:paint|strict|content)/.test(contain)
        var r = null
        if (clipX || clipY || parent.nextElementSibling) {
          try { r = parent.getBoundingClientRect() } catch (e) { r = null }
        }
        if (!r || !(r.width > 0) || !(r.height > 0)) continue
        if (clipX) {
          bounds.left = Math.max(bounds.left, r.left + 8)
          bounds.right = Math.min(bounds.right, r.right - 8)
        }
        if (clipY) {
          bounds.top = Math.max(bounds.top, r.top + 8)
          bounds.bottom = Math.min(bounds.bottom, r.bottom - 8)
        }
        // Detect an opaque full-height sibling split pane (e.g. Terminal pane on the right)
        // that can paint over overflowing children even when the left pane is overflow:visible.
        var sib = parent.nextElementSibling
        if (sib && r.width < vw - 120 && typeof sib.getBoundingClientRect === 'function') {
          try {
            var sr = sib.getBoundingClientRect()
            if (sr && sr.width >= 180 && sr.height >= vh * 0.5 && sr.left >= r.right - 12 && sr.left <= r.right + 20) {
              var scs = win.getComputedStyle(sib)
              var bg = scs ? String(scs.backgroundColor || '') : ''
              var opaque = bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)'
              if (opaque || (scs && scs.zIndex && scs.zIndex !== 'auto')) {
                bounds.right = Math.min(bounds.right, sr.left - 8)
              }
            }
          } catch (e) { /* sibling check is best-effort */ }
        }
      }
      return bounds
    }

/**
 * Compute side ('right'|'left'), clamped width, max-height, and vertical top
 * offset for a side flyout attached to `.rs2-menu`.
 *
 * `opts.anchor === 'top'` (provider flyout): aligns flush with the top provider
 * header (`top: 0`) when space permits, shifting upward only by the exact bottom
 * overflow when `.rs2-menu` sits near the bottom edge so the flyout never clips
 * past the viewport bottom and always overlaps the top provider trigger row.
 * `opts.anchor === 'bottom'` (usage thumbnail): grows upward from menu bottom.
 */
function seatFlyoutLayout(menu, preferredWidth, preferredMaxHeight, opts) {
      opts = opts || {}
      var anchor = opts.anchor === 'top' ? 'top' : 'bottom'
      var fallback = { side: 'right', width: preferredWidth, maxHeight: preferredMaxHeight, top: 0 }
      if (!menu || typeof menu.getBoundingClientRect !== 'function') return fallback
      var rect
      try { rect = menu.getBoundingClientRect() } catch (e) { return fallback }
      if (!rect || !(rect.width > 0)) return fallback
      var bounds = seatClipBounds(menu)
      var gap = 8
      var spaceRight = Math.floor(bounds.right - rect.right - gap)
      var spaceLeft = Math.floor(rect.left - bounds.left - gap)
      var side = 'right'
      if (spaceRight < preferredWidth && spaceLeft > spaceRight) {
        side = 'left'
      }
      var availW = side === 'right' ? spaceRight : spaceLeft
      var width = availW > 0 ? Math.max(180, Math.min(preferredWidth, availW)) : preferredWidth
      if (anchor === 'top') {
        var availSpan = Math.floor(bounds.bottom - bounds.top - 8)
        var maxH = availSpan > 0 ? Math.max(160, Math.min(preferredMaxHeight, availSpan)) : preferredMaxHeight
        var itemCount = Number(opts.itemCount) || 0
        var estHeight = itemCount > 0 ? Math.min(maxH, Math.max(112, itemCount * 37 + 58)) : maxH
        var top = 0
        if (rect.top + estHeight > bounds.bottom) {
          top = Math.round(bounds.bottom - (rect.top + estHeight))
        }
        var minTop = Math.round(bounds.top - rect.top)
        if (top < minTop) top = minTop
        if (top > 0) top = 0
        return { side: side, width: width, maxHeight: maxH, top: top }
      }
      var bottomEdge = Math.min(rect.bottom, bounds.bottom)
      var availH = Math.floor(bottomEdge - bounds.top - 4)
      var maxHeight = availH > 0 ? Math.max(160, Math.min(preferredMaxHeight, availH)) : preferredMaxHeight
      return { side: side, width: width, maxHeight: maxHeight, top: 0 }
    }

var seatUsagePreviewCache = { data: null, at: 0, inflight: null }

var seatModelMetaCache = { data: {}, at: 0, inflight: null }

function fetchSeatModelMetadata(force) {
      var now = Date.now()
      if (!force && seatModelMetaCache.at > 0 && (now - seatModelMetaCache.at) < 15000) {
        return Promise.resolve(seatModelMetaCache.data)
      }
      if (seatModelMetaCache.inflight) return seatModelMetaCache.inflight
      if (typeof fetch !== 'function') return Promise.resolve(seatModelMetaCache.data)
      var req = Promise.resolve().then(function () {
        return fetch('/api/dsh-usage-stats/model-metadata' + (force ? '?fresh=1' : ''), { headers: { accept: 'application/json' } })
      }).then(function (response) {
        return response && typeof response.json === 'function' ? response.json() : null
      }).then(function (body) {
        seatModelMetaCache.inflight = null
        if (body && body.models && typeof body.models === 'object') {
          seatModelMetaCache.data = body.models
          seatModelMetaCache.at = Date.now()
        }
        return seatModelMetaCache.data
      }, function () {
        seatModelMetaCache.inflight = null
        return seatModelMetaCache.data
      })
      seatModelMetaCache.inflight = req
      return req
    }

function fetchSeatUsagePreview() {
      var now = Date.now()
      if (seatUsagePreviewCache.data && (now - seatUsagePreviewCache.at) < 15000) {
        return Promise.resolve(seatUsagePreviewCache.data)
      }
      if (seatUsagePreviewCache.inflight) return seatUsagePreviewCache.inflight
      var today = dashboardRange('today', now)
      var apiClient = new UsageApi()
      var req = Promise.resolve(apiClient.dashboard({ from: today.from, to: today.to, pageSize: 1 })).then(function (body) {
        seatUsagePreviewCache.inflight = null
        if (body && typeof body === 'object') {
          seatUsagePreviewCache.data = body
          seatUsagePreviewCache.at = Date.now()
        }
        return body
      }, function () {
        seatUsagePreviewCache.inflight = null
        return seatUsagePreviewCache.data
      })
      seatUsagePreviewCache.inflight = req
      return req
    }

function SeatUsageThumbnail(props) {
      var data = props.data || null
      var metric = props.metric || 'cost'
      var setMetric = props.onSelectMetric
      var totals = (data && data.totals) || null
      var series = (data && Array.isArray(data.series)) ? data.series : []
      var now = Date.now()
      var today = dashboardRange('today', now)
      var rangeFrom = (data && data.from) || today.from
      var rangeTo = (data && data.to) || today.to
      var cacheText = totals && typeof totals.cacheHitRate === 'number' ? (totals.cacheHitRate * 100).toFixed(1) + '%' : '—'
      var kpis = [
        { key: 'cost', label: t('总成本'), value: totals ? dashboardMetricText(totals, 'cost') : '—', sub: dashboardCostNote(totals) },
        { key: 'calls', label: t('总请求数'), value: totals ? fmtExact(totals.calls) : '0', sub: t('所选时间区间') },
        { key: 'billed', label: t('真实消耗 Tokens'), value: totals ? fmt(totals.billed) : '0', sub: t('仅本地') },
        { key: 'cache', label: t('缓存命中率'), value: cacheText, sub: t('仅本地') },
      ]
      // Map hourly series onto a clean 24-hour (00:00..23:00) grid matching Image 1
      var hourMap = {}
      for (var si = 0; si < series.length; si++) {
        var pt = series[si]
        var hr = new Date(Number(pt && pt.key)).getHours()
        if (Number.isInteger(hr) && hr >= 0 && hr < 24) hourMap[hr] = pt
      }
      var buckets = []
      var maxVal = 0
      for (var h = 0; h < 24; h++) {
        var bucket = hourMap[h] || null
        var val = bucket ? dashboardMetricValue(bucket, metric) : 0
        if (val !== null && val > maxVal) maxVal = val
        buckets.push({ hour: h, label: dashboardPad(h) + ':00', point: bucket, value: val })
      }
      var axisMax = metric === 'cache' ? 100 : (maxVal > 0 ? dashboardNiceMax(maxVal) : 0)
      var metricLabel = metric === 'calls' ? t('请求数') : metric === 'billed' ? t('Tokens') : metric === 'cache' ? t('缓存命中率') : t('成本')
      var totalText = totals ? dashboardMetricText(totals, metric) : (metric === 'cost' ? '$0' : metric === 'cache' ? '—' : '0')
      var rangeText = dashboardRangeShort(rangeFrom) + ' — ' + dashboardRangeShort(rangeTo)
      var axisLabels = props.narrow ? ['00:00', '06:00', '12:00', '18:00', '23:00'] : ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '23:00']
      return React.createElement(React.Fragment, null,
        React.createElement('div', { className: 'rs2-up-grid', role: 'tablist', 'aria-label': t('今日用量概览') },
          kpis.map(function (card) {
            var active = card.key === metric
            return React.createElement('button', {
              key: card.key,
              type: 'button',
              role: 'tab',
              className: 'rs2-up-card',
              'aria-selected': active,
              'data-active': active ? '1' : '0',
              onClick: function (event) { event.stopPropagation(); if (typeof setMetric === 'function') setMetric(card.key) },
            },
              React.createElement('span', { className: 'rs2-up-k' }, card.label),
              React.createElement('strong', { className: 'rs2-up-v' }, card.value),
              React.createElement('span', { className: 'rs2-up-sub' }, card.sub))
          })),
        React.createElement('div', { className: 'rs2-up-chart' },
          React.createElement('div', { className: 'rs2-up-chart-head' },
            React.createElement('span', { className: 'rs2-up-chart-title' }, metricLabel + ' · ' + t('按小时')),
            React.createElement('span', { className: 'rs2-up-chart-range' }, rangeText),
            React.createElement('strong', { className: 'rs2-up-chart-total' }, totalText),
            React.createElement('button', {
              type: 'button',
              className: 'rs2-up-open-btn',
              onClick: function (event) { event.stopPropagation(); if (typeof props.onOpenFull === 'function') props.onOpenFull() },
            }, t('完整仪表盘') + ' ›')),
          React.createElement('div', { className: 'rs2-up-bars', role: 'img', 'aria-label': metricLabel + ' · ' + t('按小时') },
            buckets.map(function (b) {
              var hasVal = b.value !== null && b.value > 0 && axisMax > 0
              var pct = hasVal ? Math.max(8, Math.min(100, Math.round((b.value / axisMax) * 100))) : 0
              var tipVal = b.point ? dashboardMetricText(b.point, metric) : (metric === 'cost' ? '$0' : metric === 'cache' ? '—' : '0')
              return React.createElement('div', {
                key: b.hour,
                className: 'rs2-up-bar-col',
                'data-dshus-tip': b.label + ' · ' + tipVal,
              }, hasVal
                ? React.createElement('span', { className: 'rs2-up-bar-fill', style: { height: pct + '%' } })
                : React.createElement('span', { className: 'rs2-up-bar-zero' }))
            })),
          React.createElement('div', { className: 'rs2-up-axis', 'aria-hidden': true },
            axisLabels.map(function (lbl) { return React.createElement('span', { key: lbl }, lbl) }))))
    }

function SeatDataIcon() {
      return React.createElement('svg', {
        viewBox: '0 0 16 16', width: '16', height: '16', fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, strokeWidth: 1,
      },
        React.createElement('path', {
          d: 'M7.8667 0.349609C8.96906 0.349634 10.0601 0.481272 11.0317 0.735352C11.9973 0.987845 12.8453 1.362 13.4644 1.84766C14.0744 2.32629 14.507 2.95539 14.5161 3.69336H14.5171V8.53516C14.0843 8.32076 13.6108 8.17679 13.1108 8.11816C13.1831 7.96848 13.2162 7.82856 13.2163 7.70312V5.76758C12.6269 6.16618 11.8739 6.47995 11.0317 6.7002C10.0602 6.95423 8.96896 7.08494 7.8667 7.08496C6.76461 7.08493 5.67411 6.95415 4.70264 6.7002C3.85994 6.48006 3.10694 6.1662 2.51709 5.76758V7.70312L2.521 7.78418C2.56374 8.19554 2.93361 8.74414 3.91357 9.23145C4.9281 9.73585 6.35004 10.0371 7.8667 10.0371C8.26373 10.0371 8.6543 10.0141 9.03271 9.97461C8.75596 10.3799 8.54664 10.8349 8.42041 11.3232C8.23666 11.3313 8.0518 11.3369 7.8667 11.3369C6.20108 11.3369 4.57025 11.01 3.33447 10.3955C3.04163 10.2499 2.76658 10.0836 2.51709 9.90039V11.6738C2.51728 12.1379 2.88589 12.7556 3.92236 13.292C4.93457 13.8157 6.35342 14.1289 7.8667 14.1289C8.12318 14.1289 8.37694 14.1161 8.62646 14.0986C8.82021 14.5535 9.08999 14.9682 9.41943 15.3271C8.91285 15.3934 8.39149 15.4287 7.8667 15.4287C6.19761 15.4287 4.56379 15.0869 3.32568 14.4463C2.11244 13.8185 1.21649 12.8562 1.21631 11.6738V3.76367C1.21595 3.74853 1.21438 3.733 1.21436 3.71777C1.21436 2.96917 1.65103 2.33053 2.26807 1.84668C2.88747 1.36112 3.73675 0.987685 4.70264 0.735352C5.67413 0.481376 6.76457 0.349636 7.8667 0.349609ZM7.8667 1.65039C6.86269 1.65042 5.88326 1.77028 5.03076 1.99316C4.17183 2.2176 3.50421 2.52956 3.06982 2.87012C2.65043 3.19909 2.52622 3.48898 2.51709 3.69336V3.74414C2.52719 3.94845 2.65185 4.23772 3.06982 4.56543C3.50425 4.90601 4.17172 5.21795 5.03076 5.44238C5.88326 5.66527 6.8627 5.78513 7.8667 5.78516C8.8707 5.78513 9.85015 5.66525 10.7026 5.44238C11.5611 5.21787 12.2286 4.9049 12.6626 4.56445C13.0982 4.22252 13.2163 3.9231 13.2163 3.71777L13.2104 3.63574C13.1818 3.43623 13.044 3.16941 12.6626 2.87012C12.2286 2.52957 11.5614 2.21773 10.7026 1.99316C9.85009 1.77025 8.8708 1.65041 7.8667 1.65039Z',
          fill: 'currentColor',
        }),
        React.createElement('path', {
          d: 'M12.8936 10.0361L13.2061 10.5566C13.2296 10.5959 13.2651 10.6562 13.3027 10.707C13.3469 10.7666 13.4148 10.8431 13.5195 10.9023C13.6244 10.9617 13.725 10.9801 13.7988 10.9873C13.8619 10.9934 13.9318 10.9932 13.9775 10.9932H14.6162L14.8896 11.4502L14.5947 11.9443C14.5698 11.9859 14.5312 12.0483 14.5029 12.1084C14.4781 12.1611 14.4514 12.2312 14.4395 12.3164L14.4326 12.4072L14.4395 12.4971C14.4514 12.5825 14.4781 12.6532 14.5029 12.7061C14.5312 12.7661 14.5689 12.8287 14.5938 12.8701L14.8896 13.3633L14.6162 13.8213H13.9775C13.9318 13.8213 13.8619 13.821 13.7988 13.8271C13.7433 13.8326 13.6728 13.8442 13.5967 13.875L13.5195 13.9121C13.4148 13.9714 13.3469 14.0478 13.3027 14.1074C13.265 14.1583 13.2296 14.2186 13.2061 14.2578L12.8936 14.7783H12.3115L11.999 14.2578C11.9755 14.2186 11.9401 14.1583 11.9023 14.1074C11.8693 14.0628 11.823 14.0083 11.7578 13.959L11.6855 13.9121L11.6074 13.875C11.5316 13.8445 11.4615 13.8325 11.4062 13.8271C11.3432 13.821 11.2733 13.8213 11.2275 13.8213H10.5889L10.3135 13.3633L10.6104 12.8701C10.6352 12.8287 10.6739 12.7661 10.7021 12.7061C10.7352 12.6357 10.7724 12.534 10.7725 12.4072C10.7724 12.2804 10.7352 12.1788 10.7021 12.1084C10.6739 12.0483 10.6353 11.9859 10.6104 11.9443L10.3135 11.4502L10.5889 10.9932H11.2275C11.2733 10.9932 11.3432 10.9934 11.4062 10.9873C11.4801 10.9801 11.5808 10.9616 11.6855 10.9023C11.7903 10.843 11.8582 10.7666 11.9023 10.707C11.94 10.6562 11.9755 10.5959 11.999 10.5566L12.3115 10.0361H12.8936Z',
          stroke: 'currentColor',
          strokeMiterlimit: '10',
        }))
    }

function SeatChevron(props) {
      return React.createElement('span', { className: 'rs2-chev' + (props.open ? ' rs2-chev-open' : ''), 'aria-hidden': true },
        React.createElement('svg', { viewBox: '0 0 16 16', width: '12', height: '12' },
          React.createElement('path', { d: 'M4 6l4 4 4-4', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' })))
    }

function SeatCheckIcon() {
      return React.createElement('svg', { viewBox: '0 0 16 16', width: '14', height: '14', 'aria-hidden': true },
        React.createElement('path', { d: 'M3.5 8.5l3 3 6-7', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }))
    }

/** Right-pointing caret that opens the model list from the advanced pane. */
function SeatCaretIcon() {
      return React.createElement('svg', { viewBox: '0 0 16 16', width: '12', height: '12', 'aria-hidden': true },
        React.createElement('path', { d: 'M6.2 4l4 4-4 4', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }))
    }

/** Two-person glyph for the Agent Teams toggle. */
function SeatTeamIcon(props) {
      var solidOn = Boolean(props && props.solid)
      return React.createElement('svg', { viewBox: '0 0 16 16', width: '15', height: '15', fill: 'none', 'aria-hidden': true },
        React.createElement('circle', { cx: '5.8', cy: '5', r: '2.1', stroke: 'currentColor', 'stroke-width': '1.3', fill: solidOn ? 'currentColor' : 'none' }),
        React.createElement('path', { d: 'M1.9 12.6c0-2 1.7-3.5 3.9-3.5s3.9 1.5 3.9 3.5', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round', fill: solidOn ? 'currentColor' : 'none' }),
        React.createElement('path', { d: 'M10.4 3.3a2.1 2.1 0 0 1 0 4.1', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round', fill: solidOn ? 'currentColor' : 'none' }),
        React.createElement('path', { d: 'M11.9 9.5c1.3.4 2.2 1.5 2.2 2.9', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round', fill: solidOn ? 'currentColor' : 'none' }))
    }

/** Compact status mark on the collapsed trigger: team collaboration is on. */
function SeatTeamMark(props) {
      var mode = props.useProjection('agentTeam')
      if (mode === undefined || mode === null || mode.enabled !== true) return null
      return React.createElement('span', {
        className: 'rs2-trigger-team',
        role: 'img',
        'aria-label': t('智能体团队协作已开启'),
        'data-dshus-tip': t('智能体团队协作已开启'),
      }, React.createElement(SeatTeamIcon, { solid: true }))
    }

/**
 * Agent Teams switch for the advanced pane.
 *
 * The official switch lives in `conversation.input.model.options`, a section of
 * the model menu this seat replaces; without this badge a user could no longer
 * reach the session's team setting. The projection is the source of truth: the
 * badge paints only when the host exposes `agentTeam`, and it mirrors the saved
 * value instead of optimistically flipping on click.
 */
function SeatTeamBadge(props) {
      var mode = props.useProjection('agentTeam')
      var modelSelection = props.useProjection('modelSelection')
      // Team mode belongs to root sessions. Addressed and listed subagent
      // sessions must not offer it, matching the official switch.
      var addressedChild = typeof props.useSession === 'function'
        ? props.useSession(function (snapshot) { return !!snapshot && snapshot.subagent !== null && snapshot.subagent !== undefined })
        : false
      var listedChild = typeof props.useSessions === 'function'
        ? props.useSessions(function (state) {
          return !!(state && state.byId && state.byId[props.sessionId] && state.byId[props.sessionId].origin === 'subagent')
        })
        : false
      if (addressedChild || listedChild) return null
      if (mode === undefined || mode === null) return null
      var enabled = mode.enabled === true
      var pending = props.pending === true
      var locked = props.locked === true
      var tip = pending ? t('正在切换智能体团队协作…')
        : locked ? t('当前会话已锁定，无法切换智能体团队协作')
          : enabled ? t('关闭智能体团队协作（可能影响缓存复用与 Token 开销）')
            : t('开启智能体团队协作')
      return React.createElement('button', {
        type: 'button',
        className: 'rs2-team' + (enabled ? ' rs2-team-on' : '') + (pending || locked ? ' rs2-team-busy' : ''),
        'aria-label': tip,
        'aria-pressed': enabled ? 'true' : 'false',
        'aria-busy': pending ? 'true' : undefined,
        disabled: pending || locked,
        'data-dshus-tip': tip,
        onClick: function (event) {
          event.stopPropagation()
          if (pending || locked) return
          var next = !enabled
          // Disabling after the session has already used a model can invalidate
          // prompt cache and raise later token costs, so ask first — the same
          // guard the official switch applies.
          var needsConfirm = !next && modelSelection !== undefined && modelSelection !== null && modelSelection.lastUsed !== null
          props.onToggle(next, needsConfirm)
        },
      }, React.createElement(SeatTeamIcon, { solid: enabled }))
    }

function seatReadEnabledPref() {
      try { return localStorage.getItem(SEAT_ENABLED_KEY) === '1' } catch (error) { return false }
    }

function seatWriteEnabledPref(value) {
      try { localStorage.setItem(SEAT_ENABLED_KEY, value ? '1' : '0') } catch (error) { /* startup hint is best-effort */ }
    }

var SEAT_LAST_MODEL_KEY = 'dshus.seatLastModel.v1'

function seatStorage() {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) return localStorage
      } catch (e) { /* ignore */ }
      try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
      } catch (e) { /* ignore */ }
      return null
    }

function seatReadLastModelPref() {
      try {
        var storage = seatStorage()
        if (!storage || typeof storage.getItem !== 'function') return { global: null, byProvider: {} }
        var raw = storage.getItem(SEAT_LAST_MODEL_KEY)
        if (!raw) return { global: null, byProvider: {} }
        var parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return { global: null, byProvider: {} }
        var byProvider = parsed.byProvider && typeof parsed.byProvider === 'object' ? parsed.byProvider : {}
        var globalPick = parsed.global && typeof parsed.global === 'object' && parsed.global.provider && parsed.global.model ? parsed.global : null
        return { global: globalPick, byProvider: byProvider }
      } catch (error) {
        return { global: null, byProvider: {} }
      }
    }

function seatWriteLastModelPref(provider, model, reasoningEffort, updateGlobal) {
      if (!provider || !model) return
      try {
        var storage = seatStorage()
        if (!storage || typeof storage.setItem !== 'function') return
        var pref = seatReadLastModelPref()
        var nextEntry = { model: String(model) }
        if (reasoningEffort !== undefined && reasoningEffort !== null && reasoningEffort !== '') {
          nextEntry.reasoningEffort = String(reasoningEffort)
        }
        pref.byProvider[String(provider)] = nextEntry
        if (updateGlobal !== false || !pref.global) {
          var nextGlobal = { provider: String(provider), model: String(model) }
          if (nextEntry.reasoningEffort !== undefined) nextGlobal.reasoningEffort = nextEntry.reasoningEffort
          pref.global = nextGlobal
        }
        storage.setItem(SEAT_LAST_MODEL_KEY, JSON.stringify(pref))
      } catch (error) { /* persistence is best-effort */ }
    }

function seatResolveSelectionInGroups(groups, saved) {
      if (!saved || !saved.provider || !saved.model || !Array.isArray(groups) || !groups.length) return null
      var entry = seatFindEntry(groups, saved.provider, saved.model)
      if (!entry) return null
      var out = { provider: saved.provider, model: saved.model }
      if (saved.reasoningEffort !== undefined && entry.reasoning && Array.isArray(entry.reasoning.efforts)) {
        if (entry.reasoning.efforts.some(function (x) { return x.id === saved.reasoningEffort })) {
          out.reasoningEffort = saved.reasoningEffort
        }
      }
      if (out.reasoningEffort === undefined && entry.reasoning && entry.reasoning.defaultEffort !== undefined) {
        out.reasoningEffort = entry.reasoning.defaultEffort
      }
      return out
    }

// Effort levels render in English on purpose (like the reference card in the
// design video): the badge reads as a compact model spec, and a stable Latin
// label keeps its width predictable across levels.
var SEAT_EFFORT_EN = { default: 'Default', none: 'Off', off: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'XHigh', extra: 'Extra', max: 'Max' }

function seatEffortLabel(id, name) {
      if (id !== undefined) {
        var key = String(id).toLowerCase()
        if (SEAT_EFFORT_EN[key]) return SEAT_EFFORT_EN[key]
      }
      if (name) {
        var trimmed = String(name).trim()
        if (trimmed) return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
      }
      return id === undefined ? '' : String(id)
    }

function seatEffortStops(reasoning) {
      var stops = []
      var list = reasoning && Array.isArray(reasoning.efforts) ? reasoning.efforts : []
      for (var i = 0; i < list.length; i++) {
        var item = list[i]
        if (!item || item.id === undefined || item.id === null) continue
        if (String(item.id).toLowerCase() === 'auto') continue
        stops.push({ id: item.id, label: seatEffortLabel(item.id, item.name) })
      }
      return stops
    }

/**
 * Render whatever the host reported for a rejected model switch.
 *
 * `ModelDirectory.select()` resolves with the Remote failure result
 * (`{ ok: false, error: { code, message } }`) instead of throwing, and an
 * adapter may also reject outright, so normalize both shapes into one line.
 */
function seatFailureText(result) {
      if (result && typeof result === 'object' && result.error && typeof result.error === 'object') {
        var code = result.error.code ? String(result.error.code) : ''
        var message = result.error.message ? String(result.error.message) : ''
        if (code && message) return code + ': ' + message
        return message || code || t('切换模型失败')
      }
      var direct = result && typeof result === 'object' && typeof result.message === 'string' ? result.message : ''
      if (direct) return direct
      if (typeof result === 'string' && result) return result
      return t('切换模型失败')
    }

/**
 * Read the deployment default model — the selection a session that does not
 * exist yet will start with.
 *
 * A composer that paints before its session is created has no model directory
 * (the host resolves one per retained session scope), so a per-session switch is
 * impossible there. The host owns the default (`agentDefaultModel`) and writes
 * it after every session-level switch, so the seat drives that instead.
 */
function seatSaveDefaultModel(selection) {
      var body = { provider: selection.provider, model: selection.model }
      if (selection.reasoningEffort !== undefined) body.reasoningEffort = selection.reasoningEffort
      return Promise.resolve(fetch('/api/dsh-usage-stats/default-model', {
        method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body),
      }).then(readJson))
    }

function seatPrand(i, salt) {
      var x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
      return x - Math.floor(x)
    }

function SeatSlider(props) {
      var count = props.count
      var value = props.value
      var trackRef = React.useRef(null)
      var dragRectRef = React.useRef(null)
      var draggingRef = React.useRef(false)
      var dragVisualState = React.useState(false)
      var dragVisual = dragVisualState[0], setDragVisual = dragVisualState[1]
      var valueRef = React.useRef(value)
      valueRef.current = value
      var max = Math.max(count - 1, 1)
      var ratio = count > 1 ? Math.max(0, Math.min(1, value / max)) : 1
      var isMax = count > 1 && value === count - 1
      var tier = isMax ? 'max' : ratio >= 0.6 ? 'high' : ratio > 0 ? 'mid' : 'low'
      var pct = Math.round(ratio * 100) + '%'
      function posToIndex(clientX) {
        var el = trackRef.current
        if (!el) return valueRef.current
        var rect = dragRectRef.current || el.getBoundingClientRect()
        var pos = Math.min(1, Math.max(0, (clientX - rect.left - 13) / Math.max(rect.width - 26, 1)))
        return Math.round(pos * max)
      }
      function previewIndex(index) {
        if (index === valueRef.current) return
        valueRef.current = index
        props.onPreview(index)
      }
      var tickEls = []
      for (var i = 0; i < count; i++) {
        tickEls.push(React.createElement('span', {
          key: 't' + i,
          className: 'rs2-tick-shell',
          style: { '--rs2-p': String(count > 1 ? i / max : 0), '--rs2-delay': (i * 0.07).toFixed(2) + 's' },
        }, React.createElement('span', {
          className: 'rs2-tick' + (i <= value ? ' rs2-tick-on' : ''),
        })))
      }
      // Every level carries live particle motion; higher stops accelerate
      // screen-space particle velocity, increase density/glow, and shift the
      // active fill gradient smoothly along the palette progression.
      var fillStreamEls = []
      var starEls = []
      var ambientEls = []
      var speedTrackPerSec = 0.08 + Math.pow(ratio, 1.35) * 0.42
      if (ratio > 0) {
        var fillSpan = Math.max(0.24, 0.12 + 0.88 * ratio)
        var baseDuration = fillSpan / speedTrackPerSec
        var streamCount = Math.round(10 + ratio * 16)
        for (var s = 0; s < streamCount; s++) {
          var duration = baseDuration * (0.82 + seatPrand(s, 6) * 0.40)
          var dotRoll = seatPrand(s, 3)
          var dotSz = dotRoll < 0.48 ? 1.6 : dotRoll < 0.82 ? 2.3 : 3.0
          var dotAlpha = (0.58 + ratio * 0.24 + seatPrand(s, 9) * 0.18).toFixed(2)
          fillStreamEls.push(React.createElement('span', {
            key: 's' + s,
            className: 'rs2-stream',
            style: {
              '--rs2-y': (14 + seatPrand(s, 2) * 70).toFixed(1) + '%',
              '--rs2-size': dotSz.toFixed(1) + 'px',
              '--rs2-alpha': dotAlpha,
              '--rs2-duration': duration.toFixed(2) + 's',
              '--rs2-delay': (-seatPrand(s, 7) * duration).toFixed(2) + 's',
            },
          }, React.createElement('span', { className: 'rs2-stream-dot' })))
        }
        var starCount = Math.round(4 + ratio * 8)
        var twinkleBase = 3.2 - ratio * 1.4
        for (var st = 0; st < starCount; st++) {
          var starSz = seatPrand(st, 29) < 0.45 ? 1.8 : seatPrand(st, 29) < 0.82 ? 2.5 : 3.2
          var twinkleDur = twinkleBase * (0.85 + seatPrand(st, 19) * 0.35)
          starEls.push(React.createElement('span', {
            key: 'st' + st,
            className: 'rs2-star-speck',
            style: {
              left: (6 + seatPrand(st, 11) * 80).toFixed(1) + '%',
              top: (16 + seatPrand(st, 17) * 66).toFixed(1) + '%',
              '--rs2-star-sz': starSz.toFixed(1) + 'px',
              '--rs2-twinkle': twinkleDur.toFixed(2) + 's',
              animationDelay: (-seatPrand(st, 23) * twinkleDur).toFixed(2) + 's',
            },
          }))
        }
      } else {
        for (var a = 0; a < 8; a++) {
          var ambDur = 9.0 + seatPrand(a, 14) * 4.2
          ambientEls.push(React.createElement('span', {
            key: 'a' + a,
            className: 'rs2-stream rs2-stream-ambient',
            style: {
              '--rs2-y': (18 + seatPrand(a, 5) * 64).toFixed(1) + '%',
              '--rs2-size': (seatPrand(a, 8) < 0.6 ? 1.6 : 2.1) + 'px',
              '--rs2-alpha': (0.28 + seatPrand(a, 12) * 0.20).toFixed(2),
              '--rs2-duration': ambDur.toFixed(2) + 's',
              '--rs2-delay': (-seatPrand(a, 15) * ambDur).toFixed(2) + 's',
            },
          }, React.createElement('span', { className: 'rs2-stream-dot' })))
        }
      }
      var p = String(count > 1 ? value / max : 1)
      var kids = [React.createElement('div', { key: 'rail', className: 'rs2-rail' },
        ambientEls,
        React.createElement('div', { className: 'rs2-fill' }, fillStreamEls, starEls),
        tickEls)]
      kids.push(React.createElement('div', { key: 'thumb', className: 'rs2-knob', style: { borderRadius: '50%' } },
        React.createElement('svg', { viewBox: '0 0 24 24', width: '100%', height: '100%', 'aria-hidden': true },
          React.createElement('circle', { cx: 12, cy: 12, r: 11.2, fill: '#ffffff', stroke: 'rgba(15,23,42,.15)', strokeWidth: 0.9 }))))
      return React.createElement('div', {
        ref: trackRef,
        className: 'rs2-track' + (isMax ? ' rs2-max' : '') + (dragVisual ? ' rs2-dragging' : ''),
        'data-tier': tier,
        role: 'slider',
        'aria-label': t('推理强度'),
        'aria-valuemin': 0,
        'aria-valuemax': max,
        'aria-valuenow': value,
        style: { '--rs2-p': p, '--rs2-pct': pct },
        onPointerDown: function (event) {
          event.preventDefault()
          try { event.currentTarget.setPointerCapture(event.pointerId) } catch (error) { /* capture is best-effort */ }
          dragRectRef.current = trackRef.current ? trackRef.current.getBoundingClientRect() : null
          draggingRef.current = true
          setDragVisual(true)
          previewIndex(posToIndex(event.clientX))
        },
        onPointerMove: function (event) {
          if (!draggingRef.current) return
          previewIndex(posToIndex(event.clientX))
        },
        onPointerUp: function (event) {
          if (!draggingRef.current) return
          draggingRef.current = false
          setDragVisual(false)
          try { event.currentTarget.releasePointerCapture(event.pointerId) } catch (error) { /* capture is best-effort */ }
          var index = posToIndex(event.clientX)
          dragRectRef.current = null
          props.onCommit(index)
        },
        onLostPointerCapture: function () {
          draggingRef.current = false
          dragRectRef.current = null
          setDragVisual(false)
        },
      }, kids)
    }

/**
 * Last-resort guard: a composer seat that throws would be dropped from its slot
 * cell for the rest of the page life, and the cell would then render nothing at
 * all. Reporting the failure and painting a disabled trigger keeps the composer
 * honest instead of blank.
 */
function ModelSeat(props) {
  try {
    return ModelSeatBody(props)
  } catch (error) {
    seatDiag('seat/render-threw', { message: (error && error.message) || String(error) })
    console.warn('[dsh-usage-stats] 高级模型选择器: render failed', error)
    return React.createElement('button', { type: 'button', className: 'rs2-root rs2-trigger', disabled: true }, t('选择模型'))
  }
}

function ModelSeatBody(props) {
      useLocaleRevision()
      var store = props.store
      var state = React.useSyncExternalStore(
        function (onChange) { return store ? store.subscribe(onChange) : function () {} },
        function () { return store ? store.getSnapshot() : null },
      )
      // Render evidence: without it a seat that mounts and injects but paints
      // nothing is indistinguishable from one that never reached the composer.
      if (seatDiagSent < 30) {
        seatDiag('seat/render', {
          available: props.available !== false,
          store: !!store,
          state: !!state,
          status: state ? state.status : undefined,
          current: state && state.current ? state.current.model : null,
          groups: state && state.groups ? state.groups.length : undefined,
          locked: props.locked === true,
        })
      }
      React.useEffect(function () {
        if (props.available && store) props.load()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [props.available, !!store])
      var openState = React.useState(false)
      var open = openState[0]
      var setOpen = openState[1]
      var providerFilterState = React.useState(null)
      var providerFilter = providerFilterState[0]
      var setProviderFilter = providerFilterState[1]
      var provOpenState = React.useState(false)
      var provOpen = provOpenState[0]
      var setProvOpen = provOpenState[1]
      var provPinnedState = React.useState(false)
      var provPinned = provPinnedState[0]
      var setProvPinned = provPinnedState[1]
      var provLayoutState = React.useState({ side: 'right', width: 238, maxHeight: 440, top: 0 })
      var provLayout = provLayoutState[0]
      var setProvLayout = provLayoutState[1]
      var usageOpenState = React.useState(false)
      var usageOpen = usageOpenState[0]
      var setUsageOpen = usageOpenState[1]
      var usageLayoutState = React.useState({ side: 'left', width: 476, maxHeight: 300, top: 0 })
      var usageLayout = usageLayoutState[0]
      var setUsageLayout = usageLayoutState[1]
      var usageDataState = React.useState(seatUsagePreviewCache.data)
      var usageData = usageDataState[0]
      var setUsageData = usageDataState[1]
      var modelMetaState = React.useState(seatModelMetaCache.data)
      var modelMeta = modelMetaState[0]
      var setModelMeta = modelMetaState[1]
      var usageMetricState = React.useState('cost')
      var usageMetric = usageMetricState[0]
      var setUsageMetric = usageMetricState[1]
      var modelSearchState = React.useState('')
      var modelSearch = modelSearchState[0]
      var setModelSearch = modelSearchState[1]
      var provTimerRef = React.useRef(null)
      var usageTimerRef = React.useRef(null)
      var mountedRef = React.useRef(true)
      var listViewState = React.useState(function () {
        try {
          return typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('dshus.seatView.v1') === 'grid' ? 'grid' : 'list'
        } catch (e) { return 'list' }
      })
      var listView = listViewState[0]
      var setListView = listViewState[1]
      function toggleListView() {
        var next = listView === 'grid' ? 'list' : 'grid'
        setListView(next)
        try {
          if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
            window.localStorage.setItem('dshus.seatView.v1', next)
          }
        } catch (e) { /* ignore */ }
      }
      function clearProvTimer() {
        if (provTimerRef.current !== null) {
          if (typeof clearTimeout === 'function') clearTimeout(provTimerRef.current)
          provTimerRef.current = null
        }
      }
      function clearUsageTimer() {
        if (usageTimerRef.current !== null) {
          if (typeof clearTimeout === 'function') clearTimeout(usageTimerRef.current)
          usageTimerRef.current = null
        }
      }
      function measureFlyout(preferredWidth, preferredMaxHeight, opts) {
        var root = rootRef.current
        var menu = root && typeof root.querySelector === 'function' ? root.querySelector('.rs2-menu') : null
        return seatFlyoutLayout(menu, preferredWidth, preferredMaxHeight, opts)
      }
      function updateLayout(setter, next) {
        setter(function (prev) {
          if (prev && prev.side === next.side && prev.width === next.width && prev.maxHeight === next.maxHeight && prev.top === next.top) return prev
          return next
        })
      }
      function openProvFlyout(pin) {
        clearProvTimer()
        clearUsageTimer()
        setUsageOpen(false)
        var groupCount = state && Array.isArray(state.groups) ? state.groups.length : 0
        updateLayout(setProvLayout, measureFlyout(238, 440, { anchor: 'top', itemCount: groupCount }))
        setProvOpen(true)
        if (pin === true) setProvPinned(true)
      }
      function scheduleCloseProvFlyout() {
        clearProvTimer()
        if (provPinned) return
        if (typeof setTimeout === 'function') {
          provTimerRef.current = setTimeout(function () {
            provTimerRef.current = null
            setProvOpen(false)
          }, 140)
        } else {
          setProvOpen(false)
        }
      }
      function openUsagePreview() {
        clearUsageTimer()
        clearProvTimer()
        setProvOpen(false)
        setProvPinned(false)
        updateLayout(setUsageLayout, measureFlyout(476, 300))
        setUsageOpen(true)
        fetchSeatUsagePreview().then(function (body) {
          if (mountedRef.current && body) setUsageData(body)
        })
      }
      function scheduleCloseUsagePreview() {
        clearUsageTimer()
        if (typeof setTimeout === 'function') {
          usageTimerRef.current = setTimeout(function () {
            usageTimerRef.current = null
            setUsageOpen(false)
          }, 150)
        } else {
          setUsageOpen(false)
        }
      }
      React.useEffect(function () {
        mountedRef.current = true
        return function () {
          mountedRef.current = false
          clearProvTimer()
          clearUsageTimer()
        }
      }, [])
      var optState = React.useState(null)
      var opt = optState[0]
      var setOpt = optState[1]
      var failureState = React.useState(null)
      var failure = failureState[0]
      var setFailure = failureState[1]
      // Agent Teams state is kept beside the model-switch failure so both
      // outcomes use the same in-place alert row instead of closing the menu.
      var teamPendingState = React.useState(false)
      var teamPending = teamPendingState[0]
      var setTeamPending = teamPendingState[1]
      var teamConfirmState = React.useState(false)
      var teamConfirm = teamConfirmState[0]
      var setTeamConfirm = teamConfirmState[1]
      var teamFailureState = React.useState(null)
      var teamFailure = teamFailureState[0]
      var setTeamFailure = teamFailureState[1]
      var rootRef = React.useRef(null)
      var selectingRef = React.useRef(false)
      // Latest staged/committed context, read by handlers (outside click, trigger
      // click) that fire long after the render that registered them.
      var seatLive = React.useRef(null)
      var listRef = React.useRef(null)
      var provListRef = React.useRef(null)
      var autoRestoredSessionRef = React.useRef('')
      var useSeatLayoutEffect = React.useLayoutEffect || React.useEffect
      // Record active session model per-provider so switching back restores it;
      // keep global default intact unless it was empty (only explicit picks move global).
      React.useEffect(function () {
        var cur = state && state.current
        if (cur && cur.provider && cur.model && !state.defaultModel) {
          seatWriteLastModelPref(cur.provider, cur.model, cur.reasoningEffort, false)
        }
      }, [state && state.defaultModel, state && state.current && state.current.provider, state && state.current && state.current.model, state && state.current && state.current.reasoningEffort])
      // On a brand-new session with no projected model yet, restore the user's last
      // explicitly used model if it still exists in the catalog.
      React.useEffect(function () {
        if (!props.available || !state || state.status !== 'ready' || !Array.isArray(state.groups) || !state.groups.length) return
        var sid = String(props.sessionId || '__new__')
        if (autoRestoredSessionRef.current === sid) return
        var saved = seatResolveSelectionInGroups(state.groups, seatReadLastModelPref().global)
        if (!saved) return
        if (state.defaultModel === true) {
          autoRestoredSessionRef.current = sid
          var hostDef = seatCatalog.value && seatCatalog.value.default
          var matchesHost = hostDef && hostDef.provider === saved.provider && hostDef.model === saved.model && (hostDef.reasoningEffort || '') === (saved.reasoningEffort || '')
          if (!matchesHost && !seatDefaultChoices[props.sessionId]) {
            seatSaveDefaultModel(saved).then(function (resp) {
              if (resp && resp.ok !== false && resp.persisted !== false && seatCatalog.value) {
                seatCatalog.value.default = (resp && resp.selection) || saved
              }
            }).catch(function () {})
          }
          return
        }
        if (state.current === null && typeof props.select === 'function') {
          autoRestoredSessionRef.current = sid
          Promise.resolve(props.select(saved)).catch(function () {})
        }
      }, [props.available, props.sessionId, state && state.status, state && state.defaultModel, state && state.current, state && state.groups && state.groups.length])
      // Scroll the active provider cleanly into view when the provider flyout opens.
      useSeatLayoutEffect(function () {
        if (!provOpen) return
        var list = provListRef.current
        if (!list || typeof list.querySelector !== 'function') return
        var active = list.querySelector('[data-active="1"]')
        if (!active) return
        try {
          if (typeof active.getBoundingClientRect === 'function' && typeof list.getBoundingClientRect === 'function') {
            var lr = list.getBoundingClientRect()
            var ar = active.getBoundingClientRect()
            var targetTop = list.scrollTop + (ar.top - lr.top) - (list.clientHeight / 2) + (active.clientHeight / 2)
            list.scrollTop = Math.max(0, Math.round(targetTop))
          } else if (typeof active.scrollIntoView === 'function') {
            active.scrollIntoView({ block: 'center' })
          }
        } catch (error) { /* scrolling is cosmetic */ }
      }, [provOpen, providerFilter, state && state.current && state.current.provider])
      React.useEffect(function () {
        if (!open) return
        var list = listRef.current
        if (!list || typeof list.querySelector !== 'function') return
        var selected = list.querySelector('[data-selected="1"]')
        if (!selected) return
        try {
          var listRect = list.getBoundingClientRect()
          var selectedRect = selected.getBoundingClientRect()
          list.scrollTop = list.scrollTop + (selectedRect.top - listRect.top) - list.clientHeight / 2 + selected.clientHeight / 2
        } catch (error) { /* scrolling is cosmetic */ }
      }, [open, providerFilter, listView])
      React.useEffect(function () {
        if (!open) return
        fetchSeatModelMetadata(false).then(function (models) {
          if (mountedRef.current && models && typeof models === 'object') setModelMeta(models)
        })
      }, [open])
      /**
       * Keep the popover inside the viewport on narrow screens.
       *
       * The menu's CSS anchor follows the trigger center. Re-measure before
       * paint when it opens or the model directory changes, then shift only if
       * that centered box crosses a viewport edge. Height is capped on short windows.
       */
      useSeatLayoutEffect(function () {
        if (!open) return undefined
        var root = rootRef.current
        if (!root || typeof root.querySelector !== 'function') return undefined
        var win = (typeof window !== 'undefined' ? window : undefined)
        if (!win || typeof win.addEventListener !== 'function') return undefined
        var apply = function () {
          var menu = root.querySelector('.rs2-menu')
          if (!menu || typeof menu.getBoundingClientRect !== 'function' || !menu.style) return
          // Reset first so the measurement reflects the centered CSS anchor,
          // not a previous clamp (the effect re-runs on resize).
          menu.style.transform = ''
          menu.style.maxHeight = ''
          try {
            var rect = menu.getBoundingClientRect()
            var fix = seatClamp(rect, win.innerWidth, win.innerHeight)
            if (fix.shift) menu.style.transform = 'translateX(calc(-50% + ' + fix.shift + 'px))'
            if (fix.maxHeight) menu.style.maxHeight = fix.maxHeight + 'px'
            if (provOpen) updateLayout(setProvLayout, seatFlyoutLayout(menu, 238, 440, { anchor: 'top', itemCount: state && Array.isArray(state.groups) ? state.groups.length : 0 }))
            if (usageOpen) updateLayout(setUsageLayout, seatFlyoutLayout(menu, 476, 300, { anchor: 'bottom' }))
          } catch (error) { /* clamping is cosmetic */ }
        }
        apply()
        win.addEventListener('resize', apply)
        return function () { win.removeEventListener('resize', apply) }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [open, providerFilter, listView, state, provOpen, usageOpen])
      React.useEffect(function () {
        if (!open) return undefined
        var onDown = function (event) {
          if (rootRef.current && !rootRef.current.contains(event.target)) closeSeat()
        }
        if (typeof document === 'undefined') return undefined
        document.addEventListener('mousedown', onDown)
        return function () { document.removeEventListener('mousedown', onDown) }
      }, [open])
      if (!props.available || !store || !state) return null
      var current = state.current || null
      var groups = state.groups || []
      var model = current ? seatFindEntry(groups, current.provider, current.model) : undefined
      var displayName = current ? ((model && model.name) || current.model) : ''
      var reasoning = (current && model) ? model.reasoning : undefined
      var effLabel
      var effMax = false
      var stops = []
      var value = 0
      var committedIdx = 0
      if (current && reasoning && reasoning.efforts && reasoning.efforts.length > 0) {
        stops = seatEffortStops(reasoning)
        var idx = -1
        for (var si = 0; si < stops.length; si++) { if (stops[si].id === current.reasoningEffort) { idx = si; break } }
        if (idx === -1 && reasoning.defaultEffort !== undefined) {
          for (var sj = 0; sj < stops.length; sj++) { if (stops[sj].id === reasoning.defaultEffort) { idx = sj; break } }
        }
        if (idx === -1) idx = 0
        committedIdx = idx
        value = opt && opt.provider === current.provider && opt.model === current.model && opt.value !== idx ? opt.value : idx
        if (stops[committedIdx]) {
          effLabel = stops[committedIdx].label
          effMax = stops.length > 1 && committedIdx === stops.length - 1
        }
      }
      /**
       * Dismiss the popover, and with it the staged level.
       *
       * Picking a stop only stages it: the slider stays open so the user can
       * keep sliding, and the value is written when the picker is dismissed
       * (outside click or a second click on the trigger). That keeps the
       * composer readout quiet until the choice is actually finished.
       */
      function closeSeat() {
        var live = seatLive.current || {}
        clearProvTimer()
        clearUsageTimer()
        setOpen(false)
        setProvOpen(false)
        setProvPinned(false)
        setUsageOpen(false)
        setModelSearch('')
        setProviderFilter(null)
        setTeamConfirm(false)
        if (!live.current || typeof live.commit !== 'function') return
        if (selectingRef.current) return
        var stop = (live.stops || [])[live.value]
        if (!stop) return
        var sameStop = live.value === live.committed && !(live.staged && live.current.reasoningEffort !== stop.id)
        if (sameStop) return
        var selection = { provider: live.current.provider, model: live.current.model }
        if (stop.id !== undefined) selection.reasoningEffort = stop.id
        live.commit(selection)
      }
      function commitSelection(selection) {
        selectingRef.current = true
        setFailure(null)
        // The host reports a failed switch as a result, not as a throw — and a
        // switch that silently does nothing is indistinguishable from a broken
        // selector, so keep the menu open and show what the host said.
        return Promise.resolve(props.select(selection)).then(function (result) {
          if (result !== false && !(result && result.ok === false)) {
            setOpt(null)
            seatWriteLastModelPref(selection.provider, selection.model, selection.reasoningEffort, true)
            if (seatCatalog.value) seatCatalog.value.default = selection
            if (!state.defaultModel && typeof fetch === 'function') {
              seatSaveDefaultModel(selection).catch(function () {})
            }
            return
          }
          setFailure({ text: seatFailureText(result), selection: selection })
          setOpen(true)
        }, function (error) {
          setFailure({ text: seatFailureText(error), selection: selection })
          setOpen(true)
        }).finally(function () {
          selectingRef.current = false
          setOpt(null)
        })
      }
      var effortPane = stops.length > 0
      // Default to the current model's provider so only same-provider models appear
      // when opening, while the top bar lets the user switch providers in one click.
      var activeGroup = null
      if (providerFilter) {
        activeGroup = groups.find(function (g) { return g.id === providerFilter }) || null
      }
      if (!activeGroup && current && current.provider) {
        activeGroup = groups.find(function (g) { return g.id === current.provider }) || null
      }
      if (!activeGroup && groups.length > 0) activeGroup = groups[0]
      var activeProviderId = activeGroup ? activeGroup.id : ''
      var visibleGroups = activeGroup ? [activeGroup] : groups
      // Fresh context for closeSeat(): it runs from a document listener that was
      // registered on the render that opened the popover, so it cannot read this
      // render's closures directly.
      var staged = !!(opt && current && opt.provider === current.provider && opt.model === current.model)
      seatLive.current = { current: current, stops: stops, value: value, committed: committedIdx, staged: staged, commit: commitSelection }
      function commitStop(i) {
        // Staging only: the popover stays open (see closeSeat) so the model and
        // level readout under it does not flip on every slider move.
        if (!current || !stops[i]) { setOpt(null); return }
        setOpt({ provider: current.provider, model: current.model, value: i })
      }
      /**
       * Write the session's Agent Teams selection.
       *
       * `next` is the value to save. The host returns `{ ok, error }`; an error
       * string is surfaced in the same alert row as a failed model switch so
       * the click never looks dead.
       */
      function toggleTeam(next, needsConfirm) {
        if (!props.team || typeof props.team.setEnabled !== 'function') {
          setTeamFailure(t('当前宿主不支持智能体团队协作'))
          return
        }
        if (!next && needsConfirm) {
          setTeamConfirm(true)
          return
        }
        setTeamConfirm(false)
        setTeamFailure(null)
        setTeamPending(true)
        Promise.resolve().then(function () {
          return props.team.setEnabled(props.sessionId, next)
        }).then(function (failure) {
          if (failure) setTeamFailure(t('切换智能体团队协作失败：{message}', { message: failure }))
        }, function (error) {
          setTeamFailure(t('切换智能体团队协作失败：{message}', { message: (error && error.message) || String(error) }))
        }).finally(function () {
          setTeamPending(false)
        })
      }
      function pickModel(group, entry, preferredEffort) {
        setOpt(null)
        setProviderFilter(group.id)
        var selection = { provider: group.id, model: entry.id }
        if (preferredEffort !== undefined && String(preferredEffort).toLowerCase() !== 'auto') selection.reasoningEffort = preferredEffort
        else if (entry.reasoning && entry.reasoning.defaultEffort !== undefined && String(entry.reasoning.defaultEffort).toLowerCase() !== 'auto') selection.reasoningEffort = entry.reasoning.defaultEffort
        commitSelection(selection)
      }
      var body
      // Shared by both panes. The official team switch lives in the model menu
      // this seat replaces, so the entry must also be reachable from the model
      // list: models without an effort ladder never open the slider pane.
      var teamBadge = typeof props.useProjection === 'function' && props.team && typeof props.team.setEnabled === 'function'
        ? React.createElement(SeatTeamBadge, {
          sessionId: props.sessionId,
          useProjection: props.useProjection,
          useSession: props.useSession,
          useSessions: props.useSessions,
          locked: props.locked,
          pending: teamPending,
          onToggle: toggleTeam,
        })
        : null
      // A disable after the session used a model can break prompt-cache reuse;
      // ask before writing the change, like the official switch.
      var teamConfirmRow = teamConfirm ? React.createElement('div', { className: 'rs2-teamconfirm', role: 'group', 'aria-label': t('停用智能体团队协作') },
        React.createElement('span', { className: 'rs2-teamconfirm-text' }, t('停用后可能影响缓存复用并增加后续 Token 开销')),
        React.createElement('div', { className: 'rs2-teamconfirm-actions' },
          React.createElement('button', { type: 'button', className: 'rs2-teamconfirm-btn', onClick: function () { setTeamConfirm(false) } }, t('取消')),
          React.createElement('button', { type: 'button', className: 'rs2-teamconfirm-btn rs2-teamconfirm-ok', onClick: function () { toggleTeam(false, false) } }, t('停用')))) : null
      var viewToggleBtn = React.createElement('button', {
        type: 'button',
        className: 'rs2-view-toggle',
        'aria-label': t('切换晶格视图'),
        'aria-pressed': listView === 'grid',
        'data-dshus-tip': t(listView === 'grid' ? '切换为列表视图' : '切换为晶格视图'),
        onClick: toggleListView,
      }, React.createElement('svg', { viewBox: '0 0 16 16', width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': 'true' },
        listView === 'grid'
          ? React.createElement('path', { d: 'M3 4.5h10M3 8h10M3 11.5h10', strokeLinecap: 'round' })
          : React.createElement(React.Fragment, null,
            React.createElement('rect', { x: 2.5, y: 2.5, width: 4.5, height: 4.5, rx: 1.2 }),
            React.createElement('rect', { x: 9, y: 2.5, width: 4.5, height: 4.5, rx: 1.2 }),
            React.createElement('rect', { x: 2.5, y: 9, width: 4.5, height: 4.5, rx: 1.2 }),
            React.createElement('rect', { x: 9, y: 9, width: 4.5, height: 4.5, rx: 1.2 }))))
      var levelRatio = stops.length > 1 ? Math.max(0, Math.min(1, value / (stops.length - 1))) : 1
      var levelMax = stops.length > 1 && value === stops.length - 1
      var levelTier = levelMax ? 'max' : levelRatio >= 0.6 ? 'high' : levelRatio > 0 ? 'mid' : 'low'
      var levelPct = Math.round(levelRatio * 100) + '%'
      function entryEffortHint(entry, isSelected) {
        if (!entry || !entry.reasoning || !entry.reasoning.efforts || !entry.reasoning.efforts.length) return null
        if (isSelected) {
          var curStop = stops[value] || {}
          var curLabel = curStop.label || effLabel
          if (!curLabel) return null
          var curTier = (levelMax || /^(?:high|xhigh|max|extra)/i.test(String(curStop.id || curLabel))) ? 'max' : 'mid'
          return { label: curLabel, max: curTier === 'max', tier: curTier, muted: false }
        }
        var defId = entry.reasoning.defaultEffort
        if (defId === undefined || String(defId).toLowerCase() === 'auto') return null
        var matched = entry.reasoning.efforts.find(function (x) { return x.id === defId })
        var defLabel = seatEffortLabel(defId, (matched && matched.name) || defId)
        if (!defLabel) return null
        var defTier = /^(?:high|xhigh|max|extra)/i.test(String(defId)) ? 'max' : 'mid'
        return { label: defLabel, max: defTier === 'max', tier: defTier, muted: true }
      }
      var queryText = modelSearch.trim().toLowerCase()
      function matchesModelQuery(entry) {
        if (!queryText) return true
        var nm = String((entry && entry.name) || '').toLowerCase()
        var eid = String((entry && entry.id) || '').toLowerCase()
        return nm.indexOf(queryText) !== -1 || eid.indexOf(queryText) !== -1
      }
      function renderModelEntry(group, entry, showProviderSuffix) {
        var isSelected = !!current && current.provider === group.id && current.model === entry.id
        var hint = entryEffortHint(entry, isSelected)
        var entryMeta = modelMeta && group ? modelMeta[group.id + ':' + entry.id] : null
        var vision = entrySupportsVision(entry, entryMeta)
        var ctxWindow = entryContextWindow(group, entry, modelMeta)
        var ctxText = ctxWindow ? formatContextWindow(ctxWindow) : ''
        var ctxPill = ctxText
          ? React.createElement('span', { className: 'rs2-ctx-pill', 'data-dshus-tip': t('上下文长度：{tokens}', { tokens: fmtExact(ctxWindow) }) }, ctxText)
          : null
        var label = entry.name || entry.id
        if (listView === 'grid') {
          var meta = modelElementMeta(label)
          return React.createElement('button', {
            key: group.id + ':' + entry.id,
            type: 'button',
            className: 'rs2-tile',
            style: { '--rs2-tile-tone': meta.tone },
            'data-selected': isSelected ? '1' : '0',
            'data-dshus-tip': showProviderSuffix ? (group.name || group.id) + ' · ' + label : label,
            onClick: function () { pickModel(group, entry) },
          },
            React.createElement('span', { className: 'rs2-tile-head' },
              React.createElement(ModelBrandIcon, { name: label, provider: group.id, size: 16 }),
              React.createElement('span', { className: 'rs2-tile-badges' },
                vision ? React.createElement('span', { className: 'rs2-cap-pill', 'data-dshus-tip': t('支持视觉输入') }, t('视觉')) : null,
                ctxPill,
                hint ? React.createElement('span', { className: 'rs2-tile-tag' }, hint.label) : null)),
            React.createElement('span', { className: 'rs2-tile-name' }, label))
        }
        return React.createElement('button', {
          key: group.id + ':' + entry.id,
          type: 'button',
          className: 'rs2-option',
          'data-selected': isSelected ? '1' : '0',
          onClick: function () { pickModel(group, entry) },
        },
          React.createElement(ModelBrandIcon, { name: label, provider: group.id, size: 15 }),
          React.createElement('span', { className: 'rs2-optname' }, label),
          (vision || ctxPill || hint) ? React.createElement('span', { className: 'rs2-opt-meta' },
            vision ? React.createElement('span', { className: 'rs2-cap-pill', 'data-dshus-tip': t('支持视觉输入') }, t('视觉')) : null,
            ctxPill,
            hint ? React.createElement('span', { className: 'rs2-opt-effort' + (hint.max ? ' rs2-effort-max' : '') + (hint.muted ? ' rs2-opt-effort-muted' : '') }, hint.label) : null) : null,
          isSelected ? React.createElement('span', { className: 'rs2-check' }, React.createElement(SeatCheckIcon, null)) : null)
      }
      var activeMatches = activeGroup ? (activeGroup.models || []).filter(matchesModelQuery) : []
      var crossProviderMatches = []
      if (queryText && activeMatches.length === 0) {
        groups.forEach(function (group) {
          if (activeGroup && group.id === activeGroup.id) return
          var hits = (group.models || []).filter(matchesModelQuery)
          if (hits.length > 0) crossProviderMatches.push({ group: group, models: hits })
        })
      }
      var providerFlyoutEl = provOpen && groups.length > 0
        ? React.createElement('div', {
          className: 'rs2-prov-flyout',
          'data-side': provLayout.side,
          style: { width: provLayout.width + 'px', maxHeight: provLayout.maxHeight + 'px', top: (provLayout.top || 0) + 'px' },
          onMouseEnter: function () { clearProvTimer() },
          onMouseLeave: scheduleCloseProvFlyout,
        },
          React.createElement('div', { className: 'rs2-prov-flyout-list', ref: provListRef, role: 'listbox', 'aria-label': t('全部供应商') },
            groups.map(function (group) {
              var isActive = group.id === activeProviderId
              var count = Array.isArray(group.models) ? group.models.length : 0
              var marks = providerModelMarks(group, 24)
              var shownMarks = marks.slice(0, 5)
              var marksClipped = marks.length > shownMarks.length
              return React.createElement('button', {
                key: group.id,
                type: 'button',
                role: 'option',
                className: 'rs2-prov-item',
                'data-provider': group.id,
                'data-active': isActive ? '1' : '0',
                'aria-selected': isActive,
                'aria-pressed': isActive,
                onClick: function () {
                  setProviderFilter(group.id)
                  setModelSearch('')
                  setProvOpen(false)
                  setProvPinned(false)
                  if (current && current.provider === group.id) return
                  var models = Array.isArray(group.models) ? group.models : []
                  if (models.length === 0) return
                  var pref = seatReadLastModelPref()
                  var savedForProvider = pref.byProvider && pref.byProvider[group.id]
                  var chosen = (savedForProvider && models.find(function (m) { return m.id === savedForProvider.model })) || models[0]
                  var chosenEffort
                  if (savedForProvider && savedForProvider.model === chosen.id && savedForProvider.reasoningEffort !== undefined && chosen.reasoning && Array.isArray(chosen.reasoning.efforts)) {
                    if (chosen.reasoning.efforts.some(function (x) { return x.id === savedForProvider.reasoningEffort })) {
                      chosenEffort = savedForProvider.reasoningEffort
                    }
                  }
                  pickModel(group, chosen, chosenEffort)
                },
              },
                React.createElement(ProviderBrandIcon, { id: group.id, name: group.name, size: 15 }),
                React.createElement('span', { className: 'rs2-prov-item-name' }, group.name || group.id),
                React.createElement('span', { className: 'rs2-prov-item-spacer' }),
                shownMarks.length > 0 ? React.createElement('span', {
                  className: 'rs2-prov-marks' + (marksClipped ? ' rs2-prov-marks-clipped' : ''),
                  'data-dshus-tip': t('{count} 个模型', { count: count }),
                  'aria-hidden': true,
                }, shownMarks.map(function (mark) {
                  return React.createElement(ModelBrandIcon, { key: mark.key, name: mark.name, provider: group.id, size: 14 })
                })) : null,
                React.createElement('span', { className: 'rs2-prov-count' }, count),
                isActive ? React.createElement('span', { className: 'rs2-check' }, React.createElement(SeatCheckIcon, null)) : null)
            })),
          React.createElement('div', { className: 'rs2-prov-footer' },
            React.createElement('button', {
              type: 'button',
              className: 'rs2-prov-footer-btn',
              onClick: function () { closeSeat(); openUsageSettings('quota') },
            },
              React.createElement('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round', 'aria-hidden': true },
                React.createElement('path', { d: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11' }),
                React.createElement('circle', { cx: 5.5, cy: 4.5, r: 1.4, fill: 'currentColor', stroke: 'none' }),
                React.createElement('circle', { cx: 10.5, cy: 8, r: 1.4, fill: 'currentColor', stroke: 'none' }),
                React.createElement('circle', { cx: 6.8, cy: 11.5, r: 1.4, fill: 'currentColor', stroke: 'none' })),
              React.createElement('span', null, t('配额与设置')),
              React.createElement('span', { className: 'rs2-usage-link-chev', 'aria-hidden': true }, '›'))))
        : null
      var activeCount = activeGroup && Array.isArray(activeGroup.models) ? activeGroup.models.length : 0
      body = React.createElement(React.Fragment, null,
        activeGroup ? React.createElement('div', { className: 'rs2-prov-header' },
          React.createElement('button', {
            type: 'button',
            className: 'rs2-prov-trigger',
            'aria-expanded': provOpen,
            'aria-haspopup': 'listbox',
            'aria-label': t('切换供应商'),
            onMouseEnter: function () { openProvFlyout(false) },
            onMouseLeave: scheduleCloseProvFlyout,
            onClick: function (event) {
              event.stopPropagation()
              clearProvTimer()
              if (provOpen && provPinned) {
                setProvOpen(false)
                setProvPinned(false)
              } else {
                openProvFlyout(true)
              }
            },
          },
            React.createElement(ProviderBrandIcon, { id: activeGroup.id, name: activeGroup.name, size: 16 }),
            React.createElement('span', { className: 'rs2-prov-cur-name' }, activeGroup.name || activeGroup.id),
            React.createElement('span', { className: 'rs2-prov-count', 'data-dshus-tip': t('{count} 个模型', { count: activeCount }) }, activeCount),
            React.createElement('span', { className: 'rs2-prov-chev', 'aria-hidden': true }, React.createElement(SeatCaretIcon, null))),
        ) : null,
        providerFlyoutEl,
        React.createElement('div', { className: 'rs2-listhead rs2-model-subheader' },
          React.createElement('span', { className: 'rs2-model-kicker' }, t('模型')),
          React.createElement('div', { className: 'rs2-search-wrap' },
            React.createElement('svg', { viewBox: '0 0 16 16', width: 12.5, height: 12.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': true },
              React.createElement('circle', { cx: 7, cy: 7, r: 4.5 }),
              React.createElement('path', { d: 'M10.5 10.5L14 14' })),
            React.createElement('input', {
              type: 'text',
              className: 'rs2-search-input',
              value: modelSearch,
              placeholder: t('搜索模型…'),
              'aria-label': t('搜索模型'),
              onChange: function (event) { setModelSearch(event.target.value) },
            }),
            modelSearch ? React.createElement('button', {
              type: 'button',
              className: 'rs2-search-clear',
              'aria-label': t('清空搜索'),
              onClick: function () { setModelSearch('') },
            }, '×') : null),
          viewToggleBtn,
        ),
        React.createElement('div', { className: 'rs2-list', ref: listRef },
          visibleGroups.length === 0 ? React.createElement('div', { className: 'rs2-grouptitle' }, state.status === 'error' ? t('模型目录加载失败') : t('加载中…')) : null,
          activeGroup && activeMatches.length > 0
            ? (listView === 'grid'
              ? React.createElement('div', { className: 'rs2-grid' }, activeMatches.map(function (entry) { return renderModelEntry(activeGroup, entry, false) }))
              : React.createElement('div', { key: activeGroup.id }, activeMatches.map(function (entry) { return renderModelEntry(activeGroup, entry, false) })))
            : null,
          activeGroup && queryText && activeMatches.length === 0 && crossProviderMatches.length > 0
            ? React.createElement(React.Fragment, null,
              React.createElement('div', { className: 'rs2-search-cross' }, t('跨供应商匹配')),
              crossProviderMatches.map(function (bucket) {
                return React.createElement('div', { key: bucket.group.id },
                  React.createElement('div', { className: 'rs2-grouptitle' }, bucket.group.name || bucket.group.id),
                  listView === 'grid'
                    ? React.createElement('div', { className: 'rs2-grid' }, bucket.models.map(function (entry) { return renderModelEntry(bucket.group, entry, true) }))
                    : bucket.models.map(function (entry) { return renderModelEntry(bucket.group, entry, true) }))
              }))
            : null,
          activeGroup && queryText && activeMatches.length === 0 && crossProviderMatches.length === 0
            ? React.createElement('div', { className: 'rs2-search-empty' }, t('未找到匹配模型'))
            : null,
        ),
        effortPane ? React.createElement('div', { className: 'rs2-effort-card', 'data-max': levelMax ? '1' : '0', 'data-tier': levelTier, style: { '--rs2-pct': levelPct } },
          React.createElement('div', { className: 'rs2-effort-head' },
            React.createElement('div', { className: 'rs2-effort-left' },
              React.createElement('span', { className: 'rs2-effort-title' }, t('推理等级')),
              teamBadge ? React.createElement('span', { className: 'rs2-effort-val rs2-curlevel' + (levelMax ? ' rs2-curlevel-max' : '') }, (stops[value] || {}).label || effLabel) : null),
            teamBadge
              ? React.createElement('div', { className: 'rs2-effort-right' }, teamBadge)
              : React.createElement('span', { className: 'rs2-effort-val rs2-curlevel' + (levelMax ? ' rs2-curlevel-max' : '') }, (stops[value] || {}).label || effLabel),
          ),
          teamConfirmRow,
          React.createElement('div', { className: 'rs2-sliderbox' },
            React.createElement(SeatSlider, {
              count: stops.length,
              value: value,
              onPreview: function (i) { if (current) setOpt({ provider: current.provider, model: current.model, value: i }) },
              onCommit: function (i) { commitStop(i) },
            }),
          ),
        ) : (teamBadge ? React.createElement('div', { className: 'rs2-effort-card rs2-effort-team-only' },
          React.createElement('div', { className: 'rs2-effort-head' },
            React.createElement('span', { className: 'rs2-effort-title' }, t('团队协作')),
            React.createElement('div', { className: 'rs2-effort-right' }, teamBadge)),
          teamConfirmRow) : null),
        React.createElement('button', {
          type: 'button',
          className: 'rs2-usage-link',
          'aria-expanded': usageOpen,
          onMouseEnter: openUsagePreview,
          onMouseLeave: scheduleCloseUsagePreview,
          onClick: function () { closeSeat(); setDashboardOpen(true) },
        },
          React.createElement('svg', { viewBox: '0 0 18 18', width: 15, height: 15, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
            React.createElement('path', { d: 'M3.2 13.3A6.8 6.8 0 1 1 14.8 13.3' }),
            React.createElement('path', { d: 'M9 10.6L12.1 7.2' }),
            React.createElement('circle', { cx: 9, cy: 10.8, r: 1.15, fill: 'currentColor', stroke: 'none' })),
          React.createElement('span', null, t('查看用量明细')),
          React.createElement('span', { className: 'rs2-usage-link-chev', 'aria-hidden': true }, '›')),
        usageOpen ? React.createElement('div', {
          className: 'rs2-usage-flyout',
          'data-side': usageLayout.side,
          'data-narrow': usageLayout.width < 360 ? '1' : '0',
          style: { width: usageLayout.width + 'px', maxHeight: usageLayout.maxHeight + 'px' },
          onMouseEnter: function () { clearUsageTimer() },
          onMouseLeave: scheduleCloseUsagePreview,
        }, React.createElement(SeatUsageThumbnail, {
          data: usageData,
          metric: usageMetric,
          narrow: usageLayout.width < 360,
          onSelectMetric: setUsageMetric,
          onOpenFull: function () { closeSeat(); setDashboardOpen(true) },
        })) : null,
      )
      // While the popover is open with an effort ladder, keep the trigger quiet
      // so the readout does not jump mid-slide; once dismissed, restore model + level.
      var askingLevel = open && effortPane
      var triggerText = askingLevel ? t('选择推理强度') : (current ? displayName : t('选择模型'))
      var triggerEffort = !askingLevel && reasoning && effLabel
        ? React.createElement('span', { className: 'rs2-trigger-effort' + (effMax ? ' rs2-effort-max' : '') }, effLabel)
        : null
      return React.createElement('div', { className: 'rs2-root', ref: rootRef },
        React.createElement('button', {
          type: 'button',
          className: 'rs2-trigger',
          'aria-expanded': open,
          disabled: props.locked === true,
          onMouseEnter: function () {
            if (!open) fetchSeatModelMetadata(false).then(function (models) {
              if (mountedRef.current && models && typeof models === 'object') setModelMeta(models)
            })
          },
          onClick: function () {
            setFailure(null)
            setTeamFailure(null)
            setTeamConfirm(false)
            if (open) { closeSeat(); return }
            setOpt(null)
            setModelSearch('')
            setProvOpen(false)
            setProvPinned(false)
            setUsageOpen(false)
            setProviderFilter(null)
            if (props.available) props.load()
            fetchSeatModelMetadata(false).then(function (models) {
              if (mountedRef.current && models && typeof models === 'object') setModelMeta(models)
            })
            setOpen(true)
          },
        },
          // Compact-mode glyph first, exactly like the official seat: the host
          // row toggles the two display variables defined above, so this icon
          // appears only when the composer cannot fit the text.
          React.createElement('span', { className: 'rs2-trigger-icon', 'aria-hidden': true }, React.createElement(SeatDataIcon, null)),
          current && !askingLevel ? React.createElement(ModelBrandIcon, { name: displayName || current.model, provider: current.provider, size: 15, className: 'rs2-trigger-brand' }) : null,
          React.createElement('span', { className: 'rs2-trigger-name' }, triggerText),
          // The level rides right behind the model name: no reserved width, so
          // there is no dead space between the two texts.
          triggerEffort,
          // Collapsed state mirrors the team setting without displacing the
          // chevron: the collapse key stays the rightmost element.
          !open && typeof props.useProjection === 'function'
            ? React.createElement(SeatTeamMark, { useProjection: props.useProjection })
            : null,
          React.createElement(SeatChevron, { open: open })),
        open && React.createElement('div', { className: 'rs2-menu' + (listView === 'grid' ? ' rs2-menu-unified rs2-menu-grid' : ' rs2-menu-unified') },
          failure ? React.createElement('div', { className: 'rs2-error', role: 'alert' },
            React.createElement('span', { className: 'rs2-error-text' }, failure.text),
            React.createElement('button', {
              type: 'button',
              className: 'rs2-retry',
              onClick: function () {
                // Retry the rejected switch itself; only fall back to reloading
                // the catalog when the failure carried no selection.
                var rejected = failure
                setFailure(null)
                if (rejected.selection) commitSelection(rejected.selection)
                else if (props.available) props.load()
              },
            }, t('重试'))) : null,
          teamFailure ? React.createElement('div', { className: 'rs2-error', role: 'alert' },
            React.createElement('span', { className: 'rs2-error-text' }, teamFailure)) : null,
          state.defaultModel === true ? React.createElement('div', { className: 'rs2-hint' }, t('新会话默认模型，创建后生效')) : null,
          body))
    }

function seatDisposer() {
      // `stores` holds every per-session seat store the seat minted, so unmounting
      // the selector also stops their pending resolve timers and mirroring.
      var state = { disposed: false, disposer: undefined, fiber: undefined, stores: [], timers: [] }
      function dispose() {
        if (state.disposed) return
        state.disposed = true
        if (typeof state.disposer === 'function') state.disposer()
        // The registration is owned by the seat's child fiber, so disposing it
        // also releases the slot controller — including when the fiber was
        // still waiting for its services.
        if (state.fiber && typeof state.fiber.dispose === 'function') {
          try {
            var pending = state.fiber.dispose()
            if (pending && typeof pending.catch === 'function') pending.catch(function () {})
          } catch (error) { /* fiber already disposed */ }
        }
        state.timers.slice().forEach(function (stop) {
          try { if (typeof stop === 'function') stop() } catch (error) { /* timer already fired */ }
        })
        state.timers.length = 0
        state.stores.slice().forEach(function (store) {
          try { store.dispose() } catch (error) { /* store already disposed */ }
        })
        state.stores.length = 0
      }
      return {
        state: state,
        dispose: dispose,
      }
    }

// A brand-new session paints the composer seat before its session scope is
// retained, and `modelDirectories.directoryFor(sessionId)` fails loud on
// unknown sessions ("resolved no scope" / "resolved no binding"). The host
// caches every inject result per session binding and permanently abdicates any
// entry that throws while rendering, so neither throwing nor answering
// "unavailable" from `inject` is survivable: both leave the composer model area
// empty for the rest of that session. The seat therefore hands the component a
// live store that starts pending, resolves once the session's scope exists, and
// notifies on every transition — the trigger paints immediately and fills in
// the real model as soon as the directory can be resolved.
var SEAT_RESOLVE_ATTEMPTS = 48
var SEAT_RESOLVE_DELAY = 90

var SEAT_PENDING_SNAPSHOT = {
  current: null,
  routable: null,
  groups: [],
  failures: [],
  status: 'loading',
  pending: null,
  error: null,
}

var SEAT_UNRESOLVED_SNAPSHOT = {
  current: null,
  routable: null,
  groups: [],
  failures: [],
  status: 'error',
  pending: null,
  error: 'model directory unresolved',
}

// One catalog per host generation, mirroring the official `ModelCatalogDirectory`.
// The catalog is the only model source that needs no session scope, so it is what
// a brand-new session can render at all; sharing it also keeps every seat from
// repeating the same remote call.
var SEAT_CATALOG_TTL = 15000

var seatCatalog = { owner: null, value: null, status: 'idle', error: null, at: 0 }
var seatCatalogWatchers = []

// Deployment default written by a seat, keyed by session: rebuilding the seat for
// the same session must show the pick instead of snapping back to the config value.
var seatDefaultChoices = {}

var seatCatalogLogged = ''

function seatCatalogNotify() {
  var stamp = seatCatalog.status + '|' + (seatCatalog.error || '')
  if (stamp !== seatCatalogLogged) {
    seatCatalogLogged = stamp
    seatDiag('seat/catalog', { status: seatCatalog.status, error: seatCatalog.error || null })
  }
  seatCatalogWatchers.slice().forEach(function (fn) {
    try { fn() } catch (error) { console.warn('[dsh-usage-stats] 高级模型选择器: catalog watcher failed', error) }
  })
}

/**
 * Pull the host-generation model catalog through the shared remote namespace.
 *
 * @param remote - the `remote` client namespace (`ctx.get('remote')`).
 * @param force - reload even when a ready catalog is already cached.
 */
function seatCatalogLoad(remote, force) {
  if (remote === null || remote === undefined) {
    seatCatalog.status = 'error'
    seatCatalog.error = 'remote namespace unavailable'
    seatCatalogNotify()
    return
  }
  var session = remote.session
  if (!session || typeof session.modelCatalog !== 'function') {
    // Not transient: without the namespace there is nothing to retry, so say so
    // instead of leaving a brand-new session on "loading" forever.
    seatCatalog.status = 'error'
    seatCatalog.error = 'model catalog unavailable in this host'
    seatCatalogNotify()
    return
  }
  // The catalog belongs to a host generation: a different remote namespace means
  // a different host, so the cached view must not bleed across.
  if (seatCatalog.owner !== remote) {
    seatCatalog.owner = remote
    seatCatalog.value = null
    seatCatalog.status = 'idle'
    seatCatalog.error = null
    seatCatalog.at = 0
  }
  if (seatCatalog.status === 'loading') return
  if (force !== true && seatCatalog.status === 'ready' && seatCatalog.value !== null) return
  seatCatalog.status = 'loading'
  seatCatalog.error = null
  seatCatalogNotify()
  var pending
  try {
    pending = session.modelCatalog()
  } catch (error) {
    seatCatalog.status = 'error'
    seatCatalog.error = (error && error.message) || String(error)
    seatCatalogNotify()
    return
  }
  Promise.resolve(pending).then(function (response) {
    if (!response || !response.ok) {
      var failure = response && response.error
      seatCatalog.status = 'error'
      seatCatalog.error = failure && failure.code ? failure.code + ': ' + failure.message : 'model catalog unavailable'
      seatCatalogNotify()
      return
    }
    seatCatalog.value = response.value || null
    seatCatalog.status = seatCatalog.value === null ? 'error' : 'ready'
    seatCatalog.error = seatCatalog.value === null ? 'empty model catalog' : null
    seatCatalog.at = Date.now()
    seatCatalogNotify()
  }, function (error) {
    seatCatalog.status = 'error'
    seatCatalog.error = (error && error.message) || String(error)
    seatCatalogNotify()
  })
}

/** True when the cached catalog is old enough to justify a refresh. */
function seatCatalogStale() {
  if (seatCatalog.status !== 'ready' || seatCatalog.value === null) return true
  return (Date.now() - seatCatalog.at) > SEAT_CATALOG_TTL
}

// The desktop renderer console is not reachable from the host, so every seat
// decision that used to fail silently is reported to the control route and
// appended to ~/.dsh/usage-stats-seat-diag.log.
var seatDiagSent = 0
// Diagnostics are opt-in so a normal install never writes the host log:
// set localStorage.dshus-seat-diag="1" or append ?dshus-seat-diag=1 to the
// page URL before reloading.
var seatDiagEnabled = (function () {
  try {
    if (typeof window === 'undefined') return false
    var search = window.location && typeof window.location.search === 'string' ? window.location.search : ''
    if (/(?:^|[?&])dshus-seat-diag=1(?:&|$)/.test(search)) return true
    var storage = window.localStorage
    return !!storage && typeof storage.getItem === 'function' && storage.getItem('dshus-seat-diag') === '1'
  } catch (error) {
    return false
  }
})()

function seatDiag(event, data) {
  if (!seatDiagEnabled || seatDiagSent >= 120) return
  seatDiagSent++
  try {
    var body = { event: event }
    if (data) Object.keys(data).forEach(function (key) { if (data[key] !== undefined) body[key] = data[key] })
    var request = fetch('/api/dsh-usage-stats/seat-diag', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    if (request && typeof request.catch === 'function') request.catch(function () {})
  } catch (error) {
    /* diagnostics must never break the seat */
  }
}


/**
 * Per-session seat store that survives a late-arriving model directory.
 *
 * `modelDirectories.directoryFor` fails while a session's scope/binding is
 * still being materialized, which is exactly what a brand-new session looks
 * like on its first frames. Failures are retried on a fibre-owned timer rather
 * than reported as an unavailable seat; once the directory exists the store
 * mirrors its snapshots, so the component keeps the official
 * `{ current, groups, status, error }` view.
 *
 * @param models - the `modelDirectories` client service.
 * @param sessionId - session whose directory this seat renders.
 * @param retry - schedules `fn` after `delay` ms, owned by the plugin fibre.
 */
function createSeatStore(models, sessionId, retry, hooks) {
      hooks = hooks || {}
      var directory = null
      var listeners = []
      var stopMirror = null
      var attempts = 0
      var disposed = false
      var unresolved = false
      var cache = null
      // Fallback view for a composer whose session does not exist yet. Such a
      // session owns no model directory, so the seat shows the shared catalog and
      // the deployment default the new session will start with, and writes that
      // default when the user picks something.
      seatCatalogWatchers.push(watchCatalog)
      function emit() {
        cache = null
        listeners.slice().forEach(function (fn) {
          try { fn() } catch (error) { console.warn('[dsh-usage-stats] 高级模型选择器: store listener failed', error) }
        })
      }
      function watchCatalog() {
        emit()
      }
      function loadCatalog(force) {
        if (disposed) return
        seatCatalogLoad(hooks.remote, force === true)
      }
      /**
       * Snapshot of the fallback view, rebuilt only when something changed so
       * `useSyncExternalStore` sees a stable reference between renders.
       */
      function fallbackSnapshot() {
        if (cache !== null) return cache
        var value = seatCatalog.value
        var groups = (value && value.groups) || []
        var failures = (value && value.failures) || []
        var remembered = seatDefaultChoices[sessionId] ? null : seatResolveSelectionInGroups(groups, seatReadLastModelPref().global)
        cache = {
          current: seatDefaultChoices[sessionId] || remembered || (value && value.default) || null,
          routable: null,
          groups: groups,
          failures: failures,
          status: seatCatalog.status === 'error' ? 'error' : 'ready',
          pending: null,
          error: seatCatalog.status === 'error' ? seatCatalog.error : null,
          // Tells the component this seat drives the deployment default rather
          // than the current session's model.
          defaultModel: true,
        }
        return cache
      }
      function selectDefault(selection) {
        return seatSaveDefaultModel(selection).then(function (response) {
          if (response && response.ok === false) {
            return { ok: false, error: { code: 'model/default-model', message: response.error || '' } }
          }
          // `saveSelection()` returns quietly when the deployment has no config
          // editor, so an "ok" answer alone does not prove the pick survives the
          // next session; say so instead of showing a switch that did nothing.
          if (response && response.persisted === false) {
            return { ok: false, error: { code: 'model/not-persisted', message: t('默认模型未能写入配置') } }
          }
          var savedSel = (response && response.selection) || selection
          seatDefaultChoices[sessionId] = savedSel
          if (seatCatalog.value) seatCatalog.value.default = savedSel
          seatWriteLastModelPref(savedSel.provider, savedSel.model, savedSel.reasoningEffort, true)
          emit()
          return { ok: true }
        }, function (error) {
          return { ok: false, error: { code: 'model/default-model', message: (error && error.message) || String(error) } }
        })
      }
      function adopt(found) {
        directory = found
        unresolved = false
        attempts = 0
        var source = found && found.store
        if (source && typeof source.subscribe === 'function') {
          var stop = source.subscribe(emit)
          if (typeof stop === 'function') stopMirror = stop
        }
        // Adopting is this seat's mount: the component already ran its own load
        // effect against the pending store, so the catalog has to be pulled here.
        try {
          var pending = found && found.load()
          if (pending && typeof pending.catch === 'function') pending.catch(function () {})
        } catch (error) {
          console.warn('[dsh-usage-stats] 高级模型选择器: load failed', error)
        }
      }
      function schedule() {
        if (disposed || directory !== null) return
        if (attempts >= SEAT_RESOLVE_ATTEMPTS) {
          if (unresolved) return
          unresolved = true
          console.warn('[dsh-usage-stats] 高级模型选择器: directoryFor never resolved for session', sessionId)
          emit()
          return
        }
        var delay = Math.min(SEAT_RESOLVE_DELAY + attempts * 30, 1200)
        attempts++
        retry(resolve, delay)
      }
      function resolve() {
        if (disposed || directory !== null) return directory
        var found
        try {
          found = models.directoryFor(sessionId)
        } catch (error) {
          // Unknown-session timing, not a broken seat: wait for the scope. The
          // shared catalog needs no session scope, so pull it in the meantime —
          // that is what lets a not-yet-created session list models at all.
          if (attempts < 3) seatDiag('seat/directory-error', { session: String(sessionId), message: (error && error.message) || String(error) })
          loadCatalog()
          schedule()
          return null
        }
        if (!found) {
          schedule()
          return null
        }
        adopt(found)
        emit()
        return found
      }
      var store = {
        getSnapshot: function () {
          var source = directory && directory.store
          if (source && typeof source.getSnapshot === 'function') return source.getSnapshot()
          if (seatCatalog.value !== null) return fallbackSnapshot()
          return unresolved ? SEAT_UNRESOLVED_SNAPSHOT : SEAT_PENDING_SNAPSHOT
        },
        subscribe: function (fn) {
          if (typeof fn !== 'function') return function () {}
          listeners.push(fn)
          return function () {
            var index = listeners.indexOf(fn)
            if (index >= 0) listeners.splice(index, 1)
          }
        },
      }
      return {
        store: store,
        resolve: resolve,
        resolved: function () { return directory !== null },
        load: function () {
          // An explicit load (mount, or a click on the trigger) is a fresh
          // chance: reset the budget so a directory that appeared later is
          // still picked up after the automatic retries gave up.
          if (directory === null && unresolved) {
            unresolved = false
            attempts = 0
          }
          var had = directory !== null
          var found = resolve()
          if (!found) {
            // A session that has no directory yet still opens a usable menu: the
            // shared catalog needs no scope, so refresh it when it went stale.
            loadCatalog(seatCatalogStale())
            return
          }
          // A directory adopted by this very call already pulled the catalog.
          if (!had) return
          try {
            var pending = found.load()
            if (pending && typeof pending.catch === 'function') pending.catch(function () {})
          } catch (error) {
            console.warn('[dsh-usage-stats] 高级模型选择器: load failed', error)
          }
        },
        // Keep the official `{ ok, error }` outcome: swallowing a failure into a
        // boolean left the menu open with no explanation, which reads as a dead
        // selector.
        select: function (selection) {
          var found = resolve()
          if (!found) return selectDefault(selection)
          return Promise.resolve(found.select(selection)).then(function (result) {
            return result === undefined ? { ok: true } : result
          }, function (error) {
            return { ok: false, error: { code: 'select/failed', message: (error && error.message) || String(error) } }
          })
        },
        dispose: function () {
          disposed = true
          var index = seatCatalogWatchers.indexOf(watchCatalog)
          if (index >= 0) seatCatalogWatchers.splice(index, 1)
          if (typeof stopMirror === 'function') {
            try { stopMirror() } catch (error) { /* directory already gone */ }
          }
          stopMirror = null
          listeners.length = 0
        },
      }
    }

/**
 * Priorities currently registered in the composer's model cell. It answers the
 * one question the seat cannot answer from inside: is this registration really
 * the winning entry of the cell, or is something else shadowing it?
 */
function seatEntryPriorities(slots) {
  if (typeof slots.entries !== 'function') return null
  try {
    var entries = slots.entries('conversation.input.model') || []
    return entries.map(function (entry) {
      return entry && entry.priority !== undefined ? entry.priority : null
    })
  } catch (error) {
    return null
  }
}

function registerModelSeat(ctx) {
      var slots = ctx.get('slots')
      if (slots === undefined) {
        seatDiag('seat/no-slots')
        console.warn('[dsh-usage-stats] 高级模型选择器: slots service unavailable')
        return null
      }
      var models = ctx.get('modelDirectories')
      var sessions = ctx.get('sessions')
      // The shared catalog lives on the remote namespace; it is the only model
      // source available before a session's scope exists, so the seat keeps it
      // optional and degrades to the pending view without it. Client plugins
      // reach it as `ctx.remote` (the declared `remote` service); `ctx.get` is
      // kept as a fallback for hosts that expose it as a plain service instead.
      var remote = ctx.remote !== undefined ? ctx.remote : ctx.get('remote')
      if (models === undefined || typeof models.directoryFor !== 'function' || sessions === undefined || typeof sessions.subagentAddress !== 'function') {
        seatDiag('seat/no-services', { models: models !== undefined, sessions: sessions !== undefined, remote: remote !== undefined })
        console.warn('[dsh-usage-stats] 高级模型选择器: modelDirectories/sessions service unavailable')
        return null
      }
      var handle = seatDisposer()
      // `ModelDirectoryResolver.directoryFor` runs on its caller's context and
      // reads `ctx.sessions` / `ctx.remote.session` there. Declaring those at
      // the top level would make the whole settings section wait for
      // `modelDirectories`, which hosts without the official selector do not
      // have; a child fiber scoped to the seat's services satisfies the guard
      // without turning them into plugin-wide dependencies.
      try {
        handle.state.fiber = ctx.inject(['slots', 'modelDirectories', 'sessions', 'remote', 'remote.session'], function (seatCtx) {
          mountModelSeat(seatCtx, handle)
        })
      } catch (error) {
        seatDiag('seat/inject-threw', { message: (error && error.message) || String(error) })
        console.warn('[dsh-usage-stats] 高级模型选择器: scoped inject failed', error)
        return null
      }
      return handle
    }

function mountModelSeat(ctx, handle) {
      var slots = ctx.get('slots')
      var models = ctx.get('modelDirectories')
      var sessions = ctx.get('sessions')
      var remote = ctx.remote !== undefined ? ctx.remote : ctx.get('remote')
      // Agent Teams is optional: its namespace only exists when the host mounts
      // the Team bundle. `ctx.get` resolves it without making it a hard
      // dependency (ctx.remote is guarded and throws for un-injected child
      // services), so hosts without Teams still mount normally and a click
      // reports the missing capability instead of doing nothing.
      var team = {
        setEnabled: function (sessionId, enabled) {
          var teams = null
          try { teams = ctx.get('remote.agentTeams') } catch (error) { teams = null }
          if (!teams || typeof teams.setEnabled !== 'function') return Promise.resolve(t('当前宿主不支持智能体团队协作'))
          return Promise.resolve(teams.setEnabled(sessionId, enabled)).then(function (response) {
            if (response && response.ok === false) {
              return response.error && response.error.message ? response.error.message : t('未知错误')
            }
            return null
          })
        },
      }
      // The effort-preview clear cancels its 2s timer when the component
      // unmounts, so every timer created inside the seat is owned by it.
      var timers = new Set()
      function scheduleClear(fn) {
        var fire = function () {
          timers.delete(fire)
          fn()
        }
        var stop = ctx.timeout(fire, 2000)
        timers.add(fire)
        return function () {
          if (!timers.has(fire)) return
          timers.delete(fire)
          if (typeof stop === 'function') stop()
        }
      }
      // Retry timers for seat stores still waiting on a session scope. They are
      // owned by the plugin fibre (ctx.timeout) and cancelled when the seat
      // unmounts, so a disabled selector leaves nothing running.
      function later(fn, delay) {
        if (handle.state.disposed || typeof ctx.timeout !== 'function') return
        var stop
        var fire = function () {
          var index = handle.state.timers.indexOf(stop)
          if (index >= 0) handle.state.timers.splice(index, 1)
          fn()
        }
        try {
          stop = ctx.timeout(fire, delay)
        } catch (error) {
          console.warn('[dsh-usage-stats] 高级模型选择器: retry timer failed', error)
          return
        }
        if (typeof stop === 'function') handle.state.timers.push(stop)
      }
      slots.inject('conversation.input.model', function () {
        if (handle.state.disposed) return undefined
        var disposer
        try {
          disposer = slots.register({
            name: 'conversation.input.model',
            // A negative priority places this enabled seat ahead of the official selector.
            priority: -1,
            locale: 'model',
            inject: function (sessionId) {
              var addressed = true
              try {
                addressed = sessions.subagentAddress(sessionId) === undefined
              } catch (error) {
                addressed = true
              }
              // Agent-addressed subagent sessions cannot switch models; the
              // official seat renders nothing for them either (`if (!available)
              // return null`), so mirroring that keeps the composer identical.
              if (!addressed) {
                seatDiag('seat/inject-addressed', { session: String(sessionId) })
                return { available: false }
              }
              var seat = createSeatStore(models, sessionId, later, { remote: remote })
              handle.state.stores.push(seat)
              // The host caches one inject result per session, so this list grows
              // with the sessions the composer was ever painted for; keep it bounded
              // by retiring the oldest store (a session that is painted again mints
              // a fresh one through the same path).
              while (handle.state.stores.length > 64) {
                var oldest = handle.state.stores.shift()
                try { oldest.dispose() } catch (error) { /* store already disposed */ }
              }
              // Resolve eagerly: a retained session (every session whose composer
              // already paints) skips the pending state entirely, so the trigger
              // still shows the real model on its first frame.
              seat.resolve()
              seatDiag('seat/inject', {
                session: String(sessionId),
                resolved: seat.resolved(),
                catalog: seatCatalog.status,
                remote: remote !== undefined,
              })
              return {
                available: true,
                store: seat.store,
                load: seat.load,
                select: seat.select,
              }
            },
          }, function (slotProps) {
            return React.createElement(ModelSeat, Object.assign({}, slotProps, { scheduleClear: scheduleClear, team: team }))
          })
        } catch (error) {
          seatDiag('seat/register-threw', { message: (error && error.message) || String(error) })
          console.warn('[dsh-usage-stats] 高级模型选择器: register failed', error)
          return undefined
        }
        if (handle.state.disposed) {
          if (typeof disposer === 'function') disposer()
          return undefined
        }
        seatDiag('seat/registered', { priority: -1, entries: seatEntryPriorities(slots) })
        handle.state.disposer = disposer
        return disposer
      })
    }

var seatRegistration = null

var modelSeatSync = null

var modelSeatSyncRevision = 0

function setModelSeatSync(fn) {
      modelSeatSync = fn
    }

function syncModelSeatFromControls(control) {
      if (typeof modelSeatSync !== 'function') return false
      try {
        // Wait for an explicit host value before mounting the selector.
        var enabled = !!(control && control.settings && control.settings.advancedModelSelect)
        seatApplyColor(control && control.settings && control.settings.modelSeatColor)
        modelSeatSyncRevision++
        seatWriteEnabledPref(enabled)
        return modelSeatSync(enabled)
      } catch (error) {
        console.warn('[dsh-usage-stats] 高级模型选择器 sync failed:', error)
        return false
      }
    }

/* ------------------------------------------------------------------ */
/* Blank New-Session Home Overview Card (Image 5 layout)               */
/* ------------------------------------------------------------------ */

var HOME_CARD_ENABLED_KEY = 'dshus.showHomeCard.v1'
var HOME_CARD_COLLAPSED_KEY = 'dshus.homeCardCollapsed.v1'
var HERO_WHALE_ENABLED_KEY = 'dshus.showHeroWhale.v1'

var homeHeroState = {
      mounted: false,
      enabled: (function () {
        try {
          var s = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
          return !s || s.getItem(HOME_CARD_ENABLED_KEY) !== '0'
        } catch (e) { return true }
      })(),
      whaleEnabled: (function () {
        try {
          var s = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
          return !s || s.getItem(HERO_WHALE_ENABLED_KEY) !== '0'
        } catch (e) { return true }
      })(),
      collapsed: (function () {
        try {
          var s = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
          return !!s && s.getItem(HOME_CARD_COLLAPSED_KEY) === '1'
        } catch (e) { return false }
      })(),
      box: null,
    }
var homeHeroListeners = new Set()
var homeHeroInstanceSeq = 0
var homeHeroActiveOwner = ''

function homeHeroNotify() {
      homeHeroState = Object.assign({}, homeHeroState)
      homeHeroListeners.forEach(function (fn) { try { fn(homeHeroState) } catch (e) { /* ignore */ } })
    }

function homeHeroSyncEnabled(enabled) {
      var next = enabled !== false
      try {
        var s = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
        if (s && typeof s.setItem === 'function') s.setItem(HOME_CARD_ENABLED_KEY, next ? '1' : '0')
      } catch (e) { /* ignore */ }
      if (homeHeroState.enabled !== next) {
        homeHeroState.enabled = next
        homeHeroNotify()
      }
    }

function heroWhaleSyncEnabled(enabled) {
      var next = enabled !== false
      try {
        var s = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
        if (s && typeof s.setItem === 'function') s.setItem(HERO_WHALE_ENABLED_KEY, next ? '1' : '0')
      } catch (e) { /* ignore */ }
      if (homeHeroState.whaleEnabled !== next) {
        homeHeroState.whaleEnabled = next
        homeHeroNotify()
      }
    }

function homeHeroSetCollapsed(collapsed) {
      var next = collapsed === true
      try {
        var s = typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
        if (s && typeof s.setItem === 'function') s.setItem(HOME_CARD_COLLAPSED_KEY, next ? '1' : '0')
      } catch (e) { /* ignore */ }
      if (homeHeroState.collapsed !== next) {
        homeHeroState.collapsed = next
        homeHeroNotify()
      }
    }

function useHomeHeroState() {
      var state = React.useState(homeHeroState)
      var current = state[0], setCurrent = state[1]
      React.useEffect(function () {
        var onChange = function (next) { setCurrent(next) }
        homeHeroListeners.add(onChange)
        if (current !== homeHeroState) setCurrent(homeHeroState)
        return function () { homeHeroListeners.delete(onChange) }
      }, [])
      return current
    }

function heroFixedOrigin(el) {
      var origin = { x: 0, y: 0 }
      if (!el || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return origin
      var docBody = typeof document !== 'undefined' ? document.body : null
      var docEl = typeof document !== 'undefined' ? document.documentElement : null
      for (var p = el.parentElement; p && p !== docBody && p !== docEl; p = p.parentElement) {
        try {
          var cs = window.getComputedStyle(p)
          if (!cs) continue
          var createsCB = (cs.transform && cs.transform !== 'none')
            || (cs.perspective && cs.perspective !== 'none')
            || (cs.filter && cs.filter !== 'none')
            || (cs.backdropFilter && cs.backdropFilter !== 'none')
            || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none')
            || /(?:paint|layout|strict|content)/.test(cs.contain || '')
          if (createsCB && typeof p.getBoundingClientRect === 'function') {
            var r = p.getBoundingClientRect()
            if (r) return { x: Math.round(r.left), y: Math.round(r.top) }
          }
        } catch (e) { /* ignore */ }
      }
      return origin
    }

function findHeroLayoutNodes(markEl) {
      if (!markEl || typeof document === 'undefined') return null
      var cur = markEl.parentElement
      var headlineBlock = null
      var heroContainer = null
      for (var depth = 0; depth < 16 && cur && cur !== document.body && cur !== document.documentElement; depth++) {
        var hasInput = typeof cur.querySelector === 'function' && !!cur.querySelector('textarea, [contenteditable="true"], [role="textbox"], .rs2-root')
        if (hasInput) {
          heroContainer = cur
          break
        }
        headlineBlock = cur
        cur = cur.parentElement
      }
      if (!heroContainer) {
        // Fallback while a brand-new session's composer editor is still mounting:
        // locate the composer stack via host region attributes if already present.
        var seat = typeof markEl.closest === 'function' ? markEl.closest('[data-composer-seat], [data-conversation-region="composer"]') : null
        if (seat && seat.children && seat.children.length > 0) {
          for (var si = 0; si < seat.children.length; si++) {
            if (typeof seat.children[si].contains === 'function' && seat.children[si].contains(markEl)) {
              var cand = seat.children[si]
              // Unwrap display:contents slot host if needed
              if (cand.children && cand.children.length === 1 && typeof cand.hasAttribute === 'function' && cand.hasAttribute('data-slot')) {
                cand = cand.children[0]
              }
              if (cand && cand.children && cand.children.length >= 2) {
                heroContainer = cand
                break
              }
            }
          }
        }
      }
      if (!heroContainer) return null
      var children = heroContainer.children || []
      var headChild = null
      var headIdx = -1
      var bottomAnchor = null
      var lastFlowChild = null
      var composerSiblings = []
      for (var i = 0; i < children.length; i++) {
        var child = children[i]
        if (typeof child.contains === 'function' && child.contains(markEl)) {
          headChild = child
          headIdx = i
        }
      }
      for (var j = Math.max(0, headIdx + 1); j < children.length; j++) {
        var sib = children[j]
        if (sib === headChild) continue
        var sibPos = ''
        try { if (typeof window !== 'undefined' && window.getComputedStyle) sibPos = window.getComputedStyle(sib).position } catch (e) { /* ignore */ }
        if (sibPos === 'absolute' || sibPos === 'fixed') continue
        if (!bottomAnchor) bottomAnchor = sib
        lastFlowChild = sib
        composerSiblings.push(sib)
      }
      // Walk up past transparent `display: contents` slot hosts and centering wrappers
      // to locate the full-width center pane (e.g. AppFrame's centerCol), stopping right
      // before the app-shell frame that also owns the left sidebar and right panel.
      var pane = heroContainer
      var frame = null
      var scrollHost = null
      var clipHost = null
      var walkEl = heroContainer
      for (var up = 0; up < 20 && walkEl && walkEl.parentElement && walkEl.parentElement !== document.body && walkEl.parentElement !== document.documentElement; up++) {
        var parent = walkEl.parentElement
        var parentCs = null
        var dispContents = false
        try {
          if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
            parentCs = window.getComputedStyle(parent)
            dispContents = !!(parentCs && parentCs.display === 'contents')
          }
        } catch (e) { parentCs = null; dispContents = false }
        if (!dispContents && parent.style && parent.style.display === 'contents') dispContents = true
        if (dispContents) {
          walkEl = parent
          continue
        }
        var pr = null
        var curR = null
        try { pr = typeof parent.getBoundingClientRect === 'function' ? parent.getBoundingClientRect() : null } catch (e) { pr = null }
        try { curR = typeof pane.getBoundingClientRect === 'function' ? pane.getBoundingClientRect() : null } catch (e) { curR = null }
        if (!pr || !(pr.width > 0) || !(pr.height > 0)) {
          if (typeof parent.hasAttribute === 'function' && parent.hasAttribute('data-slot')) {
            walkEl = parent
            continue
          }
          break
        }
        var isShellFrame = false
        try {
          if (typeof parent.hasAttribute === 'function' && (parent.hasAttribute('data-sidebar-collapsed') || parent.hasAttribute('data-rightbar-collapsed'))) {
            isShellFrame = true
          }
          if (!isShellFrame && typeof parent.querySelector === 'function') {
            isShellFrame = !!parent.querySelector('aside, [data-dshus-nav-icon], [data-rightbar-col], [data-shell-bottom], [data-shell-overlay]')
          }
        } catch (e) { isShellFrame = false }
        if (isShellFrame) {
          frame = parent
          break
        }
        if (pane !== heroContainer && curR && curR.left >= 150 && pr.left < 40 && pr.width > curR.width + 120) {
          frame = parent
          break
        }
        if (!scrollHost && typeof parent.hasAttribute === 'function' && parent.hasAttribute('data-conversation-scroll')) {
          scrollHost = parent
        }
        if (!clipHost && pr.height >= 240 && parentCs) {
          var oy = String(parentCs.overflowY || parentCs.overflow || '')
          if (oy === 'auto' || oy === 'scroll' || oy === 'hidden' || oy === 'clip') {
            clipHost = parent
          }
        }
        pane = parent
        walkEl = parent
      }
      return {
        pane: pane,
        frame: frame,
        scrollHost: scrollHost,
        clipHost: clipHost || scrollHost,
        hero: heroContainer,
        headline: headChild || headlineBlock,
        bottomAnchor: bottomAnchor,
        lastFlowChild: lastFlowChild || bottomAnchor,
        composerSiblings: composerSiblings,
      }
    }

function findHostWatermarkNodes(nodes, markEl) {
      var found = []
      if (!nodes || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return found
      var containers = []
      var walk = nodes.hero
      var stop = nodes.pane || null
      for (var step = 0; step < 16 && walk && walk !== document.body && walk !== document.documentElement; step++) {
        if (containers.indexOf(walk) === -1) containers.push(walk)
        if (stop && walk === stop) break
        walk = walk.parentElement
      }
      if (stop && containers.indexOf(stop) === -1) containers.push(stop)
      var seen = new Set()
      function inspect(el) {
        if (!el || seen.has(el) || el === markEl) return
        seen.add(el)
        if (typeof el.contains === 'function' && el.contains(markEl)) return
        if (el.classList && (el.classList.contains('dshus-whale-stage') || el.classList.contains('dshus-home-overlay'))) return
        var tag = String(el.tagName || '').toUpperCase()
        if (tag === 'HEADER' || tag === 'NAV' || tag === 'ASIDE' || tag === 'STYLE' || tag === 'SCRIPT') return
        if (typeof el.querySelector === 'function' && el.querySelector('textarea, input, button, a, select, [contenteditable="true"], .rs2-root, .dshus-home-card')) return
        var cs = null
        var rect = null
        try { cs = window.getComputedStyle(el) } catch (e) { cs = null }
        try { rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null } catch (e) { rect = null }
        if (!rect || rect.width < 120 || rect.height < 80) return
        var isAriaHidden = typeof el.getAttribute === 'function' && el.getAttribute('aria-hidden') === 'true'
        var isNoPointer = !!(cs && cs.pointerEvents === 'none')
        var isAbs = !!(cs && cs.position === 'absolute')
        var isGraphicTag = tag === 'CANVAS' || tag === 'PRE' || tag === 'SVG'
        var hasCodeArt = isAbs && /(?:Everything is a plugin|ctx\.|workspace|session|deepseek)/i.test(String(el.textContent || ''))
        if (isGraphicTag || ((isAriaHidden || isNoPointer) && isAbs) || hasCodeArt) {
          found.push(el)
        }
      }
      for (var ci = 0; ci < containers.length; ci++) {
        var box = containers[ci]
        var kids = box && box.children ? box.children : []
        for (var ki = 0; ki < kids.length; ki++) {
          var kid = kids[ki]
          inspect(kid)
          if (found.indexOf(kid) === -1 && kid && kid.children && kid.children.length > 0 && kid.children.length <= 4) {
            if (typeof kid.contains === 'function' && !kid.contains(markEl)) {
              for (var gi = 0; gi < kid.children.length; gi++) inspect(kid.children[gi])
            }
          }
        }
      }
      return found
    }

function heroDetectLightBackground(paneEl) {
      if (uiAppearanceState.theme === 'crystal') return true
      if (uiAppearanceState.theme === 'obsidian' || uiAppearanceState.theme === 'warm') return false
      try {
        if (typeof document !== 'undefined' && document.body && typeof document.body.hasAttribute === 'function') {
          if (document.body.hasAttribute('data-ds-dark-theme')) return false
          if (document.documentElement && typeof document.documentElement.hasAttribute === 'function' && document.documentElement.hasAttribute('data-ds-theme-source')) return true
        }
      } catch (e) { /* ignore */ }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        var cur = paneEl || (typeof document !== 'undefined' ? document.body : null)
        for (var d = 0; d < 8 && cur; d++) {
          try {
            var bg = String(window.getComputedStyle(cur).backgroundColor || '')
            var m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(bg)
            if (m) {
              var alpha = m[4] === undefined ? 1 : Number(m[4])
              if (alpha > 0.15) {
                var lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])
                return lum > 145
              }
            }
          } catch (e) { /* ignore */ }
          cur = cur.parentElement
        }
      }
      return isLightUiMode()
    }

var HERO_WHALE_FIELD_W = 160
var HERO_WHALE_FIELD_H = 96
var HERO_WHALE_CELL_W = 5.6
var HERO_WHALE_CELL_H = 11
var HERO_WHALE_FONT = '9px ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, Menlo, monospace'
var HERO_WHALE_CODE_LINES = [
      'const [ skills ] = ctx.use(session) // Everything is a plugin; await agent.run()   ',
      'await session.append(event); type Context = Harness; MCP.connect(ctx.workspace)    ',
      'const workspace = await ctx.effect(() => dispose); return next(ctx.tools.resolve)  ',
      'ctx.plugin(agent); yield tool.result; const tools = ctx.tools; await runtime.start  ',
      'await runtime.start() // Creator Mode; ctx.on("turn/end", next); useSession()      ',
      'const [ quota ] = ctx.use(usage); type Session = { id: string; tokens: number }    ',
      'for await (const chunk of stream) { yield chunk.delta; ctx.emit("token", chunk) }  ',
      'export function apply(ctx: Context) { return ctx.effect(() => runtime.dispose()) } ',
      'const model = await directory.select(provider, id); await session.sync(workspace)  ',
      'ctx.inject(["slots", "sessions"], (host) => host.register("hero", renderWhale))    ',
      'if (cache.hit > 0.9) return cached.result; const trace = await harness.dispatch()  ',
      'async function* think(prompt: string) { yield* deepseek.reason(prompt, effort) }   ',
    ]
var HERO_WHALE_WAKE_TOKENS = ['=>', '()', ';', '{}', 'ctx', '01', '::', '[]', '//']
var HERO_WHALE_BODY_CTRL = [
      [-0.95, -0.02], [-0.84, -0.10], [-0.63, -0.17], [-0.34, -0.23], [-0.04, -0.23],
      [0.16, -0.21], [0.27, -0.27], [0.32, -0.19], [0.50, -0.14], [0.67, -0.10],
      [0.76, -0.18], [0.87, -0.32], [1.01, -0.38], [0.96, -0.20], [0.84, -0.05],
      [0.96, 0.04], [0.99, 0.20], [0.83, 0.14], [0.69, 0.00], [0.48, 0.06],
      [0.22, 0.14], [-0.02, 0.18], [-0.28, 0.20], [-0.54, 0.18], [-0.76, 0.12],
      [-0.91, 0.05],
    ]
var HERO_WHALE_FLIPPER_CTRL = [
      [-0.30, 0.05], [-0.17, 0.21], [0.02, 0.35], [0.24, 0.42],
      [0.13, 0.30], [0.00, 0.19], [-0.08, 0.07],
    ]
var HERO_WHALE_FAR_FLIPPER_CTRL = [
      [-0.55, 0.16], [-0.49, 0.24], [-0.37, 0.29], [-0.39, 0.22], [-0.44, 0.16],
    ]
var HERO_WHALE_MOUTH_LINE = [[-0.94, 0.01], [-0.76, 0.02], [-0.56, 0.04], [-0.41, 0.058]]
var heroWhaleFieldCache = null

function heroWhaleGridChar(col, row) {
      var n = HERO_WHALE_CODE_LINES.length
      var line = HERO_WHALE_CODE_LINES[((row % n) + n) % n]
      var len = line.length
      var idx = (((col + row * 19) % len) + len) % len
      return line.charAt(idx)
    }

function heroWhaleSmoothstep(e0, e1, x) {
      var t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
      return t * t * (3 - 2 * t)
    }

function heroWhaleCatmullRom(pts, segs) {
      var out = []
      var n = pts.length
      for (var i = 0; i < n; i++) {
        var p0 = pts[(i - 1 + n) % n]
        var p1 = pts[i]
        var p2 = pts[(i + 1) % n]
        var p3 = pts[(i + 2) % n]
        for (var s = 0; s < segs; s++) {
          var t = s / segs
          var t2 = t * t
          var t3 = t2 * t
          out.push([
            0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
            0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
          ])
        }
      }
      return out
    }

function heroWhalePrepPoly(poly) {
      var n = poly.length
      var segs = new Float32Array(n * 7)
      for (var i = 0, j = n - 1; i < n; j = i++) {
        var ax = poly[j][0], ay = poly[j][1]
        var bx = poly[i][0], by = poly[i][1]
        var ex = bx - ax, ey = by - ay
        var base = i * 7
        segs[base] = ax
        segs[base + 1] = ay
        segs[base + 2] = bx
        segs[base + 3] = by
        segs[base + 4] = ex
        segs[base + 5] = ey
        segs[base + 6] = 1 / (ex * ex + ey * ey || 1e-9)
      }
      return segs
    }

function heroWhalePolySDF(px, py, segs) {
      var minDist2 = 9
      var inside = false
      for (var base = 0; base < segs.length; base += 7) {
        var ax = segs[base], ay = segs[base + 1]
        var bx = segs[base + 2], by = segs[base + 3]
        if (((ay > py) !== (by > py)) && (px < (bx - ax) * (py - ay) / (by - ay) + ax)) {
          inside = !inside
        }
        var ex = segs[base + 4], ey = segs[base + 5]
        var t = ((px - ax) * ex + (py - ay) * ey) * segs[base + 6]
        if (t < 0) t = 0
        else if (t > 1) t = 1
        var dx = px - (ax + ex * t), dy = py - (ay + ey * t)
        var d2 = dx * dx + dy * dy
        if (d2 < minDist2) minDist2 = d2
      }
      var dist = Math.sqrt(minDist2)
      return inside ? -dist : dist
    }

function heroWhalePolylineDist(px, py, pts) {
      var minD2 = Infinity
      var bestT = 0
      var segs = pts.length - 1
      for (var i = 0; i < segs; i++) {
        var ax = pts[i][0], ay = pts[i][1]
        var bx = pts[i + 1][0], by = pts[i + 1][1]
        var ex = bx - ax, ey = by - ay
        var len2 = ex * ex + ey * ey || 1e-9
        var t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / len2))
        var dx = px - (ax + ex * t), dy = py - (ay + ey * t)
        var d2 = dx * dx + dy * dy
        if (d2 < minD2) { minD2 = d2; bestT = (i + t) / segs }
      }
      return { dist: Math.sqrt(minD2), t: bestT }
    }

/**
 * Lazily bakes a 160x96 3D-shaded sculpted humpback whale luminance mask
 * (canonical left-facing profile) using smooth Catmull-Rom SDF contours and
 * directional chiaroscuro lighting so code-matrix text mirrors DSH's built-in whale.
 */
function heroWhaleBakedField() {
      if (heroWhaleFieldCache) return heroWhaleFieldCache
      var W = HERO_WHALE_FIELD_W
      var H = HERO_WHALE_FIELD_H
      var buf = new Uint8Array(W * H)
      var bodySegs = heroWhalePrepPoly(heroWhaleCatmullRom(HERO_WHALE_BODY_CTRL, 4))
      var flipperSegs = heroWhalePrepPoly(heroWhaleCatmullRom(HERO_WHALE_FLIPPER_CTRL, 4))
      var farFlipperSegs = heroWhalePrepPoly(heroWhaleCatmullRom(HERO_WHALE_FAR_FLIPPER_CTRL, 3))

      for (var r = 0; r < H; r++) {
        var y = -0.48 + (r / (H - 1)) * 0.98
        if (y < -0.42 || y > 0.46) continue
        for (var c = 0; c < W; c++) {
          var x = -1.02 + (c / (W - 1)) * 2.10
          if (x < -0.99 || x > 1.05) continue
          var dBody = (y < 0.25) ? heroWhalePolySDF(x, y, bodySegs) : 1
          var dFlip = (x > -0.36 && x < 0.30 && y > 0.00 && y < 0.46) ? heroWhalePolySDF(x, y, flipperSegs) : 1
          var dFar = (x > -0.60 && x < -0.32 && y > 0.12 && y < 0.34) ? heroWhalePolySDF(x, y, farFlipperSegs) : 1

          var alpha = 0
          var lum = 0
          if (dFar < 0.014) {
            alpha = heroWhaleSmoothstep(0.014, -0.022, dFar)
            lum = 0.34 + heroWhaleSmoothstep(0.0, 0.045, -dFar) * 0.24
          }
          if (dBody < 0.016) {
            var a = heroWhaleSmoothstep(0.016, -0.024, dBody)
            var depth = heroWhaleSmoothstep(0.0, 0.12, -dBody)
            var dorsalGrad = heroWhaleSmoothstep(0.24, -0.28, y)
            var l = 0.36 + depth * 0.36 + dorsalGrad * 0.28
            var backSheen = heroWhaleSmoothstep(0.085, 0.0, Math.abs(y - (-0.14 + 0.04 * x))) * heroWhaleSmoothstep(0.55, -0.82, x)
            l += backSheen * 0.14

            if (x < -0.15 && y > 0.04) {
              var pleatArea = heroWhaleSmoothstep(-0.15, -0.40, x) * heroWhaleSmoothstep(0.04, 0.11, y) * heroWhaleSmoothstep(0.0, 0.035, -dBody)
              l += Math.sin((y - 0.04) * 84 - x * 12) * 0.075 * pleatArea
            }
            if (x < -0.35 && y > -0.06 && y < 0.12) {
              var m = heroWhalePolylineDist(x, y, HERO_WHALE_MOUTH_LINE)
              var endFade = heroWhaleSmoothstep(1.0, 0.72, m.t)
              if (m.dist < 0.022) l *= 1 - heroWhaleSmoothstep(0.022, 0.0, m.dist) * 0.48 * endFade
              var lp = heroWhalePolylineDist(x, y + 0.022, HERO_WHALE_MOUTH_LINE)
              if (lp.dist < 0.026) l = Math.min(1, l + heroWhaleSmoothstep(0.026, 0.0, lp.dist) * 0.11 * heroWhaleSmoothstep(1.0, 0.70, lp.t))
            }
            if (x > -0.52 && x < -0.40 && y > -0.04 && y < 0.05) {
              var eyeD = Math.hypot((x - (-0.46)) * 0.85, (y - 0.008) * 1.45)
              if (eyeD < 0.023) l *= 0.30 + 0.70 * heroWhaleSmoothstep(0.0, 0.023, eyeD)
            }
            // Seamless 3D perspective shading on lower tail fluke
            l *= 1 - 0.20 * heroWhaleSmoothstep(0.72, 0.86, x) * heroWhaleSmoothstep(-0.08, 0.05, y)
            // Soft contact shadow tucked behind foreground pectoral wing flipper
            if (x > -0.34 && x < 0.34 && y > 0.00 && y < 0.25) {
              var dFlipShadow = heroWhalePolySDF(x - 0.024, y - 0.016, flipperSegs)
              if (dFlipShadow < 0.045) l *= 1 - heroWhaleSmoothstep(0.045, -0.02, dFlipShadow) * 0.42
            }
            lum = lum * (1 - a) + Math.max(0, Math.min(1, l)) * a
            alpha = Math.max(alpha, a)
          }
          if (dFlip < 0.013) {
            var fa = heroWhaleSmoothstep(0.013, -0.020, dFlip)
            var core = heroWhaleSmoothstep(0.0, 0.052, -dFlip)
            var rootBlend = heroWhaleSmoothstep(0.04, 0.15, y)
            var fl = 0.54 + core * 0.38 + (1 - heroWhaleSmoothstep(-0.18, 0.22, x)) * 0.08
            var mixA = fa * (0.55 + 0.45 * rootBlend)
            lum = lum * (1 - mixA) + Math.min(1, fl) * mixA
            alpha = Math.max(alpha, fa)
          }
          buf[r * W + c] = Math.round(Math.max(0, Math.min(1, alpha * (0.18 + lum * 0.82))) * 255)
        }
      }
      heroWhaleFieldCache = buf
      return buf
    }

function heroWhaleSampleField(field, lx, ly) {
      var u = (lx + 1.02) / 2.10
      var v = (ly + 0.48) / 0.98
      if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return 0
      var fx = Math.min(HERO_WHALE_FIELD_W - 1, Math.floor(u * HERO_WHALE_FIELD_W))
      var fy = Math.min(HERO_WHALE_FIELD_H - 1, Math.floor(v * HERO_WHALE_FIELD_H))
      return field[fy * HERO_WHALE_FIELD_W + fx] / 255
    }

/**
 * Code-Matrix Sculpted Humpback Whale canvas for the blank New Session page.
 * Mirrors DSH's built-in 3D-shaded monospace code-art whale aesthetic via a
 * GPU-composited offscreen code sheet, swims freely across the full canvas
 * with fluid tail undulation, rests at 0% CPU, and reveals expanding code-wave
 * water ripples on blank-canvas clicks.
 */
function HeroWhaleCanvas(props) {
      var box = props.box
      var enabled = props.enabled === true
      var canvasRef = React.useRef(null)
      var boxRef = React.useRef(box)
      boxRef.current = box
      var appearance = useUiAppearance()
      var appearanceRef = React.useRef(appearance)
      appearanceRef.current = appearance

      React.useEffect(function () {
        if (!enabled || !box) return undefined
        var canvas = canvasRef.current
        if (!canvas || typeof canvas.getContext !== 'function') return undefined
        var ctx2d = null
        try { ctx2d = canvas.getContext('2d') } catch (e) { ctx2d = null }
        if (!ctx2d) return undefined

        var disposed = false
        var rafId = 0
        var wakeTimer = null
        var lastTime = 0
        var lastThemeCheck = 0
        var lightMode = heroDetectLightBackground(props.paneEl)
        var reducedMotion = false
        try {
          if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
            reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
          }
        } catch (e) { /* ignore */ }

        // Offscreen compositing buffers (used in Chromium/Electron; gracefully falls back in minimal VM mocks)
        var spriteCanvas = null
        var codeSheetCanvas = null
        var maskCanvas = null
        var codeSheetKey = ''
        var canComposite = false
        try {
          if (typeof document !== 'undefined' && typeof document.createElement === 'function' && typeof ctx2d.drawImage === 'function') {
            var testC = document.createElement('canvas')
            var testCtx = testC && typeof testC.getContext === 'function' ? testC.getContext('2d') : null
            if (testCtx && typeof testCtx.createImageData === 'function' && typeof testCtx.putImageData === 'function' && typeof testCtx.drawImage === 'function') {
              canComposite = true
            }
          }
        } catch (e) { canComposite = false }

        function ensureWhaleSprite() {
          if (spriteCanvas || !canComposite) return spriteCanvas
          var sc = document.createElement('canvas')
          sc.width = HERO_WHALE_FIELD_W
          sc.height = HERO_WHALE_FIELD_H
          var sctx = sc.getContext('2d')
          var field = heroWhaleBakedField()
          var img = sctx.createImageData(HERO_WHALE_FIELD_W, HERO_WHALE_FIELD_H)
          var data = img.data
          for (var i = 0; i < field.length; i++) {
            var p = i * 4
            data[p] = 255
            data[p + 1] = 255
            data[p + 2] = 255
            data[p + 3] = field[i]
          }
          sctx.putImageData(img, 0, 0)
          spriteCanvas = sc
          return spriteCanvas
        }

        function ensureCodeSheet(sz, dpr, pal) {
          if (!canComposite) return null
          var key = sz.w + 'x' + sz.h + '@' + dpr + ':' + pal.ink + ':' + pal.sheetAlpha
          if (codeSheetCanvas && codeSheetKey === key) return codeSheetCanvas
          codeSheetKey = key
          if (!codeSheetCanvas) codeSheetCanvas = document.createElement('canvas')
          var pw = Math.round(sz.w * dpr)
          var ph = Math.round(sz.h * dpr)
          codeSheetCanvas.width = pw
          codeSheetCanvas.height = ph
          var cctx = codeSheetCanvas.getContext('2d')
          cctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          cctx.clearRect(0, 0, sz.w, sz.h)
          cctx.font = HERO_WHALE_FONT
          cctx.textBaseline = 'top'
          cctx.textAlign = 'left'
          cctx.fillStyle = 'rgba(' + pal.ink + ',' + pal.sheetAlpha.toFixed(3) + ')'
          var rows = Math.ceil(sz.h / HERO_WHALE_CELL_H) + 1
          var targetCols = Math.ceil(sz.w / HERO_WHALE_CELL_W) + 24
          var nLines = HERO_WHALE_CODE_LINES.length
          for (var row = 0; row < rows; row++) {
            var base = HERO_WHALE_CODE_LINES[row % nLines]
            var off = (row * 19) % base.length
            var built = base.slice(off)
            while (built.length < targetCols) built += base
            cctx.fillText(built.slice(0, targetCols), 0, row * HERO_WHALE_CELL_H)
          }
          return codeSheetCanvas
        }

        function ensureMaskCanvas(sz, dpr) {
          if (!canComposite) return null
          if (!maskCanvas) maskCanvas = document.createElement('canvas')
          var pw = Math.round(sz.w * dpr)
          var ph = Math.round(sz.h * dpr)
          if (maskCanvas.width !== pw || maskCanvas.height !== ph) {
            maskCanvas.width = pw
            maskCanvas.height = ph
          }
          return maskCanvas
        }

        var ripples = []
        var wakeTokens = []
        var wakeAcc = 0
        var swimCount = 0
        // Posterior flexing tail is split into 34 exact 3px columns (58..160px)
        // with C1 vertical shear; anterior head/thorax (0..58px) draws in 1 piece.
        var WHALE_SPLIT_PX = 58
        var WHALE_TAIL_STRIPS = 34
        var WHALE_TAIL_SW = 3
        var whale = {
          phase: 'rest', // 'rest' | 'swim'
          restLeft: 0.45,
          x: -320,
          y: 280,
          startX: -320,
          endX: 1200,
          startY: 280,
          endY: 280,
          archAmp: 0,
          dodgeY: 0,
          facing: 1, // +1 swimming right, -1 swimming left
          pitch: 0,
          vy: 0,
          drawW: 540,
          drawH: 324,
          baseSpeed: 44,
          speed: 44,
          wavePhase: 0,
          alpha: 0,
          age: 0,
          duration: 22,
          boost: 0,
          glow: 0,
          pitchVel: 0,
          flukeX: -320,
          flukeY: 280,
        }

        function stageSize() {
          var b = boxRef.current || {}
          var w = Math.max(320, Number(b.whaleWidth || b.width) || 900)
          var h = Math.max(240, Number(b.whaleHeight || (b.stageBottom - b.stageTop)) || 640)
          return {
            w: w,
            h: h,
            viewLeft: Number(b.whaleViewLeft != null ? b.whaleViewLeft : b.left) || 0,
            viewTop: Number(b.whaleViewTop != null ? b.whaleViewTop : b.stageTop) || 0,
          }
        }

        function syncCanvasResolution() {
          var sz = stageSize()
          var dpr = typeof window !== 'undefined' && window.devicePixelRatio ? Math.min(2, window.devicePixelRatio) : 1
          var pw = Math.round(sz.w * dpr)
          var ph = Math.round(sz.h * dpr)
          if (canvas.width !== pw || canvas.height !== ph) {
            canvas.width = pw
            canvas.height = ph
          }
          ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
          return { w: sz.w, h: sz.h, dpr: dpr, viewLeft: sz.viewLeft, viewTop: sz.viewTop }
        }

        function startSwim() {
          var sz = stageSize()
          var W = sz.w, H = sz.h
          swimCount++
          var dir = (swimCount % 2 === 1 ? -1 : 1)
          if (swimCount > 2 && Math.random() < 0.25) dir = -dir
          var drawW = Math.max(420, Math.min(760, Math.round(Math.min(W * 0.50, H * 0.90) + (Math.random() - 0.5) * 44)))
          var drawH = Math.round(drawW * (HERO_WHALE_FIELD_H / HERO_WHALE_FIELD_W))
          var maxDrawH = H * 0.72
          if (drawH > maxDrawH) {
            drawH = Math.round(maxDrawH)
            drawW = Math.round(drawH * (HERO_WHALE_FIELD_W / HERO_WHALE_FIELD_H))
          }
          var margin = drawW * 0.56
          var startX = dir > 0 ? -margin : W + margin
          var endX = dir > 0 ? W + margin : -margin
          var yPad = Math.min(H * 0.42, drawH * 0.46 + 18)
          var ySpan = Math.max(0, H - yPad * 2)
          // One calm, sweeping oceanic glide across the viewport (never steep zigzags)
          var startY = yPad + ySpan * (0.28 + Math.random() * 0.44)
          var drift = (Math.random() - 0.5) * Math.min(ySpan * 0.42, 120)
          var endY = Math.max(yPad, Math.min(H - yPad, startY + drift))
          var archAmp = (Math.random() < 0.5 ? -1 : 1) * Math.min(ySpan * 0.24, 68) * (0.55 + Math.random() * 0.45)
          var speed = (reducedMotion ? 22 : 40 + Math.random() * 10) * (W > 1100 ? 1.06 : 1)
          whale.phase = 'swim'
          whale.x = startX
          whale.y = startY
          whale.startX = startX
          whale.endX = endX
          whale.startY = startY
          whale.endY = endY
          whale.archAmp = archAmp
          whale.dodgeY = 0
          whale.facing = dir
          whale.pitch = 0
          whale.pitchVel = 0
          whale.vy = 0
          whale.drawW = drawW
          whale.drawH = drawH
          whale.baseSpeed = speed
          whale.speed = speed
          whale.wavePhase = Math.random() * Math.PI * 2
          whale.alpha = 0
          whale.age = 0
          whale.duration = Math.max(14, (W + margin * 2) / Math.max(24, speed))
          whale.boost = 0
          whale.glow = 0
          whale.flukeX = startX - dir * drawW * 0.48
          whale.flukeY = startY
        }

        function stopLoop() {
          if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(rafId)
          }
          rafId = 0
        }

        function clearWakeTimer() {
          if (wakeTimer !== null && typeof clearTimeout === 'function') {
            clearTimeout(wakeTimer)
          }
          wakeTimer = null
        }

        function scheduleWake(seconds) {
          clearWakeTimer()
          if (disposed || typeof setTimeout !== 'function') return
          wakeTimer = setTimeout(function () {
            wakeTimer = null
            if (disposed) return
            if (typeof document !== 'undefined' && document.hidden) {
              scheduleWake(2)
              return
            }
            if (whale.phase === 'rest') startSwim()
            ensureLoop()
          }, Math.max(120, Math.round(seconds * 1000)))
        }

        function ensureLoop() {
          if (disposed || rafId) return
          if (typeof document !== 'undefined' && document.hidden) return
          lastTime = 0
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            rafId = window.requestAnimationFrame(tick)
          }
        }

        function spawnRipple(x, y) {
          var hitWhale = false
          if (whale.phase === 'swim' && whale.alpha > 0.08) {
            var nd = Math.hypot((x - whale.x) / (whale.drawW * 0.54), (y - whale.y) / (whale.drawH * 0.56))
            if (nd < 1.15) {
              hitWhale = true
              whale.boost = 1.0
              whale.glow = 1.0
              whale.dodgeY = (y >= whale.y ? -1 : 1) * (18 + Math.random() * 10)
            }
          } else if (whale.phase === 'rest') {
            whale.restLeft = Math.min(whale.restLeft, 0.9)
            scheduleWake(whale.restLeft)
          }
          ripples.push({
            x: x,
            y: y,
            age: 0,
            maxAge: hitWhale ? 1.85 : 1.55,
            maxR: hitWhale ? 174 : 132,
            hitWhale: hitWhale,
          })
          if (ripples.length > 14) ripples.shift()
          ensureLoop()
        }

        function onPointerDown(event) {
          if (disposed) return
          if (event.button !== undefined && event.button !== 0) return
          var target = event.target
          if (target && typeof target.closest === 'function') {
            if (target.closest('button, a, input, textarea, select, [role="button"], [role="tab"], [role="option"], [contenteditable="true"], dialog, .dshus-home-card, .rs2-root, .rs2-menu, aside, nav')) {
              return
            }
          }
          var sz = stageSize()
          var x = event.clientX - sz.viewLeft
          var y = event.clientY - sz.viewTop
          if (x < 0 || x > sz.w || y < 0 || y > sz.h) return
          spawnRipple(x, y)
        }

        function onVisibility() {
          if (typeof document !== 'undefined' && document.hidden) {
            stopLoop()
          } else if (!disposed) {
            if (whale.phase === 'swim' || ripples.length > 0 || wakeTokens.length > 0) ensureLoop()
            else scheduleWake(whale.restLeft > 0 ? whale.restLeft : 1.2)
          }
        }

        function palette() {
          var acc = appearanceRef.current && appearanceRef.current.accent
          if (lightMode) {
            var lAcc = acc === 'iris' ? '109,40,217' : acc === 'emerald' ? '5,150,105' : acc === 'amber' ? '180,83,9' : '59,108,246'
            return { ink: '34,45,68', accent: lAcc, sheetAlpha: 0.28, whaleGain: 0.85, ringAlpha: 0.20 }
          }
          var dAcc = acc === 'iris' ? '165,180,252' : acc === 'emerald' ? '110,231,183' : acc === 'amber' ? '245,190,100' : '118,162,255'
          return { ink: '226,232,244', accent: dAcc, sheetAlpha: 0.34, whaleGain: 0.88, ringAlpha: 0.22 }
        }

        function emitWakeTokens() {
          if (reducedMotion || wakeAcc < 0.18) return
          wakeAcc = 0
          var tips = [
            { x: whale.flukeX, y: whale.flukeY - whale.drawH * 0.14 },
            { x: whale.flukeX, y: whale.flukeY + whale.drawH * 0.10 },
          ]
          for (var fi = 0; fi < tips.length; fi++) {
            if (Math.random() < 0.45) {
              wakeTokens.push({
                text: HERO_WHALE_WAKE_TOKENS[Math.floor(Math.random() * HERO_WHALE_WAKE_TOKENS.length)],
                x: tips[fi].x,
                y: tips[fi].y,
                vx: -whale.facing * (6 + Math.random() * 8),
                vy: (Math.random() - 0.5) * 6,
                age: 0,
                maxAge: 1.4 + Math.random() * 0.7,
              })
            }
          }
          if (wakeTokens.length > 28) wakeTokens.splice(0, wakeTokens.length - 28)
        }

        function drawWakeTokens(pal) {
          if (wakeTokens.length === 0) return
          ctx2d.font = HERO_WHALE_FONT
          ctx2d.textBaseline = 'top'
          ctx2d.textAlign = 'left'
          for (var i = 0; i < wakeTokens.length; i++) {
            var tok = wakeTokens[i]
            var p = tok.age / tok.maxAge
            var a = (1 - p) * (1 - p) * pal.sheetAlpha * 0.55
            if (a <= 0.004) continue
            ctx2d.fillStyle = 'rgba(' + pal.ink + ',' + a.toFixed(3) + ')'
            ctx2d.fillText(tok.text, tok.x, tok.y)
          }
        }

        function drawRippleHairlines(pal) {
          for (var i = 0; i < ripples.length; i++) {
            var r = ripples[i]
            var p1 = Math.min(1, r.age / r.maxAge)
            var r1 = 8 + (1 - Math.pow(1 - p1, 3)) * r.maxR
            var fade1 = Math.pow(1 - p1, 1.45)
            if (fade1 > 0.02) {
              ctx2d.strokeStyle = 'rgba(' + (r.hitWhale ? pal.accent : pal.ink) + ',' + (fade1 * pal.ringAlpha).toFixed(3) + ')'
              ctx2d.lineWidth = Math.max(0.45, 0.85 * (1 - p1 * 0.45))
              ctx2d.beginPath()
              ctx2d.arc(r.x, r.y, r1, 0, Math.PI * 2)
              ctx2d.stroke()
            }
            var age2 = r.age - 0.16
            var dur2 = r.maxAge - 0.16
            if (!reducedMotion && age2 > 0 && age2 < dur2) {
              var p2 = age2 / dur2
              var r2 = 6 + (1 - Math.pow(1 - p2, 3)) * (r.maxR * 0.82)
              var fade2 = Math.pow(1 - p2, 1.55) * 0.68
              if (fade2 > 0.02) {
                ctx2d.strokeStyle = 'rgba(' + pal.accent + ',' + (fade2 * pal.ringAlpha * 0.85).toFixed(3) + ')'
                ctx2d.lineWidth = Math.max(0.4, 0.65 * (1 - p2 * 0.45))
                ctx2d.beginPath()
                ctx2d.arc(r.x, r.y, r2, 0, Math.PI * 2)
                ctx2d.stroke()
              }
            }
          }
        }

        function drawComposited(pal, sz) {
          var whaleVisible = whale.phase === 'swim' && whale.alpha > 0.005
          if (!whaleVisible && ripples.length === 0) return

          var sheet = ensureCodeSheet(sz, sz.dpr, pal)
          var mc = ensureMaskCanvas(sz, sz.dpr)
          if (!sheet || !mc) return
          var mctx = mc.getContext('2d')
          mctx.setTransform(sz.dpr, 0, 0, sz.dpr, 0, 0)
          mctx.globalCompositeOperation = 'source-over'
          mctx.globalAlpha = 1
          mctx.clearRect(0, 0, sz.w, sz.h)

          // 1. Draw the sculpted humpback mask with natural cetacean biomechanics:
          //    head + pectoral thorax (0..36%) stay sculptural in a single pass,
          //    while a single slow traveling wave glides seamlessly down the
          //    peduncle and fluke via C1 vertical shear (zero seams or banding).
          if (whaleVisible) {
            var sp = ensureWhaleSprite()
            var headHeave = reducedMotion ? 0 : -Math.sin(whale.wavePhase - 0.5) * whale.drawH * 0.012
            var waveAmp = whale.drawH * (reducedMotion ? 0.015 : (0.145 + whale.boost * 0.065))
            var uSplit = WHALE_SPLIT_PX / HERO_WHALE_FIELD_W
            function whaleWaveY(u) {
              if (u <= uSplit) return 0
              var t = (u - uSplit) / (1 - uSplit)
              var env = t * t * (3 - 2 * t)
              var fluke = u > 0.70 ? (u - 0.70) / 0.30 : 0
              return Math.sin(whale.wavePhase - 2.15 * t) * waveAmp * (env * 0.78 + fluke * fluke * 0.32)
            }
            mctx.save()
            mctx.translate(whale.x, whale.y)
            if (whale.facing > 0) mctx.scale(-1, 1)
            mctx.rotate(whale.pitch)
            mctx.globalAlpha = Math.min(1, whale.alpha * pal.whaleGain)
            var leftX = -whale.drawW * 0.5
            var topY = -whale.drawH * 0.5 + headHeave
            var splitW = whale.drawW * uSplit
            // Rigid anterior thorax + head + pectoral wing: one unbroken draw.
            mctx.drawImage(sp, 0, 0, WHALE_SPLIT_PX, HERO_WHALE_FIELD_H, leftX, topY, splitW + 0.35, whale.drawH)
            // Flexing peduncle + fluke: 34 exact 3px strips joined with C1 shear.
            var tailDw = whale.drawW * (WHALE_TAIL_SW / HERO_WHALE_FIELD_W)
            var hasTransform = typeof mctx.transform === 'function'
            for (var si = 0; si < WHALE_TAIL_STRIPS; si++) {
              var sx0 = WHALE_SPLIT_PX + si * WHALE_TAIL_SW
              var uA = sx0 / HERO_WHALE_FIELD_W
              var uB = (sx0 + WHALE_TAIL_SW) / HERO_WHALE_FIELD_W
              var xA = leftX + whale.drawW * uA
              var yA = whaleWaveY(uA)
              var yB = whaleWaveY(uB)
              var slope = (yB - yA) / Math.max(0.5, tailDw)
              mctx.save()
              if (hasTransform) mctx.transform(1, slope, 0, 1, xA, topY + yA)
              else mctx.translate(xA, topY + yA)
              mctx.drawImage(sp, sx0, 0, WHALE_TAIL_SW, HERO_WHALE_FIELD_H, 0, 0, tailDw + 0.35, whale.drawH)
              mctx.restore()
            }
            var tailLocalX = leftX + whale.drawW * 0.96
            var tailLocalY = headHeave + whaleWaveY(0.96)
            var cosP = Math.cos(whale.pitch)
            var sinP = Math.sin(whale.pitch)
            var rotX = tailLocalX * cosP - tailLocalY * sinP
            var rotY = tailLocalX * sinP + tailLocalY * cosP
            whale.flukeX = whale.x + (whale.facing > 0 ? -rotX : rotX)
            whale.flukeY = whale.y + rotY
            mctx.restore()
            emitWakeTokens()
          }

          // 2. Draw expanding soft-feathered circular ripple masks (illuminating hidden code sheet)
          for (var ri = 0; ri < ripples.length; ri++) {
            var r = ripples[ri]
            var p1 = Math.min(1, r.age / r.maxAge)
            var r1 = 8 + (1 - Math.pow(1 - p1, 3)) * r.maxR
            var fade1 = Math.pow(1 - p1, 1.40)
            var band1 = r.hitWhale ? 28 : 22
            if (fade1 > 0.015) {
              var inner1 = Math.max(0, r1 - band1)
              var outer1 = r1 + band1
              var g1 = mctx.createRadialGradient(r.x, r.y, inner1, r.x, r.y, outer1)
              var mid1 = Math.max(0.05, Math.min(0.95, (r1 - inner1) / Math.max(1, outer1 - inner1)))
              g1.addColorStop(0, 'rgba(255,255,255,0)')
              g1.addColorStop(mid1, 'rgba(255,255,255,' + Math.min(1, fade1 * 1.15).toFixed(3) + ')')
              g1.addColorStop(1, 'rgba(255,255,255,0)')
              mctx.fillStyle = g1
              mctx.beginPath()
              mctx.arc(r.x, r.y, outer1, 0, Math.PI * 2)
              mctx.fill()
            }
            var age2 = r.age - 0.16
            var dur2 = r.maxAge - 0.16
            if (!reducedMotion && age2 > 0 && age2 < dur2) {
              var p2 = age2 / dur2
              var r2 = 6 + (1 - Math.pow(1 - p2, 3)) * (r.maxR * 0.82)
              var fade2 = Math.pow(1 - p2, 1.50) * 0.72
              var band2 = 16
              if (fade2 > 0.015) {
                var inner2 = Math.max(0, r2 - band2)
                var outer2 = r2 + band2
                var g2 = mctx.createRadialGradient(r.x, r.y, inner2, r.x, r.y, outer2)
                var mid2 = Math.max(0.05, Math.min(0.95, (r2 - inner2) / Math.max(1, outer2 - inner2)))
                g2.addColorStop(0, 'rgba(255,255,255,0)')
                g2.addColorStop(mid2, 'rgba(255,255,255,' + fade2.toFixed(3) + ')')
                g2.addColorStop(1, 'rgba(255,255,255,0)')
                mctx.fillStyle = g2
                mctx.beginPath()
                mctx.arc(r.x, r.y, outer2, 0, Math.PI * 2)
                mctx.fill()
              }
            }
          }

          // 3. Composite the crisp full-pane monospace code sheet through the 3D mask
          mctx.globalCompositeOperation = 'source-in'
          mctx.globalAlpha = 1
          mctx.drawImage(sheet, 0, 0, sz.w, sz.h)

          // 4. Subtle accent sweep across the whale's code glyphs when clicked near it
          if (whaleVisible && whale.glow > 0.01) {
            mctx.globalCompositeOperation = 'source-atop'
            var sweepPos = (1 - whale.glow) * 2 - 1 // -1 snout to +1 tail
            var pulseX = whale.x - whale.facing * sweepPos * whale.drawW * 0.48
            var pulseR = whale.drawW * 0.36
            var pg = mctx.createRadialGradient(pulseX, whale.y, 0, pulseX, whale.y, pulseR)
            pg.addColorStop(0, 'rgba(' + pal.accent + ',' + (whale.glow * 0.78).toFixed(3) + ')')
            pg.addColorStop(1, 'rgba(' + pal.accent + ',0)')
            mctx.fillStyle = pg
            mctx.fillRect(whale.x - whale.drawW * 0.7, whale.y - whale.drawH * 0.7, whale.drawW * 1.4, whale.drawH * 1.4)
          }

          // 5. Blit composited code-art layer onto main canvas
          ctx2d.drawImage(mc, 0, 0, sz.w, sz.h)
        }

        function drawDirectFallback(pal, sz) {
          // Lightweight non-composited fallback for headless/mock canvas environments
          ctx2d.font = HERO_WHALE_FONT
          ctx2d.textBaseline = 'top'
          ctx2d.textAlign = 'left'
          if (whale.phase === 'swim' && whale.alpha > 0.005) {
            var field = heroWhaleBakedField()
            var halfW = whale.drawW * 0.5
            var halfH = whale.drawH * 0.5
            var c0 = Math.max(0, Math.floor((whale.x - halfW) / HERO_WHALE_CELL_W))
            var c1 = Math.min(Math.ceil(sz.w / HERO_WHALE_CELL_W), Math.ceil((whale.x + halfW) / HERO_WHALE_CELL_W))
            var r0 = Math.max(0, Math.floor((whale.y - halfH) / HERO_WHALE_CELL_H))
            var r1 = Math.min(Math.ceil(sz.h / HERO_WHALE_CELL_H), Math.ceil((whale.y + halfH) / HERO_WHALE_CELL_H))
            ctx2d.fillStyle = 'rgba(' + pal.ink + ',' + (whale.alpha * pal.sheetAlpha * 0.75).toFixed(3) + ')'
            for (var row = r0; row <= r1; row += 2) {
              var py = row * HERO_WHALE_CELL_H
              var ly = ((py - whale.y) / Math.max(1, whale.drawH)) * 0.98
              for (var col = c0; col <= c1; col += 2) {
                var px = col * HERO_WHALE_CELL_W
                var lx = (-whale.facing * (px - whale.x) / Math.max(1, whale.drawW)) * 2.10
                if (heroWhaleSampleField(field, lx, ly) < 0.20) continue
                var ch = heroWhaleGridChar(col, row)
                if (ch !== ' ') ctx2d.fillText(ch, px, py)
              }
            }
          }
          for (var ri = 0; ri < ripples.length; ri++) {
            var r = ripples[ri]
            var p1 = Math.min(1, r.age / r.maxAge)
            var r1 = 8 + (1 - Math.pow(1 - p1, 3)) * r.maxR
            var fade1 = Math.pow(1 - p1, 1.45)
            if (fade1 <= 0.02) continue
            ctx2d.fillStyle = 'rgba(' + pal.ink + ',' + (fade1 * pal.sheetAlpha).toFixed(3) + ')'
            for (var a = 0; a < 16; a++) {
              var ang = (a / 16) * Math.PI * 2
              var gx = r.x + Math.cos(ang) * r1
              var gy = r.y + Math.sin(ang) * r1
              var ch2 = heroWhaleGridChar(Math.floor(gx / HERO_WHALE_CELL_W), Math.floor(gy / HERO_WHALE_CELL_H))
              if (ch2 !== ' ') ctx2d.fillText(ch2, gx, gy)
            }
          }
        }

        function tick(now) {
          rafId = 0
          if (disposed) return
          if (typeof document !== 'undefined' && document.hidden) return
          var dt = lastTime > 0 ? Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000)) : 0.016
          lastTime = now
          var nowSec = now / 1000
          if (nowSec - lastThemeCheck > 1.0) {
            lastThemeCheck = nowSec
            lightMode = heroDetectLightBackground(props.paneEl)
          }

          var sz = syncCanvasResolution()
          ctx2d.clearRect(0, 0, sz.w, sz.h)

          // Advance side-profile humpback whale kinematics (serene single-harmonic glide)
          if (whale.phase === 'swim') {
            whale.age += dt
            wakeAcc += dt
            whale.boost = Math.max(0, whale.boost - dt * 0.65)
            whale.glow = Math.max(0, whale.glow - dt * 0.58)
            whale.dodgeY *= Math.pow(0.42, dt)
            // Single slow, majestic tailbeat (~4.2s per cycle); subtle thrust pulse
            // locked at 2x the stroke phase (one gentle surge per downstroke/upstroke).
            var strokeRate = reducedMotion ? 0.55 : (1.50 + whale.boost * 1.15)
            whale.wavePhase += dt * strokeRate
            var surge = reducedMotion ? 1 : (1 + 0.075 * Math.cos(2 * whale.wavePhase - 0.6))
            whale.speed = whale.baseSpeed * surge * (1 + whale.boost * 0.45)

            var vx = whale.facing * whale.speed
            whale.x += vx * dt

            var spanX = whale.endX - whale.startX
            var progress = spanX !== 0 ? Math.max(0, Math.min(1, (whale.x - whale.startX) / spanX)) : 0
            var smoothP = progress * progress * (3 - 2 * progress)
            var idealY = whale.startY + (whale.endY - whale.startY) * smoothP + whale.archAmp * Math.sin(Math.PI * progress) + whale.dodgeY
            var yPad = whale.drawH * 0.46 + 14
            var yMin = yPad
            var yMax = sz.h - yPad
            if (yMin > yMax) { yMin = sz.h * 0.5; yMax = yMin }
            idealY = Math.max(yMin, Math.min(yMax, idealY))

            var desiredVy = Math.max(-28, Math.min(28, (idealY - whale.y) * 1.45))
            whale.vy += (desiredVy - whale.vy) * Math.min(1, dt * 3.2)
            whale.y = Math.max(yMin, Math.min(yMax, whale.y + whale.vy * dt))

            // Smooth, dignified heading aligned to the glide slope (±8.5 deg max).
            var targetPitch = Math.max(-0.15, Math.min(0.15, Math.atan2(-whale.vy, Math.max(32, whale.speed))))
            var omega = 4.2
            var accel = omega * omega * (targetPitch - whale.pitch) - 2 * omega * whale.pitchVel
            whale.pitchVel += accel * dt
            var rateCap = reducedMotion ? 0.20 : 0.36
            whale.pitchVel = Math.max(-rateCap, Math.min(rateCap, whale.pitchVel))
            whale.pitch += whale.pitchVel * dt

            var fadeIn = Math.min(1, whale.age / 2.4)
            var outPad = whale.drawW * 0.56
            var pastExit = whale.facing > 0 ? whale.x > sz.w + outPad : whale.x < -outPad
            var nearExit = whale.age > whale.duration * 0.87 ? Math.max(0, 1 - (whale.age - whale.duration * 0.87) / 2.2) : 1
            whale.alpha = fadeIn * nearExit

            if (pastExit || whale.age > whale.duration + 3.5 || (whale.alpha <= 0.005 && whale.age > 3)) {
              whale.phase = 'rest'
              whale.alpha = 0
              whale.restLeft = 4.2 + Math.random() * 3.2
              scheduleWake(whale.restLeft)
            }
          }

          for (var ti = wakeTokens.length - 1; ti >= 0; ti--) {
            var tok = wakeTokens[ti]
            tok.age += dt
            tok.x += tok.vx * dt
            tok.y += tok.vy * dt
            tok.vx *= 0.985
            tok.vy *= 0.985
            if (tok.age >= tok.maxAge) wakeTokens.splice(ti, 1)
          }

          for (var ri = ripples.length - 1; ri >= 0; ri--) {
            ripples[ri].age += dt
            if (ripples[ri].age >= ripples[ri].maxAge) ripples.splice(ri, 1)
          }

          var pal = palette()
          drawWakeTokens(pal)
          if (canComposite) drawComposited(pal, sz)
          else drawDirectFallback(pal, sz)
          drawRippleHairlines(pal)

          if (whale.phase === 'swim' || ripples.length > 0 || wakeTokens.length > 0) {
            if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
              rafId = window.requestAnimationFrame(tick)
            }
          }
        }

        var themeObserver = null
        if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.body) {
          try {
            themeObserver = new MutationObserver(function () {
              lightMode = heroDetectLightBackground(props.paneEl)
              codeSheetKey = ''
            })
            themeObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
          } catch (e) { themeObserver = null }
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
          document.addEventListener('pointerdown', onPointerDown, { passive: true })
          document.addEventListener('visibilitychange', onVisibility)
        }
        scheduleWake(whale.restLeft)

        return function () {
          disposed = true
          stopLoop()
          clearWakeTimer()
          if (themeObserver) { try { themeObserver.disconnect() } catch (e) { /* ignore */ } }
          if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
            document.removeEventListener('pointerdown', onPointerDown)
            document.removeEventListener('visibilitychange', onVisibility)
          }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [enabled, !!(box && box.width > 0)])

      if (!enabled || !box) return null
      var stageStyle = {
        left: (box.whaleLeft != null ? box.whaleLeft : box.left) + 'px',
        top: (box.whaleTop != null ? box.whaleTop : box.stageTop) + 'px',
        width: (box.whaleWidth != null ? box.whaleWidth : box.width) + 'px',
        height: (box.whaleHeight != null ? box.whaleHeight : Math.max(240, box.stageBottom - box.stageTop)) + 'px',
      }
      return React.createElement('div', {
        className: 'dshus-whale-stage',
        style: stageStyle,
        'aria-hidden': true,
      }, React.createElement('canvas', { ref: canvasRef, className: 'dshus-whale-canvas' }))
    }

function HeroBrandAnchor(props) {
      var size = (props && Number(props.size)) || 28
      var anchorRef = React.useRef(null)
      var paneElRef = React.useRef(null)
      var ownerIdRef = React.useRef('')
      if (!ownerIdRef.current) ownerIdRef.current = 'hero-' + (++homeHeroInstanceSeq)
      var ownerId = ownerIdRef.current
      var localBoxState = React.useState(null)
      var localBox = localBoxState[0], setLocalBox = localBoxState[1]
      var localBoxRef = React.useRef(null)
      var hero = useHomeHeroState()
      var active = hero.enabled && !hero.collapsed
      var whaleActive = hero.whaleEnabled !== false
      var layered = active || whaleActive
      React.useEffect(function () {
        var markEl = anchorRef.current
        if (!markEl) return undefined
        // Do not hijack main hero stage when rendered inside a narrow embedded rightbar chat.
        var isEmbedded = false
        try {
          if (typeof markEl.closest === 'function' && markEl.closest('[data-rightbar-col], [class*="embeddedBody"]')) {
            isEmbedded = true
          }
        } catch (e) { isEmbedded = false }
        if (isEmbedded) return undefined

        homeHeroActiveOwner = ownerId
        homeHeroState.mounted = true
        homeHeroNotify()

        var disposed = false
        var rafId = 0
        var animRafId = 0
        var animDeadline = 0
        var retryTimer = null
        var zeroWidthTimer = null
        var settleTimer = null
        var settleTimer2 = null
        var settleTimer3 = null
        var observer = null
        var frameObserver = null
        var domWatchObserver = null
        var boundFrame = null
        var boundScroll = null
        var bound = null
        var hiddenWatermarks = []
        var appliedGap = 0
        var lastWinH = 0
        var lastClipH = 0
        var lastCompH = 0
        var lastNonGapH = 0
        var lastHeroChildCount = 0
        var trimCount = 0
        var observedEls = []

        function ownsEl(el) {
          if (!el || typeof el.getAttribute !== 'function') return true
          var curOwner = el.getAttribute('data-dshus-hero-owner')
          return !curOwner || curOwner === ownerId
        }

        function claimEl(el) {
          if (el && typeof el.setAttribute === 'function') el.setAttribute('data-dshus-hero-owner', ownerId)
        }

        function clearWatermarks() {
          for (var wi = 0; wi < hiddenWatermarks.length; wi++) {
            try {
              var wm = hiddenWatermarks[wi]
              if (wm && wm.removeAttribute && ownsEl(wm)) {
                wm.removeAttribute('data-dshus-hero-watermark')
                wm.removeAttribute('data-dshus-hero-owner')
              }
            } catch (e) { /* ignore */ }
          }
          hiddenWatermarks = []
        }

        function syncWatermarks(nodes) {
          clearWatermarks()
          if (!whaleActive || !nodes) return
          hiddenWatermarks = findHostWatermarkNodes(nodes, markEl)
          for (var wi = 0; wi < hiddenWatermarks.length; wi++) {
            try {
              if (hiddenWatermarks[wi] && hiddenWatermarks[wi].setAttribute) {
                claimEl(hiddenWatermarks[wi])
                hiddenWatermarks[wi].setAttribute('data-dshus-hero-watermark', '1')
              }
            } catch (e) { /* ignore */ }
          }
        }

        function clearHeroGap(nodes) {
          if (!nodes) return
          try {
            if (nodes.headline && ownsEl(nodes.headline)) {
              if (nodes.headline.removeAttribute) {
                nodes.headline.removeAttribute('data-dshus-hero-head')
                nodes.headline.removeAttribute('data-dshus-hero-layer')
                nodes.headline.removeAttribute('data-dshus-hero-owner')
              }
              if (nodes.headline.style && nodes.headline.style.removeProperty) nodes.headline.style.removeProperty('--dshus-hero-gap')
            }
            if (Array.isArray(nodes.composerSiblings)) {
              nodes.composerSiblings.forEach(function (sib) {
                if (sib && sib.removeAttribute && ownsEl(sib)) {
                  sib.removeAttribute('data-dshus-hero-composer')
                  sib.removeAttribute('data-dshus-hero-owner')
                }
              })
            }
          } catch (e) { /* ignore */ }
        }

        function applyHeroLayer(nodes) {
          if (!nodes) return
          try {
            if (nodes.headline && nodes.headline.setAttribute) {
              if (layered) {
                claimEl(nodes.headline)
                nodes.headline.setAttribute('data-dshus-hero-layer', '1')
              } else if (ownsEl(nodes.headline)) {
                nodes.headline.removeAttribute('data-dshus-hero-layer')
              }
            }
            if (Array.isArray(nodes.composerSiblings)) {
              nodes.composerSiblings.forEach(function (sib) {
                if (!sib) return
                if (layered && sib.setAttribute) {
                  claimEl(sib)
                  sib.setAttribute('data-dshus-hero-composer', '1')
                } else if (!layered && sib.removeAttribute && ownsEl(sib)) {
                  sib.removeAttribute('data-dshus-hero-composer')
                }
              })
            }
          } catch (e) { /* ignore */ }
        }

        function measureComposerHeight(nodes, winH) {
          if (!nodes) return 145
          var topY = Infinity
          var botY = -Infinity
          var sibs = Array.isArray(nodes.composerSiblings) && nodes.composerSiblings.length > 0
            ? nodes.composerSiblings
            : [nodes.bottomAnchor, nodes.lastFlowChild]
          for (var i = 0; i < sibs.length; i++) {
            var el = sibs[i]
            if (!el || typeof el.getBoundingClientRect !== 'function') continue
            var r = el.getBoundingClientRect()
            if (!r || !(r.height > 0)) continue
            if (r.top < topY) topY = r.top
            if (r.bottom > botY) botY = r.bottom
          }
          if (botY > topY && isFinite(topY) && isFinite(botY)) {
            return Math.max(100, Math.min(Math.round(winH * 0.65), Math.round(botY - topY)))
          }
          return 145
        }

        function getHeroClipBounds(nodes, winH) {
          var paneEl = nodes && (nodes.pane || nodes.hero)
          var paneR = paneEl && typeof paneEl.getBoundingClientRect === 'function' ? paneEl.getBoundingClientRect() : null
          var clipTop = Math.max(36, Math.round(paneR && paneR.height > 0 ? paneR.top : 40))
          var clipBottom = paneR && paneR.height > 0 ? Math.min(winH, Math.round(paneR.bottom)) : winH
          var hosts = [nodes && nodes.scrollHost, nodes && nodes.clipHost]
          for (var hi = 0; hi < hosts.length; hi++) {
            var hEl = hosts[hi]
            if (!hEl || typeof hEl.getBoundingClientRect !== 'function') continue
            var hr = hEl.getBoundingClientRect()
            if (!hr || !(hr.height >= 200)) continue
            if (hr.top > clipTop && hr.top < winH - 200) clipTop = Math.round(hr.top)
            if (hr.bottom < clipBottom && hr.bottom > clipTop + 200) clipBottom = Math.round(hr.bottom)
          }
          // Account for any top conversation header bar inside the center pane (e.g.
          // ConversationHeader holding split/rightbar icons) even if positioned over scrollBody.
          var headerParents = [nodes && nodes.pane, nodes && nodes.scrollHost && nodes.scrollHost.parentElement]
          var paneW = paneR && paneR.width > 0 ? paneR.width : 0
          for (var pi = 0; pi < headerParents.length; pi++) {
            var hp = headerParents[pi]
            if (!hp || !hp.children) continue
            for (var ci = 0; ci < hp.children.length; ci++) {
              var sib = hp.children[ci]
              if (!sib || sib === (nodes && nodes.hero) || sib === (nodes && nodes.scrollHost) || sib === (nodes && nodes.clipHost)) continue
              if (typeof sib.contains === 'function' && sib.contains(markEl)) continue
              if (typeof sib.getBoundingClientRect !== 'function') continue
              var sr = sib.getBoundingClientRect()
              if (!sr || sr.height < 24 || sr.height > 80 || sr.top > 90 || sr.bottom > 140) continue
              if (paneW > 0 && sr.width < paneW * 0.5) continue
              if (sr.bottom > clipTop) clipTop = Math.round(sr.bottom)
            }
          }
          if (clipBottom < clipTop + 200) clipBottom = Math.max(clipTop + 200, winH)
          return {
            top: clipTop,
            bottom: clipBottom,
            height: Math.max(200, clipBottom - clipTop),
          }
        }

        function measureNonGapHeight(nodes, winH) {
          var markR = markEl && typeof markEl.getBoundingClientRect === 'function' ? markEl.getBoundingClientRect() : null
          var headH = markR && markR.height > 0 ? Math.min(72, Math.max(36, Math.round(markR.height + 16))) : 48
          var compH = measureComposerHeight(nodes, winH)
          var fallback = headH + compH + 56
          var heroEl = nodes && nodes.hero
          var heroR = heroEl && typeof heroEl.getBoundingClientRect === 'function' ? heroEl.getBoundingClientRect() : null
          var hasAppliedGap = !!(nodes && nodes.headline && typeof nodes.headline.getAttribute === 'function' && nodes.headline.getAttribute('data-dshus-hero-head') === '1')
          var effectiveGap = hasAppliedGap ? appliedGap : 0
          if (heroR && heroR.height > 0) {
            var measured = Math.round(heroR.height - effectiveGap)
            if (measured >= headH + compH - 12 && measured <= headH + compH + 160) {
              return Math.max(headH + compH, measured)
            }
          }
          return fallback
        }

        function computeDesiredGap(nodes) {
          var winH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 820
          var clip = getHeroClipBounds(nodes, winH)
          var nonGapH = measureNonGapHeight(nodes, winH)
          // Keep headline + card + composer (including composerHero padding-bottom and flex gaps)
          // comfortably inside the actual scrollport below ConversationHeader, and cap the gap
          // near the natural Home Card height (~460-520px) so tall screens stay balanced.
          var maxFit = Math.floor(clip.height - nonGapH - 64)
          return Math.max(120, Math.min(520, maxFit))
        }

        function applyHeroGap(nodes, gapPx) {
          if (!nodes || !nodes.headline) return
          appliedGap = gapPx
          try {
            claimEl(nodes.headline)
            if (nodes.headline.setAttribute) nodes.headline.setAttribute('data-dshus-hero-head', '1')
            if (nodes.headline.style && nodes.headline.style.setProperty) nodes.headline.style.setProperty('--dshus-hero-gap', gapPx + 'px')
          } catch (e) { /* ignore */ }
          applyHeroLayer(nodes)
        }

        function observeHeroEl(el) {
          if (!observer || !el || observedEls.indexOf(el) !== -1) return
          observedEls.push(el)
          try { observer.observe(el) } catch (e) { /* ignore */ }
        }

        function attachObserversForNodes(nodes) {
          if (!nodes) return
          if (observer) {
            observeHeroEl(nodes.pane)
            observeHeroEl(nodes.scrollHost)
            observeHeroEl(nodes.clipHost)
            observeHeroEl(nodes.hero)
            observeHeroEl(nodes.headline)
            observeHeroEl(nodes.bottomAnchor)
            observeHeroEl(nodes.lastFlowChild)
            if (Array.isArray(nodes.composerSiblings)) {
              for (var oi = 0; oi < nodes.composerSiblings.length; oi++) observeHeroEl(nodes.composerSiblings[oi])
            }
          }
        }

        function measure() {
          if (disposed || !bound) return
          var heroChildCount = bound.hero && bound.hero.children ? bound.hero.children.length : 0
          var headlineStripped = active && bound.headline && typeof bound.headline.getAttribute === 'function' && bound.headline.getAttribute('data-dshus-hero-head') !== '1'
          var needsRebind = (bound.pane && bound.pane.isConnected === false)
            || (bound.hero && bound.hero.isConnected === false)
            || (bound.headline && bound.headline.isConnected === false)
            || (lastHeroChildCount > 0 && heroChildCount !== lastHeroChildCount)
            || headlineStripped
          if (needsRebind) {
            var rebound = findHeroLayoutNodes(markEl)
            if (rebound) {
              bound = rebound
              paneElRef.current = rebound.pane || rebound.hero
              lastHeroChildCount = rebound.hero && rebound.hero.children ? rebound.hero.children.length : 0
              if (headlineStripped) appliedGap = 0
              if (active) applyHeroGap(rebound, computeDesiredGap(rebound))
              else { appliedGap = 0; clearHeroGap(rebound); applyHeroLayer(rebound) }
              syncWatermarks(rebound)
              attachObserversForNodes(rebound)
            }
          }
          var paneEl = bound.pane || bound.hero
          var heroEl = bound.hero || paneEl
          if (!heroEl || typeof heroEl.getBoundingClientRect !== 'function') return
          try {
            var winW = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280
            var winH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 820
            var paneR = paneEl && typeof paneEl.getBoundingClientRect === 'function' ? paneEl.getBoundingClientRect() : null
            var heroR = heroEl.getBoundingClientRect()
            var markR = typeof markEl.getBoundingClientRect === 'function' ? markEl.getBoundingClientRect() : null
            var hr = bound.headline && typeof bound.headline.getBoundingClientRect === 'function' ? bound.headline.getBoundingClientRect() : markR
            var br = bound.bottomAnchor && typeof bound.bottomAnchor.getBoundingClientRect === 'function' ? bound.bottomAnchor.getBoundingClientRect() : null
            var lr = bound.lastFlowChild && typeof bound.lastFlowChild.getBoundingClientRect === 'function' ? bound.lastFlowChild.getBoundingClientRect() : br
            if (!heroR || !(heroR.width > 0)) {
              if (!disposed && zeroWidthTimer === null && typeof setTimeout === 'function') {
                zeroWidthTimer = setTimeout(function () { zeroWidthTimer = null; scheduleMeasure() }, 150)
              }
              return
            }

            var hasPane = !!(paneR && paneR.width > 0)
            var clip = getHeroClipBounds(bound, winH)
            var stageTop = clip.top
            var curHeadTop = markR && markR.height > 0
              ? ((hr && hr.height > 0 && hr.height <= markR.height + 40) ? Math.min(markR.top, hr.top) : markR.top)
              : (hr ? hr.top : 80)
            var compH = measureComposerHeight(bound, winH)
            var nonGapH = measureNonGapHeight(bound, winH)
            var scrollEl = bound.scrollHost || bound.clipHost || boundScroll

            if (active && bound.headline) {
              // Dynamically re-balance the hero gap whenever the viewport/scrollport height
              // or composer/hero non-gap height changes (e.g. pasting images / multi-line text / clearing).
              if ((lastWinH > 0 && Math.abs(winH - lastWinH) >= 8)
                || (lastClipH > 0 && Math.abs(clip.height - lastClipH) >= 4)
                || (lastCompH > 0 && Math.abs(compH - lastCompH) >= 4)
                || (lastNonGapH > 0 && Math.abs(nonGapH - lastNonGapH) >= 4)) {
                lastWinH = winH
                lastClipH = clip.height
                lastCompH = compH
                lastNonGapH = nonGapH
                trimCount = 0
                var nextGap = computeDesiredGap(bound)
                if (Math.abs(nextGap - appliedGap) >= 4) {
                  applyHeroGap(bound, nextGap)
                  if (scrollEl && scrollEl.scrollTop > 0) {
                    try { scrollEl.scrollTop = 0 } catch (e) { /* ignore */ }
                  }
                  scheduleMeasure()
                  return
                }
              }
              // Guard top clipping below ConversationHeader, bottom clipping (including
              // composerHero's padding-bottom), AND real scrollport overflow.
              var topOverflow = curHeadTop < clip.top + 16 ? Math.ceil((clip.top + 22) - curHeadTop) : 0
              var curBottom = Math.max(
                lr && lr.bottom > 0 ? lr.bottom : 0,
                heroR && heroR.bottom > 0 && heroR.bottom <= winH + 240 ? heroR.bottom : 0
              )
              var botOverflow = curBottom > clip.bottom - 12 ? Math.ceil(curBottom - (clip.bottom - 20)) : 0
              var scrollOverflow = (scrollEl && scrollEl.clientHeight > 0 && scrollEl.scrollHeight > scrollEl.clientHeight + 2)
                ? Math.ceil(scrollEl.scrollHeight - scrollEl.clientHeight + 20)
                : 0
              var totalOverflow = Math.max(topOverflow * 2, topOverflow + botOverflow, scrollOverflow)
              if (totalOverflow > 0 && appliedGap > 120 && trimCount < 6) {
                var trimmed = Math.max(120, appliedGap - totalOverflow)
                if (trimmed < appliedGap) {
                  trimCount++
                  applyHeroGap(bound, trimmed)
                  if (scrollEl && scrollEl.scrollTop > 0) {
                    try { scrollEl.scrollTop = 0 } catch (e) { /* ignore */ }
                  }
                  scheduleMeasure()
                  return
                }
              }
            }
            lastWinH = winH
            lastClipH = clip.height
            lastCompH = compH
            lastNonGapH = nonGapH

            // Anchor horizontally to the real hero column (headline + composer stack)
            // clamped inside the real center-pane so the card stays pixel-centered under
            // the headline whether the left sidebar or right panel is open or collapsed.
            var paneLeft = hasPane ? Math.round(paneR.left) : 0
            var paneRight = hasPane ? Math.min(winW, Math.round(paneR.left + paneR.width)) : winW
            var stageLeft = Math.round(heroR.left)
            var stageWidth = Math.round(heroR.width)
            if (hasPane && paneR.width >= heroR.width) {
              var clampedLeft = Math.max(paneLeft, stageLeft)
              var clampedRight = Math.min(paneRight, stageLeft + stageWidth)
              if (clampedRight - clampedLeft >= 240) {
                stageLeft = clampedLeft
                stageWidth = clampedRight - clampedLeft
              } else {
                stageLeft = paneLeft
                stageWidth = Math.max(240, paneRight - paneLeft)
              }
            }
            if (stageWidth < 360) {
              var cx = Math.round(heroR.left + heroR.width / 2)
              var minBound = hasPane ? Math.max(0, paneLeft) : 0
              var maxBound = hasPane ? paneRight : winW
              var availW = Math.max(280, maxBound - minBound)
              stageWidth = Math.min(620, Math.max(Math.min(360, availW), Math.min(availW, winW - 40)))
              stageLeft = Math.max(minBound, Math.min(maxBound - stageWidth, Math.round(cx - stageWidth / 2)))
            }
            var stageBottom = clip.bottom

            // Full conversation canvas bounds for the free-swimming whale (spans center pane edge-to-edge)
            var whaleViewLeft = hasPane && paneR.width >= heroR.width ? Math.max(0, paneLeft) : Math.max(0, stageLeft)
            var whaleWidth = hasPane && paneR.width >= heroR.width ? Math.max(240, Math.min(winW - whaleViewLeft, paneRight - whaleViewLeft)) : Math.max(stageWidth, winW - whaleViewLeft)
            var whaleViewTop = Math.max(36, Math.round(hasPane ? Math.min(paneR.top, 44) : 40))
            var whaleHeight = Math.max(240, winH - whaleViewTop)

            // Anchor top right below the actual headline text line (markR), immune to any
            // tall decorative watermark sitting inside headChild, and never above stageTop.
            var headBottom = markR && markR.height > 0 ? Math.min(hr ? hr.bottom : markR.bottom + 8, markR.bottom + 20) : (hr ? hr.bottom : 120)
            var headTop = curHeadTop
            var topY = Math.max(stageTop + 12, Math.round(headBottom + 16))
            var bottomY = br && br.top > 0 ? Math.round(br.top - 14) : Math.round(winH - 180)
            var align = 'top'

            if (active && (bottomY - topY) < 150) {
              if ((headTop - stageTop) >= 200) {
                topY = stageTop + 12
                bottomY = Math.round(headTop - 14)
                align = 'bottom'
              } else {
                bottomY = Math.max(topY + 120, bottomY)
              }
            }

            var origin = heroFixedOrigin(markEl)
            var clampedBottom = Math.max(topY + 120, bottomY)
            var nextBox = {
              left: stageLeft - origin.x,
              width: stageWidth,
              stageTop: stageTop - origin.y,
              stageBottom: stageBottom - origin.y,
              top: topY - origin.y,
              bottom: clampedBottom - origin.y,
              headTop: Math.round(headTop) - origin.y,
              align: align,
              whaleLeft: whaleViewLeft - origin.x,
              whaleTop: whaleViewTop - origin.y,
              whaleWidth: whaleWidth,
              whaleHeight: whaleHeight,
              whaleViewLeft: whaleViewLeft,
              whaleViewTop: whaleViewTop,
            }
            var prev = localBoxRef.current
            if (!prev || Math.abs(prev.left - nextBox.left) >= 1 || Math.abs(prev.width - nextBox.width) >= 1 || Math.abs(prev.top - nextBox.top) >= 1 || Math.abs(prev.bottom - nextBox.bottom) >= 1 || Math.abs(prev.stageTop - nextBox.stageTop) >= 1 || Math.abs((prev.whaleLeft || 0) - nextBox.whaleLeft) >= 1 || Math.abs((prev.whaleTop || 0) - nextBox.whaleTop) >= 1 || Math.abs((prev.whaleWidth || 0) - nextBox.whaleWidth) >= 1 || Math.abs((prev.whaleHeight || 0) - nextBox.whaleHeight) >= 1 || prev.align !== nextBox.align) {
              localBoxRef.current = nextBox
              setLocalBox(nextBox)
              if (homeHeroActiveOwner === ownerId) {
                homeHeroState.mounted = true
                homeHeroState.box = nextBox
                homeHeroNotify()
              }
            }
          } catch (e) { /* measurement is best-effort */ }
        }

        function scheduleMeasure() {
          if (disposed) return
          if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            if (rafId && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(rafId)
            rafId = window.requestAnimationFrame(function () { rafId = 0; measure() })
          } else {
            measure()
          }
        }

        function trackLayoutTransition(durationMs) {
          if (disposed) return
          measure()
          if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return
          var now = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
          var target = now + (durationMs || 420)
          if (target > animDeadline) animDeadline = target
          if (animRafId) return
          function step() {
            animRafId = 0
            if (disposed) return
            measure()
            var tNow = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
            var stillAnimating = false
            try {
              stillAnimating = !!(boundFrame && typeof boundFrame.hasAttribute === 'function' && boundFrame.hasAttribute('data-animating'))
            } catch (e) { stillAnimating = false }
            if (tNow < animDeadline || stillAnimating) {
              animRafId = window.requestAnimationFrame(step)
            }
          }
          animRafId = window.requestAnimationFrame(step)
        }

        function onFrameTransitionEnd() {
          scheduleMeasure()
        }

        function onScrollMeasure() {
          scheduleMeasure()
        }

        function onResize() {
          trimCount = 0
          scheduleMeasure()
        }

        function bindNodes(attempts) {
          if (disposed || bound) return
          var nodes = findHeroLayoutNodes(markEl)
          if (!nodes) {
            if (attempts < 50 && typeof setTimeout === 'function') {
              var delay = attempts < 20 ? 60 : 220
              retryTimer = setTimeout(function () { retryTimer = null; bindNodes(attempts + 1) }, delay)
            }
            return
          }
          if (domWatchObserver) {
            try { domWatchObserver.disconnect() } catch (e) { /* ignore */ }
            domWatchObserver = null
          }
          bound = nodes
          paneElRef.current = nodes.pane || nodes.hero
          lastWinH = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 820
          lastClipH = getHeroClipBounds(nodes, lastWinH).height
          lastCompH = measureComposerHeight(nodes, lastWinH)
          lastNonGapH = measureNonGapHeight(nodes, lastWinH)
          lastHeroChildCount = nodes.hero && nodes.hero.children ? nodes.hero.children.length : 0
          if (active) {
            applyHeroGap(nodes, computeDesiredGap(nodes))
          } else {
            clearHeroGap(nodes)
            applyHeroLayer(nodes)
          }
          syncWatermarks(nodes)
          observedEls = []
          observer = typeof window !== 'undefined' && window.ResizeObserver ? new window.ResizeObserver(scheduleMeasure) : null
          attachObserversForNodes(nodes)
          if (nodes.frame) {
            boundFrame = nodes.frame
            if (typeof window !== 'undefined' && typeof window.MutationObserver === 'function') {
              try {
                frameObserver = new window.MutationObserver(function () { trackLayoutTransition(420) })
                frameObserver.observe(boundFrame, {
                  attributes: true,
                  attributeFilter: ['data-sidebar-collapsed', 'data-rightbar-collapsed', 'data-rightbar-fullscreen', 'data-animating', 'style', 'class'],
                })
              } catch (e) { frameObserver = null }
            }
            if (typeof boundFrame.addEventListener === 'function') {
              boundFrame.addEventListener('transitionend', onFrameTransitionEnd)
            }
          }
          if (nodes.scrollHost && typeof nodes.scrollHost.addEventListener === 'function') {
            boundScroll = nodes.scrollHost
            boundScroll.addEventListener('scroll', onScrollMeasure, { passive: true })
          }
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('resize', onResize)
          }
          scheduleMeasure()
          if (typeof setTimeout === 'function') {
            settleTimer = setTimeout(function () {
              settleTimer = null
              syncWatermarks(bound || nodes)
              scheduleMeasure()
            }, 160)
            settleTimer2 = setTimeout(function () {
              settleTimer2 = null
              syncWatermarks(bound || nodes)
              scheduleMeasure()
            }, 480)
            settleTimer3 = setTimeout(function () {
              settleTimer3 = null
              syncWatermarks(bound || nodes)
              scheduleMeasure()
            }, 1200)
          }
        }

        bindNodes(0)
        // If composer/inputBar mounts lazily after the hero mark (e.g. cold workspace
        // switch), watch the surrounding conversation subtree so we bind immediately.
        if (!bound && typeof window !== 'undefined' && typeof window.MutationObserver === 'function') {
          try {
            var watchRoot = (typeof markEl.closest === 'function' && markEl.closest('[data-conversation-content], [data-phase], [data-composer-seat]')) || (typeof document !== 'undefined' ? document.body : null)
            if (watchRoot) {
              domWatchObserver = new window.MutationObserver(function () {
                if (!bound && !disposed) bindNodes(0)
              })
              domWatchObserver.observe(watchRoot, { childList: true, subtree: true })
            }
          } catch (e) { domWatchObserver = null }
        }
        return function () {
          disposed = true
          if (retryTimer !== null && typeof clearTimeout === 'function') clearTimeout(retryTimer)
          if (zeroWidthTimer !== null && typeof clearTimeout === 'function') clearTimeout(zeroWidthTimer)
          if (settleTimer !== null && typeof clearTimeout === 'function') clearTimeout(settleTimer)
          if (settleTimer2 !== null && typeof clearTimeout === 'function') clearTimeout(settleTimer2)
          if (settleTimer3 !== null && typeof clearTimeout === 'function') clearTimeout(settleTimer3)
          if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(rafId)
          if (animRafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(animRafId)
          if (observer) observer.disconnect()
          if (frameObserver) frameObserver.disconnect()
          if (domWatchObserver) domWatchObserver.disconnect()
          if (boundFrame && typeof boundFrame.removeEventListener === 'function') {
            boundFrame.removeEventListener('transitionend', onFrameTransitionEnd)
          }
          if (boundScroll && typeof boundScroll.removeEventListener === 'function') {
            boundScroll.removeEventListener('scroll', onScrollMeasure)
          }
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('resize', onResize)
          }
          clearWatermarks()
          clearHeroGap(bound)
          localBoxRef.current = null
          if (homeHeroActiveOwner === ownerId) {
            homeHeroActiveOwner = ''
            homeHeroState.mounted = false
            homeHeroState.box = null
            homeHeroNotify()
          }
        }
      }, [active, whaleActive])
      var icons = typeof BRAND_ICONS !== 'undefined' ? BRAND_ICONS : null
      var whaleSrc = icons && icons.model_deepseek ? icons.model_deepseek : null
      var cls = 'dshus-hero-mark' + (props && props.className ? ' ' + props.className : '')
      var markElNode = React.createElement('span', {
        ref: anchorRef,
        className: cls,
        style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: size + 'px', height: size + 'px', flex: 'none' },
        'aria-hidden': true,
      }, whaleSrc
        ? React.createElement('img', { src: whaleSrc, alt: '', width: size, height: size, draggable: false, style: { width: size + 'px', height: size + 'px', objectFit: 'contain', display: 'block' } })
        : React.createElement('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'currentColor' },
          React.createElement('path', { d: 'M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9zm0 4.2a4.8 4.8 0 1 1-4.8 4.8A4.8 4.8 0 0 1 12 7.2z' })))
      if (!props || !props.api) return markElNode
      return React.createElement(React.Fragment, null,
        whaleActive && localBox ? React.createElement(HeroWhaleCanvas, { box: localBox, enabled: whaleActive, paneEl: paneElRef.current }) : null,
        markElNode,
        React.createElement(NewSessionHomeOverlay, { api: props.api, box: localBox }),
      )
    }

function NewSessionHomeCard(props) {
      useLocaleRevision()
      var api = props.api
      var appearance = props.appearance || { theme: 'host', accent: 'auto' }
      var tabState = React.useState('overview')
      var tab = tabState[0], setTab = tabState[1]
      var daysState = React.useState(0)
      var days = daysState[0], setDays = daysState[1]
      var dataState = React.useState(null)
      var data = dataState[0], setData = dataState[1]
      var loadingState = React.useState(true)
      var loading = loadingState[0], setLoading = loadingState[1]
      var quotaState = React.useState({ loaded: false, loading: false, providers: null, accounts: null, error: '' })
      var quotaInfo = quotaState[0], setQuotaInfo = quotaState[1]
      var statsReqRef = React.useRef(0)
      var quotaReqRef = React.useRef(0)

      React.useEffect(function () {
        if (!api || typeof api.stats !== 'function') { setLoading(false); return undefined }
        var req = ++statsReqRef.current
        setLoading(true)
        Promise.resolve(api.stats({ days: days })).then(function (body) {
          if (req !== statsReqRef.current) return
          setData(body || null)
          setLoading(false)
        }, function () {
          if (req !== statsReqRef.current) return
          setLoading(false)
        })
        return function () { statsReqRef.current++ }
      }, [api, days])

      function loadQuotas(fresh) {
        if (!api || typeof api.providerQuotas !== 'function') return
        var req = ++quotaReqRef.current
        setQuotaInfo(function (prev) { return Object.assign({}, prev, { loading: true, error: '' }) })
        var tasks = [api.providerQuotas({ fresh: fresh === true })]
        if (typeof api.accountQuotas === 'function') tasks.push(api.accountQuotas({ fresh: fresh === true }))
        Promise.allSettled(tasks).then(function (results) {
          if (req !== quotaReqRef.current) return
          var provBody = results[0] && results[0].status === 'fulfilled' ? results[0].value : null
          var acctBody = results[1] && results[1].status === 'fulfilled' ? results[1].value : null
          var failed = results.every(function (r) { return r.status === 'rejected' })
          setQuotaInfo({
            loaded: true,
            loading: false,
            providers: provBody,
            accounts: acctBody,
            error: failed ? t('配额暂时不可用') : '',
          })
        })
      }

      React.useEffect(function () {
        if (tab === 'quotas' && !quotaInfo.loaded && !quotaInfo.loading) {
          loadQuotas(false)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [tab])

      var totals = (data && data.totals) || null
      var overview = (data && data.overview) || {}
      var byDay = (data && Array.isArray(data.byDay)) ? data.byDay : []
      var byModel = (data && Array.isArray(data.byModel)) ? data.byModel : []

      // Merge models by canonical basename for top-model KPI and 模型 tab
      var mergedModels = []
      var modelMap = Object.create(null)
      for (var mi = 0; mi < byModel.length; mi++) {
        var row = byModel[mi]
        var mKey = sharedNormModelKey(row.model || row.key)
        var existing = modelMap[mKey]
        if (!existing) {
          existing = {
            key: mKey,
            model: sharedModelDisplayName(row.model || row.key),
            provider: row.provider || '',
            providers: row.provider ? [row.provider] : [],
            billed: row.billed || 0,
            calls: row.calls || 0,
            _top: row.billed || 0,
          }
          modelMap[mKey] = existing
          mergedModels.push(existing)
        } else {
          existing.billed += row.billed || 0
          existing.calls += row.calls || 0
          if (row.provider && existing.providers.indexOf(row.provider) === -1) existing.providers.push(row.provider)
          if ((row.billed || 0) > existing._top) {
            existing.model = sharedModelDisplayName(row.model || row.key)
            existing.provider = row.provider || existing.provider
            existing._top = row.billed || 0
          }
        }
      }
      mergedModels.sort(function (a, b) { return (b.billed || 0) - (a.billed || 0) })
      var totalModelBilled = mergedModels.reduce(function (sum, item) { return sum + (item.billed || 0) }, 0)

      var activeDays = days === 0 && Number.isFinite(overview.usedDays)
        ? overview.usedDays
        : byDay.filter(function (d) { return (d.calls || 0) > 0 || (d.billed || 0) > 0 }).length
      var cacheHitRate = null
      if (totals) {
        var cacheBase = (totals.inputTokens || 0) + (totals.cacheReadTokens || 0) + (totals.cacheWriteTokens || 0)
        if (cacheBase > 0) cacheHitRate = (totals.cacheReadTokens || 0) / cacheBase
        else if (days === 0 && Number.isFinite(overview.cacheHitRate)) cacheHitRate = overview.cacheHitRate
      }
      var topModel = mergedModels.length > 0 ? mergedModels[0] : (overview.recentModel ? { model: overview.recentModel.model, provider: (overview.recentModel.providers && overview.recentModel.providers[0]) || '', calls: overview.recentModel.calls || 0 } : null)
      var activeSessionsCount = data && Number.isFinite(data.sessions) ? data.sessions : 0
      var usedSessionsCount = data && Number.isFinite(data.sessionsWithUsage) ? data.sessionsWithUsage : 0
      var totalSessionsCount = days === 0 ? Math.max(activeSessionsCount, usedSessionsCount) : usedSessionsCount
      var archivedSessionsCount = days === 0 && activeSessionsCount > 0 && totalSessionsCount > activeSessionsCount ? (totalSessionsCount - activeSessionsCount) : 0
      var sessionsVal = data ? totalSessionsCount : null
      var sessionsSub = days > 0
        ? t('近 {days} 天', { days: days })
        : (archivedSessionsCount > 0
          ? t('当前 {active} · 归档 {archived}', { active: fmtExact(activeSessionsCount), archived: fmtExact(archivedSessionsCount) })
          : (activeSessionsCount > usedSessionsCount && usedSessionsCount > 0
            ? t('含用量 {count}', { count: fmtExact(usedSessionsCount) })
            : t('仅本地')))

      var kpiCards = [
        {
          key: 'sessions',
          label: t('会话数'),
          value: sessionsVal != null ? fmtExact(sessionsVal) : (loading ? '…' : '0'),
          sub: sessionsSub,
        },
        {
          key: 'calls',
          label: t('调用数'),
          value: totals ? fmtExact(totals.calls || 0) : (loading ? '…' : '0'),
          sub: days > 0 ? t('近 {days} 天', { days: days }) : t('全部历史'),
        },
        {
          key: 'tokens',
          label: t('Token 总量'),
          value: totals ? fmt(totals.billed || 0) : (loading ? '…' : '0'),
          sub: t('仅本地'),
          tip: totals ? fmtExact(totals.billed || 0) + ' Token' : undefined,
        },
        {
          key: 'days',
          label: t('活跃天数'),
          value: data ? fmtExact(activeDays) : (loading ? '…' : '0'),
          sub: days === 0 && overview.currentStreak > 0
            ? t('连续 {days} 天', { days: overview.currentStreak })
            : (days > 0 ? t('近 {days} 天', { days: days }) : t('仅本地')),
        },
        {
          key: 'cache',
          label: t('缓存命中率'),
          value: Number.isFinite(cacheHitRate) ? (cacheHitRate * 100).toFixed(1) + '%' : '—',
          sub: t('仅本地'),
          tip: t('缓存读取占全部输入的比例'),
        },
        {
          key: 'top-model',
          label: t('最常用模型'),
          value: topModel
            ? React.createElement(React.Fragment, null,
              React.createElement(ModelBrandIcon, { name: topModel.model, provider: topModel.provider, size: 15 }),
              React.createElement('span', { className: 'dshus-home-topmodel-name' }, topModel.model))
            : '—',
          sub: topModel && topModel.calls > 0 ? t('{count} 次调用', { count: fmtExact(topModel.calls) }) : t('暂无数据'),
          tip: topModel ? topModel.model : undefined,
          isModel: true,
        },
      ]

      // 24-week compact contribution heatmap (matches Image 5 density so full card fits with zero scrollbar)
      var dayMap = new Map()
      for (var di = 0; di < byDay.length; di++) dayMap.set(byDay[di].date, byDay[di])
      var heat = buildHeatmap(dayMap, days, LOCAL_TZ, 24)
      var heatWeeks = heat.weeks.slice(-24)

      var filterBar = React.createElement('div', { className: 'dshus-home-filters' },
        React.createElement('span', { className: 'dshus-home-scope' }, t('本机全部会话')),
        React.createElement('div', { className: 'dshus-home-ranges', role: 'group', 'aria-label': t('时间范围') },
          [[0, t('全部')], [30, t('30 天')], [7, t('7 天')]].map(function (opt) {
            var active = days === opt[0]
            return React.createElement('button', {
              key: opt[0],
              type: 'button',
              className: 'dshus-home-range-btn' + (active ? ' on' : ''),
              'aria-pressed': active,
              onClick: function () { setDays(opt[0]) },
            }, opt[1])
          })),
      )

      var quotaRows = []
      if (quotaInfo.providers && Array.isArray(quotaInfo.providers.quotas)) {
        quotaInfo.providers.quotas.forEach(function (q) {
          if (!q || !Array.isArray(q.metrics) || q.metrics.length === 0) return
          quotaRows.push({
            key: 'p:' + q.provider,
            id: q.provider,
            name: q.name || q.provider,
            metrics: q.metrics,
            custom: !!q.custom,
          })
        })
      }
      if (quotaInfo.accounts && Array.isArray(quotaInfo.accounts.quotas)) {
        var acctList = Array.isArray(quotaInfo.accounts.accounts) ? quotaInfo.accounts.accounts : []
        var chanList = Array.isArray(quotaInfo.accounts.channels) ? quotaInfo.accounts.channels : []
        quotaInfo.accounts.quotas.forEach(function (aq) {
          if (!aq || aq.error) return
          var acct = acctList.find(function (a) { return a.id === aq.accountId && a.channelId === aq.channelId })
          var chan = chanList.find(function (c) { return c.id === aq.channelId })
          var metrics = []
          if (Number.isFinite(aq.total)) {
            metrics.push({ kind: 'amount', label: t('剩余额度'), remaining: aq.total, currency: aq.currency || '' })
          }
          if (Array.isArray(aq.kinds)) {
            aq.kinds.slice(0, 2).forEach(function (k) {
              if (k && Number.isFinite(k.total) && k.total > 0 && Number.isFinite(k.balance)) {
                metrics.push({ kind: 'window', label: k.name || t('配额'), remainingPercent: (k.balance / k.total) * 100, remaining: k.balance, total: k.total })
              }
            })
          }
          if (metrics.length > 0) {
            quotaRows.push({
              key: 'a:' + aq.channelId + ':' + aq.accountId,
              id: aq.channelId,
              name: (chan && chan.name ? chan.name : aq.channelId) + (acct && acct.label ? ' · ' + acct.label : ''),
              metrics: metrics,
              custom: false,
            })
          }
        })
      }

      var cardStyle = props.maxHeight ? { maxHeight: props.maxHeight + 'px' } : undefined
      return React.createElement('section', {
        className: 'dshus-home-card',
        'data-dshus-theme': appearance.theme,
        'data-dshus-accent': appearance.accent,
        'aria-label': t('用量概览'),
        style: cardStyle,
      },
        React.createElement('div', { className: 'dshus-home-head' },
          React.createElement('div', { className: 'dshus-home-tabs', role: 'tablist', 'aria-label': t('用量概览') },
            [['overview', t('概览')], ['models', t('模型')], ['quotas', t('模型配额')]].map(function (entry) {
              var on = tab === entry[0]
              return React.createElement('button', {
                key: entry[0],
                type: 'button',
                role: 'tab',
                className: 'dshus-home-tab' + (on ? ' on' : ''),
                'aria-selected': on,
                onClick: function () { setTab(entry[0]) },
              }, entry[1])
            })),
          React.createElement('div', { className: 'dshus-home-actions' },
            React.createElement('button', {
              type: 'button',
              className: 'dshus-home-iconbtn',
              'aria-label': t('打开完整仪表盘'),
              'data-dshus-tip': t('打开完整仪表盘'),
              onClick: function () { setDashboardOpen(true) },
            }, usageChartIcon(14)),
            React.createElement('button', {
              type: 'button',
              className: 'dshus-home-iconbtn',
              'aria-label': t('收起概览'),
              'data-dshus-tip': t('收起概览'),
              onClick: function () { homeHeroSetCollapsed(true) },
            }, React.createElement('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
              React.createElement('path', { d: 'M4 10l4-4 4 4' }))))),

        tab === 'overview' && React.createElement('div', { className: 'dshus-home-body', role: 'tabpanel' },
          filterBar,
          React.createElement('div', { className: 'dshus-home-grid' },
            kpiCards.map(function (card) {
              return React.createElement('div', { key: card.key, className: 'dshus-home-kpi', 'data-dshus-tip': card.tip },
                React.createElement('div', { className: 'dshus-home-kpi-k' }, card.label),
                React.createElement('div', { className: 'dshus-home-kpi-v' + (card.isModel ? ' dshus-home-kpi-model' : '') }, card.value),
                React.createElement('div', { className: 'dshus-home-kpi-sub' }, card.sub))
            })),
          React.createElement('div', { className: 'dshus-home-heat', role: 'grid', 'aria-label': t('使用量热力图') },
            heatWeeks.map(function (week, wIdx) {
              return React.createElement('div', { key: week.start || wIdx, className: 'dshus-home-heat-col' },
                week.cells.map(function (cell, cIdx) {
                  var lv = cell.inWindow ? heatLevel(cell.value, heat.max) : 0
                  var calls = cell.bucket ? cell.bucket.calls || 0 : 0
                  var tip = cell.inWindow
                    ? cell.date + ' · ' + fmt(cell.value || 0) + ' Token · ' + t('{count} 次调用', { count: fmtExact(calls) })
                    : cell.date
                  return React.createElement('span', {
                    key: cIdx,
                    className: 'dshus-home-heat-cell',
                    'data-level': lv > 0 ? String(lv) : '0',
                    'data-out': cell.inWindow ? undefined : '1',
                    'data-dshus-tip': tip,
                  })
                }))
            })),
          React.createElement(TokenMetaphorLine, { totalTokens: totals ? totals.billed : 0 }),
          React.createElement('div', { className: 'dshus-home-foot' }, t('仅统计本机已保存会话（不含云端）'))),

        tab === 'models' && React.createElement('div', { className: 'dshus-home-body', role: 'tabpanel' },
          filterBar,
          mergedModels.length > 0
            ? React.createElement('div', { className: 'dshus-home-models' },
              mergedModels.slice(0, 8).map(function (item) {
                var pct = totalModelBilled > 0 ? (item.billed / totalModelBilled) * 100 : 0
                var barColor = sharedModelColor(item.model)
                return React.createElement('div', { key: item.key, className: 'dshus-home-model-row' },
                  React.createElement('div', { className: 'dshus-home-model-head' },
                    React.createElement(ModelBrandIcon, { name: item.model, provider: item.provider, size: 15 }),
                    React.createElement('span', { className: 'dshus-home-model-name', 'data-dshus-tip': item.providers.join(' · ') || item.model }, item.model),
                    React.createElement('span', { className: 'dshus-home-model-stat' }, fmt(item.billed) + ' · ' + formatPct(pct))),
                  React.createElement('div', { className: 'dshus-home-model-track' },
                    React.createElement('span', { style: { width: Math.max(2, Math.min(100, pct)) + '%', background: barColor } })))
              }))
            : React.createElement('div', { className: 'dshus-home-empty' }, loading ? t('加载中…') : t('暂无数据')),
          React.createElement('div', { className: 'dshus-home-foot-row' },
            React.createElement('span', { className: 'dshus-home-foot' }, t('仅统计本机已保存会话（不含云端）')),
            React.createElement('button', {
              type: 'button',
              className: 'dshus-home-link-btn',
              onClick: function () { setDashboardOpen(true) },
            }, t('完整仪表盘') + ' ›'))),

        tab === 'quotas' && React.createElement('div', { className: 'dshus-home-body', role: 'tabpanel' },
          React.createElement('div', { className: 'dshus-home-quota-bar' },
            React.createElement('span', { className: 'dshus-home-scope' }, t('模型配额')),
            React.createElement('div', { className: 'dshus-home-actions' },
              React.createElement('button', {
                type: 'button',
                className: 'dshus-home-link-btn',
                disabled: quotaInfo.loading,
                onClick: function () { loadQuotas(true) },
              }, quotaInfo.loading ? t('加载中…') : t('刷新配额')),
              React.createElement('button', {
                type: 'button',
                className: 'dshus-home-link-btn',
                onClick: function () { openUsageSettings('quota') },
              }, t('配额与设置') + ' ›'))),
          quotaInfo.error && React.createElement('div', { className: 'dshus-error', role: 'alert' }, quotaInfo.error),
          quotaRows.length > 0
            ? React.createElement('div', { className: 'dshus-home-quotas' },
              quotaRows.slice(0, 6).map(function (row) {
                return React.createElement('div', { key: row.key, className: 'dshus-home-quota-card' },
                  React.createElement('div', { className: 'dshus-home-quota-head' },
                    React.createElement(ProviderBrandIcon, { id: row.id, name: row.name, size: 15 }),
                    React.createElement('span', { className: 'dshus-home-quota-name' }, row.name)),
                  React.createElement('div', { className: 'dshus-home-quota-metrics' },
                    row.metrics.slice(0, 2).map(function (metric, idx) {
                      var isWin = metric.kind === 'window' && Number.isFinite(metric.remainingPercent)
                      var pct = isWin ? Math.max(0, Math.min(100, metric.remainingPercent)) : null
                      var sym = metric.currency === 'CNY' ? '¥' : metric.currency === 'USD' ? '$' : ''
                      var valText = isWin
                        ? Math.round(pct) + '%'
                        : (Number.isFinite(metric.remaining) ? sym + (metric.currency ? metric.remaining.toFixed(2) : fmtExact(metric.remaining)) : '—')
                      var tone = isWin ? (pct >= 50 ? 'healthy' : pct >= 20 ? 'warn' : 'low') : 'healthy'
                      return React.createElement('div', { key: idx, className: 'dshus-home-quota-metric' },
                        React.createElement('div', { className: 'dshus-home-quota-mline' },
                          React.createElement('span', { className: 'dshus-home-quota-mlabel' }, quotaLabel(metric.label || t('配额'), row.custom)),
                          React.createElement('strong', { className: 'dshus-home-quota-mval' }, valText)),
                        isWin && React.createElement('div', { className: 'dshus-home-quota-track' },
                          React.createElement('span', { 'data-tone': tone, style: { width: pct + '%' } })))
                    })))
              }))
            : React.createElement('div', { className: 'dshus-home-empty' },
              React.createElement('span', null, quotaInfo.loading ? t('加载中…') : t('暂无已查询配额')),
              !quotaInfo.loading && React.createElement('button', {
                type: 'button',
                className: 'dshus-home-link-btn',
                onClick: function () { loadQuotas(true) },
              }, t('刷新配额')))))
    }

function NewSessionHomeOverlay(props) {
      useLocaleRevision()
      var appearance = useUiAppearance()
      var hero = useHomeHeroState()
      var hasLocalBox = !!(props && Object.prototype.hasOwnProperty.call(props, 'box'))
      var box = hasLocalBox ? props.box : (hero.mounted ? hero.box : null)
      if (!hero.enabled || !box) return null
      if (hero.collapsed) {
        var pillStyle = {
          left: box.left + 'px',
          width: box.width + 'px',
          top: Math.max(12, box.stageTop + 14) + 'px',
        }
        return React.createElement('div', {
          className: 'dshus-home-overlay dshus-home-overlay-collapsed',
          'data-dshus-theme': appearance.theme,
          'data-dshus-accent': appearance.accent,
          style: pillStyle,
        },
          React.createElement('button', {
            type: 'button',
            className: 'dshus-home-pill',
            onClick: function () { homeHeroSetCollapsed(false) },
          }, usageChartIcon(13), React.createElement('span', null, t('展开用量概览'))))
      }
      var availH = Math.max(120, box.bottom - box.top)
      var overlayStyle = {
        left: box.left + 'px',
        width: box.width + 'px',
        top: box.top + 'px',
        height: availH + 'px',
      }
      return React.createElement('div', {
        className: 'dshus-home-overlay' + (box.align === 'bottom' ? ' dshus-home-overlay-bottom' : ''),
        style: overlayStyle,
      },
        React.createElement(NewSessionHomeCard, { api: props.api, appearance: appearance, maxHeight: availH }))
    }

function syncModelFeaturesFromControls(control) {
      if (control && control.settings) {
        if (uiAppearanceWrites === 0) {
          uiApplyAppearance(control.settings.uiTheme, control.settings.uiAccent)
        }
        homeHeroSyncEnabled(control.settings.showHomeCard !== false)
        heroWhaleSyncEnabled(control.settings.showHeroWhale !== false)
      }
      return syncModelSeatFromControls(control)
    }

function bootModelSeat(ctx, api) {
      var disposed = false
      var stopRetry = null
      var retries = 0
      function retry() {
        if (disposed || retries >= 10 || typeof ctx.timeout !== 'function') return
        var delay = Math.min(400 * Math.pow(2, retries++), 4000)
        stopRetry = ctx.timeout(load, delay)
      }
      function load() {
        stopRetry = null
        var revision = modelSeatSyncRevision
        var request
        try { request = api.controls() } catch (error) { retry(); return }
        request.then(function (body) {
          // A settings-page read/save made after this request takes precedence.
          if (disposed || revision !== modelSeatSyncRevision) return
          var enabled = !!(body && body.settings && body.settings.advancedModelSelect)
          if (!syncModelFeaturesFromControls(body) && enabled) retry()
        }).catch(function () {
          if (!disposed && revision === modelSeatSyncRevision) retry()
        })
      }
      load()
      return function () {
        disposed = true
        if (typeof stopRetry === 'function') stopRetry()
      }
    }

function syncModelSeat(ctx, enabled) {
      if (enabled !== true) {
        if (seatRegistration) {
          var stale = seatRegistration
          seatRegistration = null
          try { stale.dispose() } catch (error) {
            console.warn('[dsh-usage-stats] 高级模型选择器 unmount failed:', error)
          }
          var seatStyle = document.getElementById(SEAT_STYLE_ID)
          if (seatStyle && typeof seatStyle.remove === 'function') seatStyle.remove()
          seatClearColor()
        }
        return false
      }
      if (seatRegistration) return true
      var handle
      try {
        handle = registerModelSeat(ctx)
      } catch (error) {
        console.warn('[dsh-usage-stats] 高级模型选择器 mount failed:', error)
        return false
      }
      if (handle === null) return false
      seatRegistration = handle
      try {
        injectSeatStyles(ctx)
      } catch (error) {
        console.warn('[dsh-usage-stats] 高级模型选择器 styles failed:', error)
      }
      return true
    }

function injectSeatStyles(ctx) {
      var dispose = function () {
        var style = document.getElementById(SEAT_STYLE_ID)
        if (style && typeof style.remove === 'function') style.remove()
      }
      return ctx.effect(function () {
        // Always refresh the content, mirroring injectStyles(): an older
        // in-page load may have injected a stale revision of these rules.
        var style = document.getElementById(SEAT_STYLE_ID)
        if (!style) {
          style = document.createElement('style')
          style.id = SEAT_STYLE_ID
          style.dataset.plugin = 'dsh-model-selection-seat'
          style.dataset.pluginCss = 'dsh-model-selection-seat/seat'
          document.head.appendChild(style)
        }
        style.textContent = SEAT_CSS
        return dispose
      }, 'dsh-usage-stats: model seat stylesheet')
    }

function registerLocale(ctx) {
  var locale = ctx.get('locale')
  if (!locale || typeof locale.register !== 'function' || typeof locale.bind !== 'function') return
  var dictionaries = { zh: {}, en: {}, ja: {} }
  Object.keys(messages).forEach(function (key) { dictionaries.zh[key] = key; dictionaries.en[key] = messages[key][0]; dictionaries.ja[key] = messages[key][1] })
  ctx.effect(function () { return locale.register(SECTION_ID, dictionaries) }, SECTION_ID + ': translations')
  localeService = locale; translate = locale.bind(SECTION_ID)
}

function desktopBridgeReady() {
  if (typeof window === 'undefined' || !window.dshDesktop) return false
  return typeof window.dshDesktop.deviceInfo === 'function' || typeof window.dshDesktop.protocolVersion === 'number'
}

function apply(ctx) {
  if (typeof window === 'undefined' || applyStarted) return
  var start = function () {
    if (applyStarted) return
    applyStarted = true
    mountClient(ctx, 0)
  }
  // The web half mounts under the Desktop preload; a plain browser tab (no
  // bridge) stays unmounted.
  if (desktopBridgeReady()) { start(); return }
  var attempt = 0
  var again = function () {
    if (desktopBridgeReady()) { start(); return }
    attempt += 1
    if (attempt >= APPLY_RETRY_LIMIT) return
    var delay = Math.min(50 + attempt * 50, 1000)
    if (typeof ctx.timeout === 'function') {
      try { ctx.timeout(again, delay); return } catch (error) { /* fall through to window timer */ }
    }
    if (typeof window.setTimeout === 'function') window.setTimeout(again, delay)
  }
  again()
}

// The client half must never lose the race against the services it renders
// into. `dsh.client.inject` in package.json is what normally makes the host wait
// for them, but a host that activates this plugin without that gate (or a slot
// service that appears a frame later) would otherwise leave the caller with no
// seat and no settings section at all, silently and permanently.
var applyStarted = false
var APPLY_RETRY_LIMIT = 40

function mountClient(ctx, attempt) {
  var slots = ctx.get('slots')
  if (slots) {
    if (attempt > 0) seatDiag('apply/delayed', { attempts: attempt })
    mountClientOnce(ctx, slots)
    return
  }
  if (attempt >= APPLY_RETRY_LIMIT) {
    seatDiag('apply/no-slots', { attempts: attempt })
    console.warn('[dsh-usage-stats] 用量统计: slots service never appeared; client UI not mounted')
    return
  }
  var delay = Math.min(50 + attempt * 50, 1000)
  var again = function () { mountClient(ctx, attempt + 1) }
  if (typeof ctx.timeout === 'function') {
    try { ctx.timeout(again, delay); return } catch (error) { /* fall through to window timer */ }
  }
  if (typeof window.setTimeout === 'function') window.setTimeout(again, delay)
}

function mountClientOnce(ctx, slots) {
  seatDiag('apply/mounted', {
    slots: slots !== undefined,
    locale: ctx.get('locale') !== undefined,
    timer: typeof ctx.timeout === 'function',
    remote: ctx.remote !== undefined || ctx.get('remote') !== undefined,
    modelDirectories: ctx.get('modelDirectories') !== undefined,
    sessions: ctx.get('sessions') !== undefined,
    seatPref: seatReadEnabledPref(),
  })
  registerLocale(ctx)
  // An abdicated entry is silently dropped from its cell for the rest of the
  // page life, and that is the difference between "our seat is hidden" and "the
  // seat never registered" — so record every abdication the host reports.
  if (typeof slots.onEntryError === 'function') {
    try {
      ctx.effect(function () {
        return slots.onEntryError(function (slotKey, entry, error) {
          seatDiag('slot/entry-error', {
            slot: slotKey === undefined ? null : String(slotKey),
            message: (error && error.message) || String(error),
          })
        })
      }, 'dsh-usage-stats: slot diagnostics')
    } catch (error) {
      /* diagnostics only */
    }
  }
  var api = new UsageApi()
  // Final evidence for the composer seat: does our trigger actually exist in the
  // DOM, does it have a box, is the host showing a dead cell instead, and — once
  // the menu is opened — what does the card actually measure? The renderer is
  // not inspectable from here, so these numbers are the only ground truth for
  // the card width and the slider geometry.
  ctx.effect(function () {
    if (!seatDiagEnabled) return undefined
    if (typeof ctx.timeout !== 'function') return undefined
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return undefined
    var schedule = ctx.timeout
    var stops = []
    var disposed = false
    var pollTimer = null
    var pollCount = 0
    function box(scope, selector) {
      try {
        var el = scope.querySelector(selector)
        if (!el || typeof el.getBoundingClientRect !== 'function') return null
        var rect = el.getBoundingClientRect()
        return [Math.round(rect.width), Math.round(rect.height)]
      } catch (error) {
        return null
      }
    }
    function reportMenu(menu) {
      var computed = null
      var ownRect = null
      try { computed = window.getComputedStyle(menu) } catch (error) { computed = null }
      try { ownRect = menu.getBoundingClientRect() } catch (error) { ownRect = null }
      function styleValue(name) { return computed ? String(computed.getPropertyValue(name) || '') : null }
      seatDiag('seat/menu', {
        rev: SEAT_REV,
        menu: ownRect ? [Math.round(ownRect.width), Math.round(ownRect.height)] : null,
        advhead: box(menu, '.rs2-advhead'),
        jump: box(menu, '.rs2-modeljump'),
        level: box(menu, '.rs2-curlevel'),
        sliderbox: box(menu, '.rs2-sliderbox'),
        track: box(menu, '.rs2-track'),
        rail: box(menu, '.rs2-rail'),
        knob: box(menu, '.rs2-knob'),
        cssWidth: styleValue('width'),
        cssMinWidth: styleValue('min-width'),
        cssMaxWidth: styleValue('max-width'),
        cssPadding: styleValue('padding'),
        dpr: typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : null,
        zoom: styleValue('zoom'),
      })
    }
    function pollMenu() {
      if (disposed) return
      pollCount++
      var menu = null
      try { menu = document.querySelector('.rs2-menu') } catch (error) { menu = null }
      if (menu) { reportMenu(menu); return }
      if (pollCount < 200) pollTimer = schedule(pollMenu, 700)
    }
    function probe(delay, label) {
      stops.push(schedule(function () {
        var trigger = null
        try { trigger = typeof document.querySelector === 'function' ? document.querySelector('.rs2-trigger') : null } catch (error) { trigger = null }
        var rect = null
        try { rect = trigger && typeof trigger.getBoundingClientRect === 'function' ? trigger.getBoundingClientRect() : null } catch (error) { rect = null }
        var dead = 0
        try { dead = typeof document.querySelectorAll === 'function' ? document.querySelectorAll('[data-slot-error]').length : 0 } catch (error) { dead = 0 }
        seatDiag('seat/dom', {
          at: label,
          rev: SEAT_REV,
          trigger: trigger !== null,
          width: rect ? Math.round(rect.width) : null,
          height: rect ? Math.round(rect.height) : null,
          deadCells: dead,
        })
      }, delay))
    }
    probe(1500, '1.5s')
    probe(5000, '5s')
    pollTimer = schedule(pollMenu, 700)
    return function () {
      disposed = true
      stops.forEach(function (stop) { try { stop() } catch (error) { /* already fired */ } })
      if (pollTimer) { try { pollTimer() } catch (error) { /* already fired */ } }
    }
  }, 'dsh-usage-stats: seat dom probe')
  injectStyles()
  ctx.effect(bindHoverTips, 'dsh-usage-stats: hover tips')
  if (typeof window.dispatchEvent === 'function' && typeof window.Event === 'function') window.dispatchEvent(new window.Event('dsh-usage-stats/features-owner'))
  setModelSeatSync(function (enabled) { return syncModelSeat(ctx, enabled) })
  if (seatReadEnabledPref()) syncModelSeat(ctx, true)
  ctx.effect(function () { return bootModelSeat(ctx, api) }, 'dsh-usage-stats: model seat')
  ctx.effect(function () { return function () { syncModelSeat(ctx, false); setModelSeatSync(null) } }, 'dsh-usage-stats: model seat cleanup')
  var common = { api: api, uiWorkspace: ctx.get('uiWorkspace'), uiSession: ctx.get('uiSession'), modelDirectories: ctx.get('modelDirectories') }
  ctx.effect(watchUsageNavIcon, 'dsh-usage-stats: sidebar icon')
  ctx.effect(function () { return slots.inject('settings.section', function () {
    return slots.register({ name: 'settings.section', id: SECTION_ID, order: 32, locale: SECTION_ID, label: function () { return t('用量统计') } }, function (props) {
      return React.createElement(UsageStatsSection, Object.assign({}, common, { intl: !props || props.intl !== false }))
    })
  }) }, 'dsh-usage-stats: settings section')
  ctx.effect(function () { return slots.inject('sidebar.footer.action', function () {
    return slots.register({ name: 'sidebar.footer.action', id: SECTION_ID + '-dashboard', locale: SECTION_ID }, UsageDashboardTrigger)
  }) }, 'dsh-usage-stats: dashboard shortcut')
  ctx.effect(function () { return slots.inject('shell.overlay', function () {
    return slots.register({ name: 'shell.overlay', id: SECTION_ID + '-dashboard', locale: SECTION_ID }, function () {
      return React.createElement(UsageDashboard, { api: api })
    })
  }) }, 'dsh-usage-stats: dashboard overlay')
  ctx.effect(function () { return slots.inject('conversation.hero.brand.mark', function () {
    return slots.register({ name: 'conversation.hero.brand.mark', id: SECTION_ID + '-hero-mark', locale: SECTION_ID }, function (slotProps) {
      return React.createElement(HeroBrandAnchor, Object.assign({}, slotProps, { api: api }))
    })
  }) }, 'dsh-usage-stats: new session hero overview')
}

// `modelDirectories` stays out of this list so a host without the official
// model selector still mounts the settings section; the composer seat takes it
// through a scoped `ctx.inject` (see registerModelSeat). The services that
// `ModelDirectoryResolver.directoryFor` reads on its caller's context —
// `sessions`, `remote` and `remote.session` — are declared here because the
// settings section's model detection also calls `directoryFor` on this fiber,
// where the cordis guard turns an undeclared access into a throw.
// `remote.session` is a separate service from `remote`, so both are required.
exports.inject = ['slots', 'sessions', 'remote', 'remote.session', 'locale', 'timer']; exports.apply = apply; exports.__components = { Heatmap, HeatPager, buildHeatmap, OverviewDetails, TokenSpeedRanking, UsageDisplayControls, ControlsPanel, DetectionPanel, ProviderPicker, LogsPanel, TeamsPanel, DashboardTeamsSection, AgentTeamsPanel, DashboardAgentTeamsSection, HeroBrandAnchor, HeroWhaleCanvas, NewSessionHomeCard, NewSessionHomeOverlay };
return module.exports
} })
