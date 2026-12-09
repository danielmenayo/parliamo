import { beforeEach, describe, expect, it } from 'vitest'
import { handle } from '../src/index'
import { runCron } from '../src/cron'
import type { Env } from '../src/env'
import { addUser, fakeSubscription, makeEnv } from './helpers'

const TOKEN_A = 'tokenA-' + 'x'.repeat(40)
const TOKEN_B = 'tokenB-' + 'y'.repeat(40)
let env: Env
let now = new Date('2026-12-09T08:00:00Z') // 09:00 Madrid
const call = (path: string, init: RequestInit & { session?: string } = {}) =>
  handle(new Request('https://api.test' + path, { ...init, headers: { 'content-type': 'application/json', ...(init.session ? { authorization: 'Bearer ' + init.session } : {}) } }), env, now, fakeFetch)
const sent: string[] = []
let pushStatus = 201
const fakeFetch: typeof fetch = async (u) => {
  sent.push(String(u))
  return new Response(null, { status: pushStatus })
}
async function login(token: string) {
  const r = await call('/api/auth/pair', { method: 'POST', body: JSON.stringify({ token, label: 'test' }) })
  return (await r.json()) as { session: string }
}
const task = (id: string, status = 'pending', date = '2026-12-09') => ({
  id: 'op-' + id + '-' + status + Math.random(), kind: 'task.upsert', entityId: id,
  payload: { curriculumDay: 1, slot: 9, type: 'vocab', title: 'Día 1 · Vocabulario', assignedDate: date, estimatedMinutes: 15, status },
})

beforeEach(async () => {
  ;({ env } = await makeEnv())
  now = new Date('2026-12-09T08:00:00Z')
  sent.length = 0
  pushStatus = 201
  await addUser(env, 'userA', TOKEN_A, { timezone: 'Europe/Madrid', reminderSlots: [9, 12, 15, 18, 21], remindersPaused: false, quietHours: { from: 22, to: 8 } })
  await addUser(env, 'userB', TOKEN_B)
})

describe('P09 autorización', () => {
  it('rechaza acceso sin sesión, con sesión falsa o expirada', async () => {
    for (const [m, p] of [['GET', '/api/state'], ['POST', '/api/sync'], ['POST', '/api/push/subscribe'], ['POST', '/api/push/test'], ['DELETE', '/api/push/subscribe']] as const) {
      expect((await call(p, { method: m, body: m === 'GET' ? undefined : '{}' })).status).toBe(401)
    }
    expect((await call('/api/state', { session: 's_' + 'z'.repeat(30) })).status).toBe(401)
    const { session } = await login(TOKEN_A)
    expect((await call('/api/state', { session })).status).toBe(200)
    now = new Date('2027-02-01T00:00:00Z') // pasados >30 días
    expect((await call('/api/state', { session })).status).toBe(401)
  })
  it('token de emparejamiento incorrecto → 401 y bloqueo tras varios fallos', async () => {
    for (let i = 0; i < 8; i++) expect((await call('/api/auth/pair', { method: 'POST', body: JSON.stringify({ token: 'mal-' + 'q'.repeat(30) }) })).status).toBe(401)
    expect((await call('/api/auth/pair', { method: 'POST', body: JSON.stringify({ token: TOKEN_A }) })).status).toBe(429)
  })
  it('la sesión se puede revocar', async () => {
    const { session } = await login(TOKEN_A)
    await call('/api/auth/logout', { method: 'POST', session })
    expect((await call('/api/state', { session })).status).toBe(401)
  })
  it('un usuario no ve ni modifica los datos de otro (el userId nunca viene del cliente)', async () => {
    const a = await login(TOKEN_A)
    const b = await login(TOKEN_B)
    await call('/api/sync', { method: 'POST', session: a.session, body: JSON.stringify({ ops: [task('t1')] }) })
    const sb = (await (await call('/api/state', { session: b.session })).json()) as { changes: unknown[] }
    expect(sb.changes).toHaveLength(0)
    // B intenta reutilizar un op id de A y una entidad de A
    const opA = task('t1')
    await call('/api/sync', { method: 'POST', session: a.session, body: JSON.stringify({ ops: [opA] }) })
    const r = (await (await call('/api/sync', { method: 'POST', session: b.session, body: JSON.stringify({ ops: [{ ...opA, payload: { ...opA.payload, status: 'done' } }] }) })).json()) as { rejected: unknown[] }
    expect(r.rejected).toHaveLength(1)
    const row = await env.DB.prepare('SELECT status FROM tasks WHERE id = ? AND user_id = ?').bind('t1', 'userA').first<{ status: string }>()
    expect(row?.status).toBe('pending')
  })
})

