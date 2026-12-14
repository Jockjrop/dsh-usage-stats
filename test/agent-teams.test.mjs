import test from 'node:test'
import assert from 'node:assert/strict'
import { zstdCompressSync } from 'node:zlib'
import { sessionCore, readJournalText, parseJournal, buildAgentTeams } from '../src/agent-teams.js'
import { foldAgentTeams } from '../src/index.js'

const NOW = Date.now()
const event = (time, input, output) => [time, 'p1', 'm1', input, output, 0, 0, 0, 1000]
const line = (record) => JSON.stringify(record) + '\n'

test('sessionCore strips the session- prefix so journal and sqlite ids join', () => {
  assert.equal(sessionCore('session-8a19816e-0000-0000-0000-000000000000'), '8a19816e-0000-0000-0000-000000000000')
  assert.equal(sessionCore('8a19816e-0000-0000-0000-000000000000'), '8a19816e-0000-0000-0000-000000000000')
  assert.equal(sessionCore(''), '')
})

test('readJournalText decodes every appended zstd frame, not just the first', () => {
  const buf = Buffer.concat([
    zstdCompressSync(Buffer.from(line({ type: 'session', id: 'session-a' }))),
    zstdCompressSync(Buffer.from(line({ type: 'team/mode', time: NOW, data: { enabled: true } }))),
  ])
  const text = readJournalText(buf)
  assert.ok(text.includes('session-a'))
  assert.ok(text.includes('team/mode'))
})

test('parseJournal keeps the latest title, mode and task revision', () => {
  const summary = parseJournal(
    line({ type: 'session', id: 'session-a', cwd: 'D:/proj', createdAt: NOW - 1000, parentSession: '', delegationDepth: 0 }) +
    line({ type: 'session/title', time: NOW - 500, data: { title: '旧标题' } }) +
    line({ type: 'session/title', time: NOW, data: { title: '新标题' } }) +
    line({ type: 'team/mode', time: NOW, data: { enabled: true } }) +
    line({ type: 'team/task', time: NOW, data: { task: { id: 'task-1', revision: 1, subject: '初版', status: 'pending', blockedBy: [] } } }) +
    line({ type: 'team/task', time: NOW + 1, data: { task: { id: 'task-1', revision: 2, subject: '认领', status: 'in-progress', ownerId: 'session-b', ownerName: 'reviewer', blockedBy: ['task-0'] } } }) +
    line({ type: 'subagent/catalog', time: NOW, data: { childId: 'b-uuid', name: 'reviewer', label: '审查' } }),
  )
  assert.equal(summary.id, 'session-a')
  assert.equal(summary.title, '新标题')
  assert.equal(summary.teamMode, true)
  assert.equal(summary.tasks.size, 1)
  const task = summary.tasks.get('task-1')
  assert.equal(task.revision, 2)
  assert.equal(task.status, 'in-progress')
  assert.equal(task.ownerName, 'reviewer')
  assert.deepEqual(task.blockedBy, ['task-0'])
  assert.equal(summary.catalog.get('b-uuid').name, 'reviewer')
})

test('buildAgentTeams groups a root and its subagent tree, ignoring plain roots', () => {
  const root = parseJournal(
    line({ type: 'session', id: 'session-root', cwd: 'D:/proj', createdAt: NOW - 1000 }) +
    line({ type: 'team/mode', time: NOW, data: { enabled: true } }) +
    line({ type: 'team/task', time: NOW, data: { task: { id: 'task-1', revision: 1, subject: '分工', status: 'pending' } } }) +
    line({ type: 'subagent/catalog', time: NOW, data: { childId: 'child-uuid', name: 'reviewer', label: '审查差异' } }),
  )
  const child = parseJournal(line({ type: 'session', id: 'child-uuid', cwd: 'D:/proj', createdAt: NOW, parentSession: 'session-root', origin: 'subagent', delegationDepth: 1 }))
  const plain = parseJournal(line({ type: 'session', id: 'session-plain', cwd: 'D:/other', createdAt: NOW }))
  const rows = buildAgentTeams([root, child, plain])
  assert.equal(rows.length, 1)
  const team = rows[0]
  assert.equal(team.key, 'session-root')
  assert.equal(team.mode, 'on')
  assert.equal(team.memberCount, 2)
  assert.equal(team.members[0].role, 'lead')
  const teammate = team.members.find((m) => m.role === 'teammate')
  assert.equal(teammate.name, 'reviewer')
  assert.equal(team.tasks.length, 1)
  assert.equal(team.taskCounts.pending, 1)
})

