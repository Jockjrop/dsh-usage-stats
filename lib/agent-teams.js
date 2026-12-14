/**
 * Agent Teams reconstruction from host storage.
 *
 * A real Team is the root session plus its continuable subagent tree, with a
 * shared task board when Team mode is on. The host keeps live sessions in
 * `<DSH_HOME>/sessions/sessions.sqlite` (session graph + `agentTeam`
 * projection rows) and older sessions in per-session zstd JSONL journals
 * (`session.v4.jsonl.zstd`, appended as concatenated zstd frames). This module
 * reads both and derives structural team rows; usage is joined separately
 * from the usage corpus by session id (see foldAgentTeams in index.js).
 */
import { readdir, stat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import zlib from 'node:zlib'

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const SESSION_LOG_NAMES = ['session.v4.jsonl.zstd', 'session.jsonl.zstd']
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Strip the optional `session-` prefix so journal ids (bare UUIDs for
 * subagents) and sqlite ids (prefixed roots) join on the same key. */
export function sessionCore(id) {
  const s = String(id || '').trim()
  return s.startsWith('session-') ? s.slice(8) : s
}

/** Decompress every concatenated zstd frame; the journal is append-only and
 * each flush adds a frame, so a single-frame decode only sees the header. */
export function readJournalText(buf) {
  const starts = []
  let i = buf.indexOf(ZSTD_MAGIC)
  while (i !== -1) { starts.push(i); i = buf.indexOf(ZSTD_MAGIC, i + 4) }
  let out = ''
  for (let k = 0; k < starts.length; k++) {
    const chunk = buf.slice(starts[k], k + 1 < starts.length ? starts[k + 1] : buf.length)
    try { out += zlib.zstdDecompressSync(chunk).toString('utf8') } catch { /* torn tail frame */ }
  }
  return out
}

const text = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''

/** Reduce one journal to the facts the team view needs. */
export function parseJournal(raw) {
  const summary = {
    id: '', cwd: '', createdAt: 0, parent: '', origin: '', depth: 0,
    title: '', teamMode: null, tasks: new Map(), catalog: new Map(), lastTime: 0,
  }
  for (const line of String(raw || '').split('\n')) {
    if (!line) continue
    let record
    try { record = JSON.parse(line) } catch { continue }
    if (!record || typeof record !== 'object') continue
    const time = Number(record.time) || 0
    if (time > summary.lastTime) summary.lastTime = time
    const data = record.data && typeof record.data === 'object' ? record.data : {}
    if (record.type === 'session') {
      summary.id = text(record.id, 160)
      summary.cwd = text(record.cwd, 500)
      summary.createdAt = Number(record.createdAt) || 0
      summary.parent = text(record.parentSession, 160)
      summary.origin = text(record.origin, 40)
      summary.depth = Number(record.delegationDepth) || 0
    } else if (record.type === 'session/title') {
      const title = text(data.title, 200)
      if (title) summary.title = title
    } else if (record.type === 'team/mode') {
      summary.teamMode = data.enabled === true
    } else if (record.type === 'team/task') {
      const task = data.task && typeof data.task === 'object' ? data.task : null
      const id = task && text(task.id, 80)
      if (!id) continue
      const prev = summary.tasks.get(id)
      const revision = Number(task.revision) || 0
      if (!prev || revision >= (Number(prev.revision) || 0)) {
        summary.tasks.set(id, {
          id, revision,
          subject: text(task.subject, 200),
          status: text(task.status, 24) || 'pending',
          ownerId: text(task.ownerId, 160),
          ownerName: text(task.ownerName, 160),
          blockedBy: Array.isArray(task.blockedBy) ? task.blockedBy.map((d) => text(d, 80)).filter(Boolean).slice(0, 32) : [],
        })
      }
    } else if (record.type === 'subagent/catalog') {
      const childId = text(data.childId, 160)
      if (childId) summary.catalog.set(sessionCore(childId), { name: text(data.name, 80), label: text(data.label, 200) })
    }
  }
  return summary
}

/** Walk `<home>/sessions/<workspace>/<sessionId>/` journals. `cache` maps
 * path → {size, mtimeMs, summary} so unchanged logs are never re-decompressed. */
export async function scanJournals(sessionsDir, cache = new Map()) {
  const out = []
  if (typeof zlib.zstdDecompressSync !== 'function') return out
  let workspaces
  try { workspaces = await readdir(sessionsDir, { withFileTypes: true }) } catch { return out }
  for (const ws of workspaces) {
    if (!ws.isDirectory()) continue
    let entries
    try { entries = await readdir(join(sessionsDir, ws.name), { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      for (const name of SESSION_LOG_NAMES) {
        const path = join(sessionsDir, ws.name, entry.name, name)
        let st
        try { st = await stat(path) } catch { continue }
        if (!st.isFile()) continue
        const hit = cache.get(path)
        if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) { out.push(hit.summary); break }
        let summary
        try { summary = parseJournal(readJournalText(await readFile(path))) } catch { break }
        if (!summary.id) summary.id = entry.name
        cache.set(path, { size: st.size, mtimeMs: st.mtimeMs, summary })
        out.push(summary)
        break
      }
    }
  }
  return out
}

/** Live session graph + agentTeam projections from sessions.sqlite. Returns
 * empty shapes when the database or node:sqlite is unavailable. */
export async function readSqliteGraph(sessionsDir, loadSqlite) {
  const graph = { sessions: [], projections: new Map() }
  const sqlite = await loadSqlite()
  if (!sqlite || typeof sqlite.DatabaseSync !== 'function') return graph
  let db
  try { db = new sqlite.DatabaseSync(join(sessionsDir, 'sessions.sqlite'), { readOnly: true, timeout: 5000 }) } catch { return graph }
  try {
    for (const r of db.prepare('SELECT f_session_id AS id, f_parent_session AS parent, f_origin AS origin, f_delegation_depth AS depth, f_cwd AS cwd, f_title AS title, f_created_at AS createdAt, f_last_event_at AS lastTime FROM t_sessions').all()) {
      if (!r.id) continue
      graph.sessions.push({
        id: String(r.id), parent: r.parent ? String(r.parent) : '', origin: r.origin ? String(r.origin) : '',
        depth: Number(r.depth) || 0, cwd: r.cwd ? String(r.cwd) : '', title: r.title ? String(r.title) : '',
        createdAt: Number(r.createdAt) || 0, lastTime: Number(r.lastTime) || 0,
      })
    }
    for (const r of db.prepare("SELECT f_session_id AS id, CAST(f_val AS TEXT) AS v FROM t_session_projcache_row WHERE f_key = 'agentTeam'").all()) {
      if (!r.id || !r.v) continue
      try { graph.projections.set(sessionCore(String(r.id)), JSON.parse(String(r.v))) } catch { /* corrupt projection */ }
    }
  } catch { /* schema mismatch — journals still cover the history */ } finally {
    try { db.close() } catch { /* already closed */ }
  }
  return graph
}

const TASK_STATUSES = ['pending', 'in-progress', 'completed', 'deleted']

/** Merge journal + sqlite facts into team rows (no usage yet). A team is a
 * root session that either switched Team mode or spawned subagents; roots
 * whose parent log is missing become their own (orphan) team. */
export function buildAgentTeams(journals, graph = { sessions: [], projections: new Map() }) {
  const byCore = new Map()
  const put = (row) => {
    const core = sessionCore(row.id)
    if (!core) return
    const prev = byCore.get(core)
    // Journals carry team/task history; sqlite carries the live graph. Merge
    // field-by-field so neither source clobbers the other's strengths.
    byCore.set(core, {
      id: row.id || (prev && prev.id) || core,
      core,
      parent: row.parent || (prev && prev.parent) || '',
      cwd: row.cwd || (prev && prev.cwd) || '',
      title: row.title || (prev && prev.title) || '',
      origin: row.origin || (prev && prev.origin) || '',
      depth: row.depth || (prev && prev.depth) || 0,
      createdAt: row.createdAt || (prev && prev.createdAt) || 0,
      lastTime: Math.max(row.lastTime || 0, (prev && prev.lastTime) || 0),
      teamMode: row.teamMode !== null && row.teamMode !== undefined ? row.teamMode : (prev ? prev.teamMode : null),
      tasks: row.tasks && row.tasks.size ? row.tasks : (prev ? prev.tasks : new Map()),
      catalog: row.catalog && row.catalog.size ? row.catalog : (prev ? prev.catalog : new Map()),
    })
  }
  for (const j of journals) put(j)
  for (const s of graph.sessions) put(s)

  const children = new Map()
  for (const row of byCore.values()) {
    const parentCore = sessionCore(row.parent)
    if (!parentCore || parentCore === row.core || !byCore.has(parentCore)) continue
    if (!children.has(parentCore)) children.set(parentCore, [])
    children.get(parentCore).push(row.core)
  }
  const rootOf = (core) => {
    let cur = core
    const seen = new Set()
    while (cur && byCore.has(cur) && !seen.has(cur)) {
      seen.add(cur)
      const parentCore = sessionCore(byCore.get(cur).parent)
      if (!parentCore || parentCore === cur || !byCore.has(parentCore)) return cur
      cur = parentCore
    }
    return cur
  }

  const teams = new Map()
  for (const row of byCore.values()) {
    const rootCore = rootOf(row.core)
    const root = byCore.get(rootCore)
    if (!root) continue
    const projection = graph.projections.get(rootCore)
    const projectionTasks = projection && Array.isArray(projection.tasks) ? projection.tasks : null
    const modeOn = root.teamMode === true || (projection && projection.enabled === true)
    const hasChildren = (children.get(rootCore) || []).length > 0
    // A subagent whose parent log is gone is still evidence of a team tree;
    // keep it as an orphan team instead of dropping it like a plain root.
    const displaced = root.origin === 'subagent' || root.depth > 0
    if (root.teamMode === null && !projection && !hasChildren && !displaced) continue
    let team = teams.get(rootCore)
    if (!team) {
      const tasks = new Map()
      if (projectionTasks) {
        for (const t of projectionTasks) {
          const id = text(t && t.id, 80)
          if (!id) continue
          tasks.set(id, {
            id, revision: Number(t.revision) || 0,
            subject: text(t.subject, 200),
            status: TASK_STATUSES.includes(t.status) ? t.status : 'pending',
            ownerId: text(t.ownerId, 160), ownerName: text(t.ownerName, 160),
            blockedBy: Array.isArray(t.blockedBy) ? t.blockedBy.map((d) => text(d, 80)).filter(Boolean).slice(0, 32) : [],
          })
        }
      } else {
        for (const [id, task] of root.tasks) tasks.set(id, task)
      }
      const taskCounts = { pending: 0, inProgress: 0, completed: 0, deleted: 0 }
      for (const task of tasks.values()) {
        if (task.status === 'in-progress') taskCounts.inProgress++
        else if (task.status === 'completed') taskCounts.completed++
        else if (task.status === 'deleted') taskCounts.deleted++
        else taskCounts.pending++
      }
      team = {
        key: root.id || rootCore, core: rootCore, title: root.title, cwd: root.cwd,
        createdAt: root.createdAt, lastTime: root.lastTime,
        mode: modeOn ? 'on' : (root.teamMode === false ? 'off' : 'none'),
        members: [], tasks: [...tasks.values()].filter((t) => t.status !== 'deleted'), taskCounts,
      }
      teams.set(rootCore, team)
    }
    const parentCore = sessionCore(row.parent)
    const parentRow = parentCore && parentCore !== row.core ? byCore.get(parentCore) : null
    const catalogEntry = parentRow && parentRow.catalog.get(row.core)
    let depth = Number(row.depth) || 0
    if (row.core !== rootCore && depth <= 0) {
      let hops = 0
      let cur = row.core
      const seenDepth = new Set()
      while (cur && cur !== rootCore && !seenDepth.has(cur) && hops < 12) {
        seenDepth.add(cur)
        const p = sessionCore(byCore.get(cur) && byCore.get(cur).parent)
        if (!p || p === cur || !byCore.has(p)) break
        hops++
        cur = p
      }
      depth = hops || 1
    }
    team.members.push({
      id: row.id || row.core, core: row.core,
      parentCore: row.core === rootCore ? '' : (parentRow ? parentRow.core : rootCore),
      title: row.title, name: catalogEntry ? catalogEntry.name : '', label: catalogEntry ? catalogEntry.label : '',
      role: row.core === rootCore ? 'lead' : 'teammate', depth,
      origin: row.origin, lastTime: row.lastTime,
    })
    if (row.lastTime > team.lastTime) team.lastTime = row.lastTime
  }

  const rows = [...teams.values()]
  for (const team of rows) {
    // Order members as a depth-first delegation tree so subagents always appear
    // directly underneath the member that spawned them.
    const byParent = new Map()
    const known = new Set(team.members.map((m) => m.core))
    for (const m of team.members) {
      const p = m.role === 'lead' ? '' : (m.parentCore && known.has(m.parentCore) && m.parentCore !== m.core ? m.parentCore : team.core)
      if (!byParent.has(p)) byParent.set(p, [])
      byParent.get(p).push(m)
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => (a.role === 'lead' ? -1 : b.role === 'lead' ? 1 : (b.lastTime || 0) - (a.lastTime || 0)))
    }
    const ordered = []
    const visited = new Set()
    const visit = (m) => {
      if (!m || visited.has(m.core)) return
      visited.add(m.core)
      ordered.push(m)
      const kids = byParent.get(m.core) || []
      for (const kid of kids) visit(kid)
    }
    for (const rootMember of (byParent.get('') || [])) visit(rootMember)
    for (const m of team.members) visit(m)
    team.members = ordered
    team.memberCount = team.members.length
    team.tasks.sort((a, b) => {
      const rank = (s) => s === 'in-progress' ? 0 : s === 'pending' ? 1 : 2
      return rank(a.status) - rank(b.status) || a.id.localeCompare(b.id)
    })
  }
  rows.sort((a, b) => (a.mode === 'on' ? 0 : 1) - (b.mode === 'on' ? 0 : 1) || (b.lastTime || 0) - (a.lastTime || 0))
  return rows
}