describe('P08 sincronización entre dos dispositivos', () => {
  it('operaciones repetidas se deduplican y ambos dispositivos convergen', async () => {
    const d1 = await login(TOKEN_A)
    const d2 = await login(TOKEN_A)
    const attempt = { id: 'op-attempt-1-aaaa', kind: 'attempt', entityId: 'att-1', payload: { taskId: 't1', score: 1, createdAt: '2026-12-09T08:00:00Z' } }
    const send = (s: string, ops: unknown[], since = 0) => call('/api/sync', { method: 'POST', session: s, body: JSON.stringify({ ops, since }) }).then((r) => r.json()) as Promise<{ accepted: string[]; duplicates: string[]; changes: { opId: string }[]; seq: number }>
    const first = await send(d1.session, [attempt, task('t1')])
    expect(first.accepted).toHaveLength(2)
    const again = await send(d1.session, [attempt]) // reintento tras perder la respuesta
    expect(again.duplicates).toEqual([attempt.id])
    const two = await send(d2.session, [attempt]) // el otro dispositivo envía la misma operación
    expect(two.duplicates).toEqual([attempt.id])
    expect((await env.DB.prepare('SELECT COUNT(*) AS n FROM attempts').first<{ n: number }>())!.n).toBe(1)
    const pulled = await send(d2.session, [], 0)
    expect(pulled.changes.map((c) => c.opId)).toContain(attempt.id)
    const delta = await send(d2.session, [], pulled.seq)
    expect(delta.changes).toHaveLength(0)
  })
  it('completar tarea es monótono; reset solo explícito', async () => {
    const { session } = await login(TOKEN_A)
    const s = (ops: unknown[]) => call('/api/sync', { method: 'POST', session, body: JSON.stringify({ ops }) })
    await s([task('t1', 'done')])
    await s([task('t1', 'pending')]) // otro dispositivo, con estado viejo
    expect((await env.DB.prepare('SELECT status FROM tasks WHERE id = ?').bind('t1').first<{ status: string }>())!.status).toBe('done')
    await s([{ id: 'reset-op-0001', kind: 'task.reset', entityId: 't1', payload: {} }])
    expect((await env.DB.prepare('SELECT status FROM tasks WHERE id = ?').bind('t1').first<{ status: string }>())!.status).toBe('pending')
  })
  it('ajustes: versión desactualizada → conflicto con el valor del servidor', async () => {
    const { session } = await login(TOKEN_A)
    const s = (ops: unknown[]) => call('/api/sync', { method: 'POST', session, body: JSON.stringify({ ops }) }).then((r) => r.json()) as Promise<{ accepted: string[]; conflicts: { server: { version: number } }[] }>
    const ok = await s([{ id: 'set-op-000001', kind: 'settings.set', entityId: 'main', baseVersion: 0, payload: { dailyMinutes: 60, timezone: 'Europe/Madrid', reminderSlots: [9, 12, 15, 18, 21] } }])
    expect(ok.accepted).toHaveLength(1)
    const stale = await s([{ id: 'set-op-000002', kind: 'settings.set', entityId: 'main', baseVersion: 0, payload: { dailyMinutes: 120 } }])
    expect(stale.conflicts).toHaveLength(1)
    expect(stale.conflicts[0].server.version).toBe(1)
  })
  it('valida entradas y límites', async () => {
    const { session } = await login(TOKEN_A)
    const r = (await (await call('/api/sync', { method: 'POST', session, body: JSON.stringify({ ops: [{ id: 'x', kind: 'nope' }, { id: 'valid-id-0001', kind: 'attempt', entityId: 'a', payload: 5 }] }) })).json()) as { rejected: unknown[] }
    expect(r.rejected).toHaveLength(2)
    const many = Array.from({ length: 201 }, (_, i) => ({ id: 'op-many-' + i + '-xxxxx', kind: 'attempt', entityId: 'e' + i, payload: {} }))
    expect((await call('/api/sync', { method: 'POST', session, body: JSON.stringify({ ops: many }) })).status).toBe(413)
  })
})

