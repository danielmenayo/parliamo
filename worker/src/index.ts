import { authenticate, pair, revoke } from './auth'
import { runCron } from './cron'
import type { Env } from './env'
import { revokeSubscription, saveSubscription, sendPush, validSubscription, type SubRow } from './push'
import { applySync } from './sync'
import { MAX_BODY_BYTES } from './util'

function cors(env: Env, req: Request): Record<string, string> {
  const origin = req.headers.get('origin')
  // CORS solo para el origen autorizado (más localhost en desarrollo).
  const ok = origin && (origin === env.ALLOWED_ORIGIN || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
  return ok
    ? { 'access-control-allow-origin': origin!, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', vary: 'origin' }
    : { vary: 'origin' }
}

function json(env: Env, req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(env, req) } })
}

async function readJson(req: Request): Promise<unknown | null> {
  const len = Number(req.headers.get('content-length') ?? '0')
  if (len > MAX_BODY_BYTES) return null
  const text = await req.text()
  if (text.length > MAX_BODY_BYTES) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function handle(req: Request, env: Env, now = new Date(), fetchImpl: typeof fetch = fetch): Promise<Response> {
  const url = new URL(req.url)
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, req) })
  const path = url.pathname

  if (path === '/api/health' && req.method === 'GET') return json(env, req, { ok: true }) // sin secretos

  // Clave publica VAPID (es publica por diseno; la privada nunca sale del servidor).
  if (path === '/api/push/key' && req.method === 'GET') return json(env, req, { publicKey: env.VAPID_PUBLIC || null })

  if (path === '/api/auth/pair' && req.method === 'POST') {
    const b = (await readJson(req)) as { token?: unknown; label?: unknown } | null
    if (!b || typeof b.token !== 'string' || b.token.length < 20 || b.token.length > 200) return json(env, req, { error: 'solicitud inválida' }, 400)
    const r = await pair(env, b.token, typeof b.label === 'string' ? b.label : 'dispositivo', req.headers.get('cf-connecting-ip') ?? 'local', now)
    if (r.status === 429) return json(env, req, { error: 'demasiados intentos' }, 429)
    if (r.status === 401) return json(env, req, { error: 'token no válido' }, 401)
    return json(env, req, { session: r.session, userId: r.userId, expiresAt: r.expiresAt })
  }

  const userId = await authenticate(env, req, now)
  if (!userId) return json(env, req, { error: 'no autorizado' }, 401)

  if (path === '/api/auth/logout' && req.method === 'POST') {
    await revoke(env, req)
    return json(env, req, { ok: true })
  }

  if (path === '/api/state' && req.method === 'GET') {
    const r = await applySync(env, userId, [], Number(url.searchParams.get('since') ?? '0'), now)
    return json(env, req, { seq: r.seq, settings: r.settings, changes: r.changes })
  }

  if (path === '/api/sync' && req.method === 'POST') {
    const b = (await readJson(req)) as { ops?: unknown; since?: unknown } | null
    if (!b || !Array.isArray(b.ops)) return json(env, req, { error: 'solicitud inválida' }, 400)
    try {
      return json(env, req, await applySync(env, userId, b.ops, Number(b.since ?? 0), now))
    } catch {
      return json(env, req, { error: 'demasiadas operaciones' }, 413)
    }
  }

  if (path === '/api/push/subscribe') {
    if (req.method === 'POST') {
      const b = await readJson(req)
      if (!validSubscription(b)) return json(env, req, { error: 'suscripción inválida' }, 400)
      await saveSubscription(env, userId, b, now)
      return json(env, req, { ok: true })
    }
    if (req.method === 'DELETE') {
      const b = (await readJson(req)) as { endpoint?: unknown } | null
      if (!b || typeof b.endpoint !== 'string') return json(env, req, { error: 'solicitud inválida' }, 400)
      await revokeSubscription(env, userId, b.endpoint)
      return json(env, req, { ok: true })
    }
  }

  if (path === '/api/push/test' && req.method === 'POST') {
    // Límite: 5 pruebas por hora y usuario.
    const hourKey = `test|${userId}|${now.toISOString().slice(0, 13)}`
    const row = await env.DB.prepare('SELECT attempts FROM notification_log WHERE key = ?').bind(hourKey).first<{ attempts: number }>()
    if ((row?.attempts ?? 0) >= 5) return json(env, req, { error: 'límite de pruebas alcanzado' }, 429)
    await env.DB.prepare(
      `INSERT INTO notification_log (key, user_id, status, attempts, sent_at) VALUES (?, ?, 'test', 1, ?)
       ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1`,
    )
      .bind(hourKey, userId, now.toISOString())
      .run()
    const subs = await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM subscriptions WHERE user_id = ? AND active = 1').bind(userId).all<SubRow>()
    if (subs.results.length === 0) return json(env, req, { error: 'no hay suscripción activa' }, 409)
    const results = await Promise.all(subs.results.map((s) => sendPush(env, s, { title: 'Parliamo!', body: 'Aviso de prueba enviado (no garantiza recepción)', url: './#/', badge: 0 }, fetchImpl)))
    for (let i = 0; i < results.length; i++) if (results[i].gone) await env.DB.prepare('UPDATE subscriptions SET active = 0 WHERE id = ?').bind(subs.results[i].id).run()
    // «Enviado» al servicio push no equivale a «recibido» en el teléfono.
    return json(env, req, { sent: results.filter((r) => r.ok).length, total: results.length })
  }

  return json(env, req, { error: 'no encontrado' }, 404)
}

export default {
  fetch: (req: Request, env: Env) => handle(req, env),
  async scheduled(_c: unknown, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    ctx.waitUntil(runCron(env).then((r) => console.log(JSON.stringify({ cron: r }))))
  },
}
