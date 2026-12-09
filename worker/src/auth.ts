import type { Env } from './env'
import { randomToken, sha256Hex } from './util'

export const SESSION_DAYS = 30
const MAX_FAILS = 8
const FAIL_WINDOW_MIN = 15

export async function pair(env: Env, token: string, label: string, ip: string, now = new Date()) {
  const ipHash = await sha256Hex(`ip:${ip}`)
  const since = new Date(now.getTime() - FAIL_WINDOW_MIN * 60000).toISOString()
  const fails = await env.DB.prepare('SELECT COUNT(*) AS n FROM auth_failures WHERE ip_hash = ? AND at > ?').bind(ipHash, since).first<{ n: number }>()
  if ((fails?.n ?? 0) >= MAX_FAILS) return { status: 429 as const }
  const th = await sha256Hex(token)
  const user = await env.DB.prepare('SELECT id FROM users WHERE token_hash = ?').bind(th).first<{ id: string }>()
  if (!user) {
    await env.DB.prepare('INSERT INTO auth_failures (ip_hash, at) VALUES (?, ?)').bind(ipHash, now.toISOString()).run()
    return { status: 401 as const }
  }
  const session = randomToken('s_')
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400000).toISOString()
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, label, created_at, expires_at, revoked) VALUES (?, ?, ?, ?, ?, 0)')
    .bind(await sha256Hex(session), user.id, label.slice(0, 40), now.toISOString(), expires)
    .run()
  return { status: 200 as const, session, userId: user.id, expiresAt: expires }
}

/** La identidad sale SIEMPRE de la sesión, nunca de un userId enviado por el cliente. */
export async function authenticate(env: Env, req: Request, now = new Date()): Promise<string | null> {
  const h = req.headers.get('authorization') ?? ''
  const m = /^Bearer (s_[A-Za-z0-9_-]{20,})$/.exec(h)
  if (!m) return null
  const row = await env.DB.prepare('SELECT user_id, expires_at, revoked FROM sessions WHERE token_hash = ?')
    .bind(await sha256Hex(m[1]))
    .first<{ user_id: string; expires_at: string; revoked: number }>()
  if (!row || row.revoked || row.expires_at <= now.toISOString()) return null
  return row.user_id
}

export async function revoke(env: Env, req: Request): Promise<void> {
  const m = /^Bearer (s_[A-Za-z0-9_-]+)$/.exec(req.headers.get('authorization') ?? '')
  if (m) await env.DB.prepare('UPDATE sessions SET revoked = 1 WHERE token_hash = ?').bind(await sha256Hex(m[1])).run()
}