describe('push: suscripción, prueba y cron (P11, P12)', () => {
  async function setup() {
    const { session } = await login(TOKEN_A)
    await call('/api/sync', { method: 'POST', session, body: JSON.stringify({ ops: [task('t1')] }) })
    const sub = await fakeSubscription()
    expect((await call('/api/push/subscribe', { method: 'POST', session, body: JSON.stringify(sub) })).status).toBe(200)
    return { session, sub }
  }
  it('rechaza suscripciones no https o mal formadas', async () => {
    const { session } = await login(TOKEN_A)
    expect((await call('/api/push/subscribe', { method: 'POST', session, body: JSON.stringify({ endpoint: 'http://x.test', keys: { p256dh: 'a', auth: 'b' } }) })).status).toBe(400)
  })
  it('P11: el cron dos veces envía un único aviso por franja', async () => {
    await setup()
    const a = await runCron(env, now, fakeFetch)
    const b = await runCron(env, new Date(now.getTime() + 15 * 60000), fakeFetch)
    expect(a.sent).toBe(1)
    expect(b.sent).toBe(0)
    expect(sent).toHaveLength(1)
    const next = await runCron(env, new Date('2026-12-09T11:00:00Z'), fakeFetch) // 12:00 local: otra franja
    expect(next.sent).toBe(1)
  })
  it('P12: sin pendientes no se envía', async () => {
    const { session } = await setup()
    await call('/api/sync', { method: 'POST', session, body: JSON.stringify({ ops: [task('t1', 'done')] }) })
    const r = await runCron(env, now, fakeFetch)
    expect(r.sent).toBe(0)
    expect(r.skipped['nothing-pending']).toBe(1)
    expect(sent).toHaveLength(0)
  })
  it('no envía en pausa ni fuera de franja', async () => {
    await setup()
    expect((await runCron(env, new Date('2026-12-09T09:30:00Z'), fakeFetch)).sent).toBe(0) // 10:30 local
    await env.DB.prepare('UPDATE users SET settings_json = ? WHERE id = ?').bind(JSON.stringify({ timezone: 'Europe/Madrid', reminderSlots: [9], remindersPaused: true, quietHours: { from: 22, to: 8 } }), 'userA').run()
    expect((await runCron(env, now, fakeFetch)).sent).toBe(0)
  })
  it('suscripción que devuelve 410 se desactiva', async () => {
    await setup()
    pushStatus = 410
    await runCron(env, now, fakeFetch)
    expect((await env.DB.prepare('SELECT active FROM subscriptions').first<{ active: number }>())!.active).toBe(0)
  })
  it('fallo transitorio: reintento limitado a 2 intentos', async () => {
    await setup()
    pushStatus = 500
    for (let i = 0; i < 4; i++) await runCron(env, new Date(now.getTime() + i * 60000), fakeFetch)
    expect(sent).toHaveLength(2)
  })
  it('/api/push/test envía y limita a 5 por hora', async () => {
    const { session } = await setup()
    for (let i = 0; i < 5; i++) expect((await call('/api/push/test', { method: 'POST', session })).status).toBe(200)
    expect((await call('/api/push/test', { method: 'POST', session })).status).toBe(429)
  })
  it('revocar la suscripción la desactiva', async () => {
    const { session, sub } = await setup()
    await call('/api/push/subscribe', { method: 'DELETE', session, body: JSON.stringify({ endpoint: sub.endpoint }) })
    expect((await runCron(env, now, fakeFetch)).skipped['sin-suscripciones']).toBe(1)
  })
})

describe('CORS y salud', () => {
  it('solo el origen autorizado recibe cabeceras CORS; health no expone secretos', async () => {
    const ok = await handle(new Request('https://api.test/api/health', { headers: { origin: 'https://daniel.github.io' } }), env)
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://daniel.github.io')
    const bad = await handle(new Request('https://api.test/api/health', { headers: { origin: 'https://evil.example' } }), env)
    expect(bad.headers.get('access-control-allow-origin')).toBeNull()
    expect(JSON.stringify(await ok.json())).not.toMatch(/vapid|secret|token/i)
  })
})
