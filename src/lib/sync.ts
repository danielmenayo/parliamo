// Cliente de sincronización. Operaciones con ID determinista (idempotentes) generadas a partir de lo que
// cambió desde el último envío correcto. Nunca se sustituye la base local por una respuesta parcial: solo se fusiona.
import { getLesson } from '../content'
import { taskTitle } from '../ui/player/steps'
import type { DB } from './db'
import { SETTINGS_KEY } from './engine'
import type { Attempt, ReviewItem, SavedWord, Settings, Task } from '../types'

export interface SyncMeta {
  apiBase?: string
  session?: string
  userId?: string
  seq?: number
  syncedUntil?: string
  settingsPushedVersion?: number
  serverSettingsVersion?: number
  lastOkAt?: string
  lastError?: string
}

export interface WireOp {
  id: string
  kind: string
  entityId: string
  payload: Record<string, unknown>
  baseVersion?: number
}

const META_KEY = 'sync'
export const getMeta = async (db: DB): Promise<SyncMeta> => ((await db.get('meta', META_KEY)) as SyncMeta | undefined) ?? {}
export async function setMeta(db: DB, patch: Partial<SyncMeta>): Promise<SyncMeta> {
  const next = { ...(await getMeta(db)), ...patch }
  await db.put('meta', next, META_KEY)
  return next
}
export async function clearSession(db: DB, error?: string) {
  const m = await getMeta(db)
  delete m.session
  await db.put('meta', { ...m, lastError: error }, META_KEY)
}

export const settingsPayload = (s: Settings) => ({
  userId: s.userId,
  timezone: s.timezone,
  dailyMinutes: s.dailyMinutes,
  reminderSlots: s.reminderSlots,
  remindersPaused: s.remindersPaused,
  quietHours: s.quietHours,
})

/** Operaciones pendientes de enviar (todo lo posterior a `since`). */
export async function collectOps(db: DB, since: string | undefined, meta: SyncMeta): Promise<WireOp[]> {
  const after = since ?? ''
  const ops: WireOp[] = []
  for (const t of await db.getAll('tasks')) {
    if (t.updatedAt > after) {
      ops.push({ id: `task:${t.id}:${t.updatedAt}`, kind: 'task.upsert', entityId: t.id, payload: { ...t, title: taskTitle(t, getLesson(t.curriculumDay)) } })
    }
  }
  for (const a of await db.getAll('attempts')) if (a.createdAt > after) ops.push({ id: `att:${a.id}`, kind: 'attempt', entityId: a.id, payload: { ...a } })
  for (const r of await db.getAll('reviews')) if (r.updatedAt > after) ops.push({ id: `rev:${r.itemId}:${r.updatedAt}`, kind: 'review.put', entityId: r.itemId, payload: { ...r } })
  for (const w of await db.getAll('savedWords')) if (w.createdAt > after) ops.push({ id: `sav:${w.id}`, kind: 'saved.put', entityId: w.id, payload: { ...w } })
  const s = await db.get('settings', SETTINGS_KEY)
  if (s && s.version !== meta.settingsPushedVersion) {
    ops.push({ id: `set:${s.userId}:${s.version}`, kind: 'settings.set', entityId: 'main', payload: settingsPayload(s), baseVersion: meta.serverSettingsVersion ?? 0 })
  }
  return ops
}

export async function pendingCount(db: DB): Promise<number> {
  const meta = await getMeta(db)
  return (await collectOps(db, meta.syncedUntil, meta)).length
}

interface Change {
  seq: number
  opId: string
  kind: string
  entityId: string
  payload: Record<string, unknown>
}

/** Fusión monótona: «hecha» gana; repasos por updatedAt; intentos y palabras guardadas por unión. */
export async function applyChanges(db: DB, changes: Change[]): Promise<void> {
  for (const c of changes) {
    switch (c.kind) {
      case 'task.upsert': {
        const { title: _t, ...remote } = c.payload as Record<string, unknown> & { title?: string }
        void _t
        const r = remote as unknown as Task
        const local = await db.get('tasks', c.entityId)
        if (!local) await db.put('tasks', r)
        else if (local.status === 'pending' && (r.status === 'done' || r.updatedAt > local.updatedAt)) await db.put('tasks', r)
        break
      }
      case 'attempt':
        if (!(await db.get('attempts', c.entityId))) await db.put('attempts', c.payload as unknown as Attempt)
        break
      case 'review.put': {
        const r = c.payload as unknown as ReviewItem
        const local = await db.get('reviews', c.entityId)
        if (!local || local.updatedAt < r.updatedAt) await db.put('reviews', r)
        break
      }
      case 'saved.put':
        if (!(await db.get('savedWords', c.entityId))) await db.put('savedWords', c.payload as unknown as SavedWord)
        break
    }
  }
}

export interface SyncOutcome {
  ok: boolean
  error?: string
  sent: number
  received: number
  conflicts: number
}