test('buildAgentTeams prefers the live sqlite projection and keeps orphan trees', () => {
  const root = parseJournal(
    line({ type: 'session', id: 'session-root', cwd: 'D:/proj' }) +
    line({ type: 'team/task', time: NOW, data: { task: { id: 'task-1', revision: 1, subject: '旧任务', status: 'pending' } } }),
  )
  const orphan = parseJournal(line({ type: 'session', id: 'session-orphan', cwd: 'D:/proj', parentSession: 'session-gone', origin: 'subagent', delegationDepth: 1 }))
  const graph = {
    sessions: [{ id: 'session-root', parent: '', cwd: 'D:/proj', title: '直播标题', createdAt: 0, lastTime: NOW + 5 }],
    projections: new Map([['root', { enabled: true, tasks: [{ id: 'task-9', revision: 3, subject: '投影任务', status: 'completed' }] }]]),
  }
  const rows = buildAgentTeams([root, orphan], graph)
  const live = rows.find((r) => r.key === 'session-root')
  assert.equal(live.title, '直播标题')
  assert.equal(live.mode, 'on')
  assert.deepEqual(live.tasks.map((t) => t.id), ['task-9'])
  assert.equal(live.taskCounts.completed, 1)
  const alone = rows.find((r) => r.key === 'session-orphan')
  assert.ok(alone, 'a subagent whose parent log is gone forms its own team')
  assert.equal(alone.mode, 'none')
})

test('foldAgentTeams joins usage across id forms and keeps idle teammates', () => {
  const teamRows = [{
    key: 'session-root', core: 'root', title: 'Root', cwd: 'D:/proj', createdAt: NOW - 1000, lastTime: NOW,
    mode: 'on', tasks: [], taskCounts: { pending: 0, inProgress: 0, completed: 0, deleted: 0 },
    members: [
      { id: 'session-root', core: 'root', title: 'Root', name: '', role: 'lead', depth: 0, lastTime: NOW },
      { id: 'child-uuid', core: 'child-uuid', title: '', name: 'reviewer', role: 'teammate', depth: 1, lastTime: NOW },
      { id: 'idle-uuid', core: 'idle-uuid', title: '', name: 'idle', role: 'teammate', depth: 1, lastTime: 0 },
    ],
  }]
  const state = {
    tz: -480,
    sessions: {
      'session-root': { usageEvents: [event(NOW, 10, 20)] },
      'child-uuid': { usageEvents: [event(NOW, 5, 7), event(NOW - 30 * 86400000, 100, 100)] },
    },
  }
  const result = foldAgentTeams(state, teamRows, { days: 7 })
  assert.equal(result.total, 1)
  const team = result.rows[0]
  assert.equal(team.calls, 2)
  assert.equal(team.billed, 42)
  assert.equal(team.memberCount, 3, 'idle teammates stay on the roster')
  assert.equal(team.members[0].role, 'lead')
  const reviewer = team.members.find((m) => m.name === 'reviewer')
  assert.equal(reviewer.calls, 1, 'out-of-window events are excluded')
  assert.equal(reviewer.billed, 12)
  const idle = team.members.find((m) => m.name === 'idle')
  assert.equal(idle.calls, 0)
  assert.equal(result.totals.modeOnCount, 1)
})

