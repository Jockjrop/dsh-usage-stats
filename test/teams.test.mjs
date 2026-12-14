import test from 'node:test'
import assert from 'node:assert/strict'
import { foldTeams, foldLogs } from '../src/index.js'

const NOW = Date.now()

function event(time, provider, model, input, output, outputMs = 0) {
  return [time, provider, model, input, output, 0, 0, 0, outputMs]
}

function session(id, overrides = {}) {
  return {
    id,
    title: overrides.title ?? id,
    cwd: overrides.cwd ?? '',
    createdAt: overrides.createdAt ?? NOW,
    usageEvents: overrides.events ?? [],
    ttftEvents: overrides.ttfts ?? [],
    detection: overrides.detection ?? false,
  }
}

function state(sessions) {
  return { tz: -480, sessions }
}

test('foldTeams groups sessions of one workspace into a team with members', () => {
  const result = foldTeams(state({
    a: session('a', { title: 'Agent A', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 10, 20, 3000)] }),
    b: session('b', { title: 'Agent B', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 5, 7, 2000)] }),
    c: session('c', { title: 'Solo', cwd: 'D:/other', events: [event(NOW, 'p2', 'm2', 1, 1, 1000)] }),
  }), { days: 7 })
  assert.equal(result.totals.teamCount, 2)
  assert.equal(result.totals.calls, 3)
  assert.equal(result.totals.billed, 44)
  const team = result.rows.find((row) => row.key === 'D:/proj')
  assert.ok(team)
  assert.equal(team.memberCount, 2)
  assert.equal(team.billed, 42)
  assert.equal(team.title, 'Agent A')
  const names = team.members.map((member) => member.title).sort()
  assert.deepEqual(names, ['Agent A', 'Agent B'])
})

test('foldTeams respects the day range filter', () => {
  const old = NOW - 30 * 86400000
  const result = foldTeams(state({
    a: session('a', { cwd: 'D:/proj', events: [event(old, 'p1', 'm1', 10, 20), event(NOW, 'p1', 'm1', 1, 1)] }),
  }), { days: 7 })
  assert.equal(result.totals.calls, 1)
  assert.equal(result.totals.billed, 2)
})

test('foldTeams keeps members ordered by billed tokens', () => {
  const result = foldTeams(state({
    small: session('small', { title: 'Small', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 1, 1)] }),
    big: session('big', { title: 'Big', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 100, 100)] }),
  }), {})
  const team = result.rows[0]
  assert.equal(team.members[0].title, 'Big')
  assert.equal(team.members[1].title, 'Small')
})

test('foldTeams averages speed and ttft from plausible samples only', () => {
  const result = foldTeams(state({
    a: session('a', {
      cwd: 'D:/proj',
      events: [event(NOW, 'p1', 'm1', 0, 30, 3000), event(NOW, 'p1', 'm1', 0, 10, 0)],
      ttfts: [[NOW, 'p1', 'm1', 2000]],
    }),
  }), {})
  const member = result.rows[0].members[0]
  assert.equal(member.avgTps, 10)
  assert.equal(member.avgTtftMs, 2000)
})

test('foldTeams masks detection sessions and matches the query filter', () => {
  const result = foldTeams(state({
    a: session('a', { title: 'Visible', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 1, 1)] }),
    d: session('d', { title: 'Secret detection', cwd: 'D:/detect', detection: true, events: [event(NOW, 'p1', 'm1', 1, 1)] }),
  }), {})
  const detect = result.rows.find((row) => row.key === 'd')
  assert.ok(detect)
  assert.equal(detect.cwd, '')
  const filtered = foldTeams(state({
    a: session('a', { title: 'Alpha', cwd: 'D:/alpha', events: [event(NOW, 'p1', 'm1', 1, 1)] }),
    b: session('b', { title: 'Beta', cwd: 'D:/beta', events: [event(NOW, 'p1', 'm1', 1, 1)] }),
  }), { q: 'alpha' })
  assert.equal(filtered.total, 1)
  assert.equal(filtered.rows[0].key, 'D:/alpha')
})

