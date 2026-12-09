// Sincronización por operaciones idempotentes.
//  - attempt: append-only (INSERT OR IGNORE por id).
//  - task.upsert: crea si no existe; «hecha» es monótono (nunca vuelve a pendiente salvo task.reset explícito).
//  - review.put: último en escribir gana por updatedAt (empates: el servidor conserva lo que tiene).
//  - saved.put: unión (idempotente por id).
//  - settings.set: versionado; si baseVersion != versión del servidor devuelve conflicto con el valor del servidor.
import type { Env } from './env'
import { MAX_OPS } from './util'

export interface Op {
  id: string
  kind: 'attempt' | 'task.upsert' | 'task.reset' | 'review.put' | 'saved.put' | 'settings.set'
  entityId: string
  payload: Record<string, unknown>
  baseVersion?: number
}

export interface SyncResult {
  accepted: string[]
  duplicates: string[]
  conflicts: { opId: string; reason: string; server?: unknown }[]
  rejected: { opId: string; reason: string }[]
  changes: { seq: number; opId: string; kind: string; entityId: string; payload: unknown }[]
  seq: number
  settings: { json: unknown; version: number }
}

const KINDS = new Set(['attempt', 'task.upsert', 'task.reset', 'review.put', 'saved.put', 'settings.set'])
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function validateOp(op: unknown): string | null {
  if (!isObj(op)) return 'op inválida'
  if (typeof op.id !== 'string' || op.id.length < 8 || op.id.length > 120) return 'id inválido'
  if (typeof op.kind !== 'string' || !KINDS.has(op.kind)) return 'tipo desconocido'
  if (typeof op.entityId !== 'string' || !op.entityId || op.entityId.length > 200) return 'entityId inválido'
  if (!isObj(op.payload)) return 'payload inválido'
  if (JSON.stringify(op.payload).length > 20000) return 'payload demasiado grande'
  if (op.kind === 'task.upsert') {
    const p = op.payload
    if (typeof p.status !== 'string' || !['pending', 'done'].includes(p.status)) return 'estado de tarea inválido'
    for (const k of ['curriculumDay', 'slot', 'estimatedMinutes'] as const) if (typeof p[k] !== 'number') return `falta ${k}`
    if (typeof p.assignedDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.assignedDate)) return 'assignedDate inválida'
    if (typeof p.type !== 'string') return 'falta type'
  }
  if (op.kind === 'review.put' && typeof op.payload.updatedAt !== 'string') return 'falta updatedAt'
  if (op.kind === 'settings.set' && typeof op.baseVersion !== 'number') return 'falta baseVersion'
  return null
}

