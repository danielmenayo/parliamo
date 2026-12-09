// Lógica pura de avisos (compartida con el futuro Worker de la fase 2). No envía nada: decide si corresponde enviar.
import { localDateKey, localParts, slotKey } from './time'

export interface NotifyUser {
  userId: string
  timezone: string
  reminderSlots: number[]
  remindersPaused: boolean
  quietHours: { from: number; to: number }
}

export interface PendingInfo {
  count: number
  minutes: number
  overdue: number
  firstTitle?: string
}

export type NotifyDecision =
  | { send: false; reason: 'paused' | 'quiet-hours' | 'no-slot' | 'nothing-pending' }
  | { send: true; key: string; slot: number; title: string; body: string; deepLink: string; badge: number }

/** Una franja es elegible desde su hora de inicio hasta 60 min después (el cron corre cada ~15 min). */
export const SLOT_WINDOW_MIN = 60
export const MAX_SEND_ATTEMPTS = 2

export function inQuietHours(hour: number, q: { from: number; to: number }): boolean {
  return q.from === q.to ? false : q.from < q.to ? hour >= q.from && hour < q.to : hour >= q.from || hour < q.to
}

export function activeSlot(now: Date, user: NotifyUser): number | null {
  const p = localParts(now, user.timezone)
  const minutes = p.h * 60 + p.min
  const slots = [...user.reminderSlots].sort((a, b) => a - b)
  for (let i = slots.length - 1; i >= 0; i--) {
    const start = slots[i] * 60
    if (minutes >= start && minutes < start + SLOT_WINDOW_MIN) return slots[i]
  }
  return null
}

export function buildMessage(slot: number, firstSlot: number, p: PendingInfo): { title: string; body: string } {
  if (slot === firstSlot) {
    return p.overdue > 0
      ? { title: 'Parliamo!', body: `Tienes ${p.count} actividades pendientes. Empezamos por ${p.firstTitle ?? 'la siguiente tarea'}` }
      : { title: 'Parliamo!', body: 'Buongiorno! Tu primera tarea de hoy está lista' }
  }
  return { title: 'Parliamo!', body: `Te quedan ${p.count} ${p.count === 1 ? 'actividad' : 'actividades'} y aproximadamente ${p.minutes} minutos` }
}

export function decideNotification(now: Date, user: NotifyUser, pending: PendingInfo): NotifyDecision {
  if (user.remindersPaused) return { send: false, reason: 'paused' }
  const slot = activeSlot(now, user)
  if (slot === null) return { send: false, reason: 'no-slot' }
  if (inQuietHours(localParts(now, user.timezone).h, user.quietHours)) return { send: false, reason: 'quiet-hours' }
  if (pending.count <= 0) return { send: false, reason: 'nothing-pending' }
  const first = Math.min(...user.reminderSlots)
  const msg = buildMessage(slot, first, pending)
  return {
    send: true,
    key: slotKey(user.userId, localDateKey(now, user.timezone), slot),
    slot,
    ...msg,
    deepLink: './#/siguiente', // el cliente resuelve la siguiente tarea desbloqueada al abrir
    badge: pending.count,
  }
}

export interface LogStore {
  /** Reserva atómica de la clave: devuelve false si ya existía (duplicado) o agotó reintentos. */
  reserve(key: string): Promise<boolean>
  mark(key: string, status: 'sent' | 'failed'): Promise<void>
}

/** Reserva el registro ANTES de enviar. Un fallo se puede reintentar un número limitado de veces. */
export async function runSlot(
  decision: NotifyDecision,
  store: LogStore,
  send: () => Promise<{ ok: boolean; gone?: boolean }>,
): Promise<'sent' | 'duplicate' | 'failed' | 'skipped' | 'gone'> {
  if (!decision.send) return 'skipped'
  if (!(await store.reserve(decision.key))) return 'duplicate'
  const r = await send()
  if (r.gone) {
    await store.mark(decision.key, 'failed')
    return 'gone' // 404/410: el llamador desactiva la suscripción
  }
  await store.mark(decision.key, r.ok ? 'sent' : 'failed')
  return r.ok ? 'sent' : 'failed'
}

/** Almacén en memoria con la misma semántica que tendrá D1 (UNIQUE por clave + contador de intentos). */
export function memoryLogStore(): LogStore & { rows: Map<string, { status: string; attempts: number }> } {
  const rows = new Map<string, { status: string; attempts: number }>()
  return {
    rows,
    async reserve(key) {
      const r = rows.get(key)
      if (!r) {
        rows.set(key, { status: 'reserved', attempts: 1 })
        return true
      }
      if (r.status === 'failed' && r.attempts < MAX_SEND_ATTEMPTS) {
        r.attempts++
        r.status = 'reserved'
        return true
      }
      return false
    },
    async mark(key, status) {
      const r = rows.get(key)
      if (r) r.status = status
    },
  }
}