test('foldTeams reports null cost when no price catalog matches', () => {
  const result = foldTeams(state({
    a: session('a', { cwd: 'D:/proj', events: [event(NOW, 'p1', 'unknown-model', 5, 5)] }),
  }), {})
  assert.equal(result.rows[0].cost, null)
  assert.equal(result.totals.cost, null)
})

test('foldTeams ignores sessions without usage events and invalid event times', () => {
  const result = foldTeams(state({
    empty: session('empty', { cwd: 'D:/proj' }),
    a: session('a', { cwd: 'D:/proj', events: [[0, 'p1', 'm1', 1, 1], event(NOW, 'p1', 'm1', 2, 2)] }),
  }), {})
  assert.equal(result.totals.teamCount, 1)
  assert.equal(result.totals.calls, 1)
  assert.equal(result.totals.billed, 4)
})

test('foldTeams identifies members by the session map key when contributions carry no id', () => {
  // Persisted snapshots (normalizeSession) store the id only as the map key.
  const strip = (s) => { const { id, ...rest } = s; return rest }
  const result = foldTeams(state({
    'session-a': strip(session('session-a', { title: 'Agent A', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 10, 20)] })),
    'session-b': strip(session('session-b', { title: 'Agent B', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 5, 7)] })),
  }), { days: 7 })
  assert.equal(result.totals.teamCount, 1)
  const team = result.rows[0]
  assert.equal(team.memberCount, 2)
  assert.deepEqual(team.members.map((member) => member.id).sort(), ['session-a', 'session-b'])
})

test('foldTeams drops teams whose events all fall outside the window', () => {
  const old = NOW - 30 * 86400000
  const result = foldTeams(state({
    a: session('a', { cwd: 'D:/stale', events: [event(old, 'p1', 'm1', 10, 20)] }),
    b: session('b', { cwd: 'D:/live', events: [event(NOW, 'p1', 'm1', 1, 1)] }),
  }), { days: 7 })
  assert.equal(result.totals.teamCount, 1)
  assert.equal(result.rows[0].key, 'D:/live')
})

test('foldTeams supports sort modes, cache hit rate, >20 members, and agentTeamCount badges', () => {
  const many = {}
  for (let i = 0; i < 25; i++) {
    many[`s-${i}`] = session(`s-${i}`, {
      title: `Session ${i}`, cwd: 'D:/big',
      events: [[NOW - i * 1000, 'p1', 'deepseek-chat', 100, 50, 300, 0, 0, 1000]],
    })
  }
  many.recent = session('recent', {
    title: 'Latest', cwd: 'D:/recent',
    events: [[NOW + 5000, 'p1', 'deepseek-chat', 10, 10, 0, 0, 0, 1000]],
  })
  const counts = new Map([['d:/big', 3]])
  const byBilled = foldTeams(state(many), { sort: 'billed', agentTeamCounts: counts })
  assert.equal(byBilled.rows[0].key, 'D:/big')
  assert.equal(byBilled.rows[0].memberCount, 25)
  assert.equal(byBilled.rows[0].members.length, 25, 'does not truncate workspaces at 20 sessions')
  assert.equal(byBilled.rows[0].agentTeamCount, 3)
  assert.equal(byBilled.rows[0].cacheHitRate, 0.75)

  const byRecent = foldTeams(state(many), { sort: 'recent' })
  assert.equal(byRecent.rows[0].key, 'D:/recent', 'sort=recent places most recently active workspace first')
})

test('foldLogs filters by session id across prefixed and bare forms', () => {
  const s = state({
    'session-1111': session('session-1111', { title: 'Root', cwd: 'D:/proj', events: [event(NOW, 'p1', 'm1', 10, 20)] }),
    '2222-uuid': session('2222-uuid', { title: 'Child', cwd: 'D:/proj', events: [event(NOW + 1, 'p1', 'm2', 5, 5)] }),
  })
  const hit1 = foldLogs(s, { session: '1111' })
  assert.equal(hit1.total, 1)
  assert.equal(hit1.rows[0].model, 'm1')
  assert.equal(hit1.rows[0].sessionId, 'session-1111')

  const hit2 = foldLogs(s, { session: 'session-2222-uuid' })
  assert.equal(hit2.total, 1)
  assert.equal(hit2.rows[0].model, 'm2')
})