export async function applySync(env: Env, userId: string, ops: unknown[], since: number, now = new Date()): Promise<SyncResult> {
  if (ops.length > MAX_OPS) throw new Error('demasiadas operaciones')
  const res: SyncResult = { accepted: [], duplicates: [], conflicts: [], rejected: [], changes: [], seq: 0, settings: { json: {}, version: 0 } }
  const nowIso = now.toISOString()

  for (const raw of ops) {
    const bad = validateOp(raw)
    if (bad) {
      res.rejected.push({ opId: isObj(raw) && typeof raw.id === 'string' ? raw.id : '?', reason: bad })
      continue
    }
    const op = raw as Op
    // Deduplicación global por op_id (el mismo id de otro usuario tampoco se reutiliza).
    const seen = await env.DB.prepare('SELECT user_id FROM ops WHERE op_id = ?').bind(op.id).first<{ user_id: string }>()
    if (seen) {
      if (seen.user_id === userId) res.duplicates.push(op.id)
      else res.rejected.push({ opId: op.id, reason: 'id en uso' })
      continue
    }
    const outcome = await applyOne(env, userId, op, nowIso)
    if (outcome.conflict) {
      res.conflicts.push({ opId: op.id, reason: outcome.conflict, server: outcome.server })
      continue
    }
    await env.DB.prepare('INSERT INTO ops (op_id, user_id, kind, entity_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(op.id, userId, op.kind, op.entityId, JSON.stringify(op.payload), nowIso)
      .run()
    res.accepted.push(op.id)
  }

  const rows = await env.DB.prepare('SELECT seq, op_id, kind, entity_id, payload FROM ops WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT 500')
    .bind(userId, Math.max(0, Math.floor(since) || 0))
    .all<{ seq: number; op_id: string; kind: string; entity_id: string; payload: string }>()
  res.changes = rows.results.map((r) => ({ seq: r.seq, opId: r.op_id, kind: r.kind, entityId: r.entity_id, payload: JSON.parse(r.payload) }))
  const max = await env.DB.prepare('SELECT COALESCE(MAX(seq),0) AS m FROM ops WHERE user_id = ?').bind(userId).first<{ m: number }>()
  res.seq = max?.m ?? 0
  const u = await env.DB.prepare('SELECT settings_json, settings_version FROM users WHERE id = ?').bind(userId).first<{ settings_json: string; settings_version: number }>()
  res.settings = { json: u ? JSON.parse(u.settings_json) : {}, version: u?.settings_version ?? 0 }
  return res
}

async function applyOne(env: Env, userId: string, op: Op, nowIso: string): Promise<{ conflict?: string; server?: unknown }> {
  const p = op.payload
  switch (op.kind) {
    case 'attempt':
      await env.DB.prepare('INSERT OR IGNORE INTO attempts (id, user_id, task_id, payload, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(op.entityId, userId, String(p.taskId ?? ''), JSON.stringify(p), String(p.createdAt ?? nowIso))
        .run()
      return {}
    case 'task.upsert': {
      const cur = await env.DB.prepare('SELECT status FROM tasks WHERE id = ? AND user_id = ?').bind(op.entityId, userId).first<{ status: string }>()
      // Monótono: si ya está hecha, un upsert «pending» no la reabre.
      const status = cur?.status === 'done' ? 'done' : String(p.status)
      await env.DB.prepare(
        `INSERT INTO tasks (id, user_id, curriculum_day, slot, type, title, assigned_date, estimated_minutes, status, payload, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = ?, title = excluded.title, assigned_date = excluded.assigned_date,
           estimated_minutes = excluded.estimated_minutes, payload = excluded.payload, updated_at = excluded.updated_at
         WHERE tasks.user_id = excluded.user_id`,
      )
        .bind(op.entityId, userId, p.curriculumDay, p.slot, String(p.type), String(p.title ?? ''), p.assignedDate, p.estimatedMinutes, status, JSON.stringify(p), nowIso, status)
        .run()
      return {}
    }
    case 'task.reset':
      await env.DB.prepare("UPDATE tasks SET status = 'pending', updated_at = ? WHERE id = ? AND user_id = ?").bind(nowIso, op.entityId, userId).run()
      return {}
    case 'review.put': {
      const cur = await env.DB.prepare('SELECT updated_at FROM reviews WHERE user_id = ? AND item_id = ?').bind(userId, op.entityId).first<{ updated_at: string }>()
      if (cur && cur.updated_at >= String(p.updatedAt)) return {} // gana el más reciente; el empate conserva el del servidor
      await env.DB.prepare('INSERT OR REPLACE INTO reviews (item_id, user_id, payload, updated_at) VALUES (?, ?, ?, ?)')
        .bind(op.entityId, userId, JSON.stringify(p), String(p.updatedAt))
        .run()
      return {}
    }
    case 'saved.put':
      await env.DB.prepare('INSERT OR IGNORE INTO saved_words (id, user_id, payload) VALUES (?, ?, ?)').bind(op.entityId, userId, JSON.stringify(p)).run()
      return {}
    case 'settings.set': {
      const u = await env.DB.prepare('SELECT settings_json, settings_version FROM users WHERE id = ?').bind(userId).first<{ settings_json: string; settings_version: number }>()
      if (!u) return { conflict: 'usuario inexistente' }
      if (u.settings_version !== op.baseVersion) return { conflict: 'versión de ajustes desactualizada', server: { json: JSON.parse(u.settings_json), version: u.settings_version } }
      await env.DB.prepare('UPDATE users SET settings_json = ?, settings_version = settings_version + 1 WHERE id = ?').bind(JSON.stringify(p), userId).run()
      return {}
    }
  }
}