export async function syncNow(db: DB, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<SyncOutcome> {
  let meta = await getMeta(db)
  if (!meta.session || !meta.apiBase) return { ok: false, error: 'no vinculado', sent: 0, received: 0, conflicts: 0 }
  const startedAt = now.toISOString()
  const out: SyncOutcome = { ok: false, sent: 0, received: 0, conflicts: 0 }
  try {
    const ops = await collectOps(db, meta.syncedUntil, meta)
    const chunks: WireOp[][] = []
    for (let i = 0; i < ops.length; i += 100) chunks.push(ops.slice(i, i + 100))
    if (chunks.length === 0) chunks.push([])
    for (const chunk of chunks) {
      const res = await fetchImpl(`${meta.apiBase}/api/sync`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${meta.session}` },
        body: JSON.stringify({ ops: chunk, since: meta.seq ?? 0 }),
      })
      if (res.status === 401) {
        await clearSession(db, 'La sesión ha caducado o se revocó. Vuelve a vincular el dispositivo.')
        return { ...out, error: 'sesión caducada' }
      }
      if (!res.ok) throw new Error(`servidor ${res.status}`)
      const body = (await res.json()) as {
        changes: Change[]
        seq: number
        conflicts: { opId: string; server?: { json: Partial<Settings>; version: number } }[]
        settings: { json: Partial<Settings>; version: number }
      }
      await applyChanges(db, body.changes)
      out.sent += chunk.length
      out.received += body.changes.length
      out.conflicts += body.conflicts.length
      let patch: Partial<SyncMeta> = { seq: body.seq, serverSettingsVersion: body.settings.version }
      const conflict = body.conflicts.find((c) => c.opId.startsWith('set:'))
      if (conflict?.server) {
        // Resolución documentada: ante conflicto de ajustes gana el servidor (más reciente); se avisa al usuario.
        const cur = await db.get('settings', SETTINGS_KEY)
        if (cur) {
          const s = conflict.server.json
          await db.put('settings', { ...cur, ...s, userId: cur.userId, version: cur.version + 1 }, SETTINGS_KEY)
          patch = { ...patch, settingsPushedVersion: cur.version + 1 }
        }
      } else if (chunk.some((o) => o.kind === 'settings.set')) {
        const cur = await db.get('settings', SETTINGS_KEY)
        patch.settingsPushedVersion = cur?.version
      }
      meta = await setMeta(db, patch)
    }
    await setMeta(db, { syncedUntil: startedAt, lastOkAt: new Date().toISOString(), lastError: undefined })
    return { ...out, ok: true }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await setMeta(db, { lastError: `Sin conexión o servidor no disponible (${msg}). Tus datos siguen guardados y se enviarán después.` })
    return { ...out, error: msg }
  }
}

export type PairResult = { ok: true; serverHasData: boolean } | { ok: false; error: string }

export async function pairDevice(db: DB, apiBase: string, token: string, label: string, fetchImpl: typeof fetch = fetch): Promise<PairResult> {
  const base = apiBase.replace(/\/+$/, '')
  if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) return { ok: false, error: 'La URL del servidor debe ser https.' }
  try {
    const r = await fetchImpl(`${base}/api/auth/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: token.trim(), label }) })
    if (r.status === 429) return { ok: false, error: 'Demasiados intentos. Espera 15 minutos.' }
    if (!r.ok) return { ok: false, error: 'Token no válido.' }
    const { session, userId } = (await r.json()) as { session: string; userId: string }
    const st = await fetchImpl(`${base}/api/state?since=0`, { headers: { authorization: `Bearer ${session}` } })
    const state = (await st.json()) as { seq: number; settings: { json: Partial<Settings>; version: number } }
    await setMeta(db, { apiBase: base, session, userId, lastError: undefined, seq: 0, syncedUntil: undefined, settingsPushedVersion: undefined, serverSettingsVersion: state.settings.version })
    return { ok: true, serverHasData: state.seq > 0 }
  } catch {
    return { ok: false, error: 'No se pudo contactar con el servidor.' }
  }
}

/** Sustituye los datos locales por los del servidor (el usuario ya lo confirmó). */
export async function adoptServerData(db: DB, fetchImpl: typeof fetch = fetch, now = new Date()): Promise<SyncOutcome> {
  const meta = await getMeta(db)
  if (!meta.session || !meta.apiBase) return { ok: false, error: 'no vinculado', sent: 0, received: 0, conflicts: 0 }
  const res = await fetchImpl(`${meta.apiBase}/api/state?since=0`, { headers: { authorization: `Bearer ${meta.session}` } })
  if (!res.ok) return { ok: false, error: `servidor ${res.status}`, sent: 0, received: 0, conflicts: 0 }
  const body = (await res.json()) as { seq: number; changes: Change[]; settings: { json: Partial<Settings>; version: number } }
  const tx = db.transaction(['tasks', 'reviews', 'attempts', 'savedWords', 'session'], 'readwrite')
  await Promise.all(['tasks', 'reviews', 'attempts', 'savedWords', 'session'].map((s) => tx.objectStore(s as 'tasks').clear()))
  await tx.done
  const cur = await db.get('settings', SETTINGS_KEY)
  if (cur && body.settings.json.userId) {
    const next = { ...cur, ...body.settings.json, version: cur.version + 1 } as Settings
    await db.put('settings', next, SETTINGS_KEY)
    await setMeta(db, { settingsPushedVersion: next.version })
  }
  await applyChanges(db, body.changes)
  await setMeta(db, { seq: body.seq, serverSettingsVersion: body.settings.version, syncedUntil: now.toISOString(), lastOkAt: now.toISOString() })
  return { ok: true, sent: 0, received: body.changes.length, conflicts: 0 }
}

export async function unpair(db: DB, fetchImpl: typeof fetch = fetch) {
  const m = await getMeta(db)
  if (m.session && m.apiBase) await fetchImpl(`${m.apiBase}/api/auth/logout`, { method: 'POST', headers: { authorization: `Bearer ${m.session}` } }).catch(() => {})
  await db.delete('meta', META_KEY)
}