test('buildAgentTeams and foldAgentTeams preserve multi-level DFS tree order, models, cache hit rate and filters', () => {
  const root = parseJournal(
    line({ type: 'session', id: 'session-root', cwd: 'D:/alpha', createdAt: NOW - 3000 }) +
    line({ type: 'session/title', time: NOW, data: { title: '架构重构' } }) +
    line({ type: 'team/mode', time: NOW, data: { enabled: true } }) +
    line({ type: 'team/task', time: NOW, data: { task: { id: 't1', revision: 1, subject: '修复路由', status: 'in-progress', ownerName: 'lead-dev' } } }) +
    line({ type: 'subagent/catalog', time: NOW, data: { childId: 'child-a', name: 'lead-dev', label: '主力开发' } }) +
    line({ type: 'subagent/catalog', time: NOW, data: { childId: 'child-b', name: 'qa-bot', label: '测试验证' } }),
  )
  const childA = parseJournal(
    line({ type: 'session', id: 'child-a', cwd: 'D:/alpha', createdAt: NOW - 2000, parentSession: 'session-root', origin: 'subagent', delegationDepth: 1 }) +
    line({ type: 'subagent/catalog', time: NOW, data: { childId: 'grand-a1', name: 'helper-a1', label: '子助手' } }),
  )
  const grandA1 = parseJournal(line({ type: 'session', id: 'grand-a1', cwd: 'D:/alpha', createdAt: NOW - 1500, parentSession: 'child-a', origin: 'subagent', delegationDepth: 2 }))
  const childB = parseJournal(line({ type: 'session', id: 'child-b', cwd: 'D:/alpha', createdAt: NOW - 1000, parentSession: 'session-root', origin: 'subagent', delegationDepth: 1 }))
  const stale = parseJournal(
    line({ type: 'session', id: 'session-stale', cwd: 'D:/beta', createdAt: NOW - 40 * 86400000 }) +
    line({ type: 'team/mode', time: NOW - 40 * 86400000, data: { enabled: false } }),
  )
  const built = buildAgentTeams([root, childA, grandA1, childB, stale])
  const state = {
    tz: -480,
    sessions: {
      'session-root': { usageEvents: [[NOW, 'deepseek', 'deepseek-v4.1-flash', 100, 50, 300, 0, 0, 1000]] },
      'child-a': { usageEvents: [[NOW, 'deepseek', 'deepseek-v4-pro', 200, 80, 600, 0, 0, 2000]] },
      'grand-a1': { usageEvents: [[NOW, 'anthropic', 'claude-sonnet-4', 50, 20, 50, 0, 0, 1000]] },
      'child-b': { usageEvents: [[NOW, 'openai', 'gpt-5', 20, 10, 0, 0, 0, 1000]] },
    },
  }
  const all = foldAgentTeams(state, built, { days: 7 })
  assert.equal(all.total, 2)
  const alpha = all.rows.find((r) => r.key === 'session-root')
  assert.deepEqual(alpha.members.map((m) => m.core), ['root', 'child-a', 'grand-a1', 'child-b'], 'DFS tree keeps grandchild right beneath its spawning parent')
  assert.equal(alpha.members[2].depth, 2)
  assert.equal(alpha.members[2].parentCore, 'child-a')
  assert.ok(alpha.models.includes('deepseek-v4-pro') && alpha.models.includes('claude-sonnet-4'))
  assert.ok(alpha.cacheHitRate > 0.7 && alpha.cacheHitRate < 0.75)

  // Search, status, cwd, and activeOnly filters
  assert.equal(foldAgentTeams(state, built, { days: 7, activeOnly: true }).total, 1, 'activeOnly drops stale 0-usage teams outside the window')
  assert.equal(foldAgentTeams(state, built, { days: 7, status: 'on' }).total, 1)
  assert.equal(foldAgentTeams(state, built, { days: 7, status: 'tasks' }).total, 1)
  assert.equal(foldAgentTeams(state, built, { days: 7, cwd: 'd:\\alpha\\' }).total, 1, 'cwd filter normalizes Windows path separators')
  assert.equal(foldAgentTeams(state, built, { days: 7, q: 'helper-a1' }).total, 1, 'query matches nested teammate names')
  assert.equal(foldAgentTeams(state, built, { days: 7, q: '修复路由' }).total, 1, 'query matches task subjects')
})