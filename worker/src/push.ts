import { buildPushPayload } from '@block65/webcrypto-web-push'
import type { Env } from './env'
import { sha256Hex } from './util'

export interface SubRow {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export function validSubscription(b: unknown): b is { endpoint: string; keys: { p256dh: string; auth: string } } {
  if (typeof b !== 'object' || b === null) return false
  const o = b as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (typeof o.endpoint !== 'string' || o.endpoint.length > 1000) return false
  try {
    if (new URL(o.endpoint).protocol !== 'https:') return false
  } catch {
    return false
  }
  return typeof o.keys?.p256dh === 'string' && typeof o.keys?.auth === 'string' && o.keys.p256dh.length < 200 && o.keys.auth.length < 100
}

export async function saveSubscription(env: Env, userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, now = new Date()) {
  const id = await sha256Hex(sub.endpoint)
  await env.DB.prepare(
    `INSERT INTO subscriptions (id, user_id, endpoint, p256dh, auth, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(id) DO UPDATE SET active = 1, p256dh = excluded.p256dh, auth = excluded.auth WHERE subscriptions.user_id = excluded.user_id`,
  )
    .bind(id, userId, sub.endpoint, sub.keys.p256dh, sub.keys.auth, now.toISOString())
    .run()
  return id
}

export async function revokeSubscription(env: Env, userId: string, endpoint: string) {
  await env.DB.prepare('UPDATE subscriptions SET active = 0 WHERE id = ? AND user_id = ?').bind(await sha256Hex(endpoint), userId).run()
}

/** Envía un mensaje a una suscripción. Nunca se registran endpoints ni cuerpos en logs. */
export async function sendPush(
  env: Env,
  sub: SubRow,
  data: { title: string; body: string; url: string; badge: number },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; gone: boolean; status: number }> {
  try {
    const payload = await buildPushPayload(
      { data, options: { ttl: 3600, urgency: 'normal', topic: 'parliamo' } },
      { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE },
    )
    const r = await fetchImpl(sub.endpoint, payload as RequestInit)
    return { ok: r.status >= 200 && r.status < 300, gone: r.status === 404 || r.status === 410, status: r.status }
  } catch {
    return { ok: false, gone: false, status: 0 }
  }
}
