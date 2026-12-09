// Cliente de avisos push: el permiso se pide SOLO tras un gesto del usuario. Estados reales, sin confundir enviado con recibido.
import type { DB } from './db'
import { getMeta } from './sync'

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'default' | 'subscribed' | 'no-server'

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
}

export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
}

export async function pushState(db: DB): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported'
  if (isIOS() && !isStandalone()) return 'needs-install'
  const meta = await getMeta(db)
  if (!meta.session) return 'no-server'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'subscribed' : 'default'
}

function urlB64ToUint8(s: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Llamar desde un gesto del usuario (clic en «Activar avisos»). */
export async function enablePush(db: DB, fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; message: string }> {
  const meta = await getMeta(db)
  if (!meta.session || !meta.apiBase) return { ok: false, message: 'Primero vincula el dispositivo con el servidor.' }
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return { ok: false, message: 'Permiso denegado. Puedes cambiarlo en Ajustes del sistema → Notificaciones → Parliamo!.' }
  const key = (await (await fetchImpl(`${meta.apiBase}/api/push/key`)).json()) as { publicKey?: string }
  if (!key.publicKey) return { ok: false, message: 'El servidor aún no tiene claves VAPID configuradas.' }
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8(key.publicKey) })
  const r = await fetchImpl(`${meta.apiBase}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${meta.session}` },
    body: JSON.stringify(sub.toJSON()),
  })
  return r.ok ? { ok: true, message: 'Avisos activados en este dispositivo.' } : { ok: false, message: `El servidor rechazó la suscripción (${r.status}).` }
}

export async function disablePush(db: DB, fetchImpl: typeof fetch = fetch): Promise<void> {
  const meta = await getMeta(db)
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub && meta.session && meta.apiBase) {
    await fetchImpl(`${meta.apiBase}/api/push/subscribe`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${meta.session}` },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {})
  }
  await sub?.unsubscribe()
}

export async function sendTestPush(db: DB, fetchImpl: typeof fetch = fetch): Promise<string> {
  const meta = await getMeta(db)
  if (!meta.session || !meta.apiBase) return 'No vinculado.'
  const r = await fetchImpl(`${meta.apiBase}/api/push/test`, { method: 'POST', headers: { authorization: `Bearer ${meta.session}`, 'content-type': 'application/json' }, body: '{}' })
  if (r.status === 429) return 'Límite de pruebas alcanzado (5 por hora).'
  if (r.status === 409) return 'No hay suscripción activa en el servidor.'
  if (!r.ok) return `El servidor respondió ${r.status}.`
  const b = (await r.json()) as { sent: number; total: number }
  return `Enviado al servicio de notificaciones (${b.sent}/${b.total}). «Enviado» no garantiza que llegue: confirma que lo recibes en el teléfono.`
}
