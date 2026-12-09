import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { D1Like, D1Stmt, Env } from '../src/env'
import { b64url, sha256Hex } from '../src/util'

/** Adaptador mínimo con la forma de D1 sobre node:sqlite: las pruebas ejecutan SQL real. */
export function makeD1(): D1Like & { raw: DatabaseSync } {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(join(__dirname, '../migrations/0001_init.sql'), 'utf8'))
  const mk = (sql: string, args: unknown[] = []): D1Stmt => ({
    bind: (...v) => mk(sql, v),
    run: async () => {
      const r = db.prepare(sql).run(...(args as never[]))
      return { meta: { changes: Number(r.changes) } }
    },
    first: async <T,>() => (db.prepare(sql).get(...(args as never[])) as T | undefined) ?? null,
    all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
  })
  return { prepare: (s) => mk(s), batch: async (st) => Promise.all(st.map((x) => x.run())), raw: db }
}

export async function makeVapid() {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey
  const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
  const pub = new Uint8Array([4, ...fromB64u(jwk.x!), ...fromB64u(jwk.y!)])
  return { publicKey: b64url(pub), privateKey: jwk.d! }
}

/** Suscripción push de navegador simulada con claves reales (para que el cifrado funcione). */
export async function fakeSubscription(endpoint = 'https://push.example.test/send/abc') {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer)
  return { endpoint, keys: { p256dh: b64url(raw), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) } }
}

export async function makeEnv(): Promise<{ env: Env; d1: ReturnType<typeof makeD1> }> {
  const d1 = makeD1()
  const v = await makeVapid()
  return { d1, env: { DB: d1, ALLOWED_ORIGIN: 'https://daniel.github.io', VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: v.privateKey, VAPID_SUBJECT: 'mailto:test@example.test' } }
}

export async function addUser(env: Env, id: string, token: string, settings: object = {}) {
  await env.DB.prepare('INSERT INTO users (id, token_hash, settings_json, settings_version, created_at) VALUES (?, ?, ?, 0, ?)')
    .bind(id, await sha256Hex(token), JSON.stringify(settings), new Date().toISOString())
    .run()
}
