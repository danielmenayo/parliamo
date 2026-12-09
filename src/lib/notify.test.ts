import { describe, expect, it } from 'vitest'
import { activeSlot, buildMessage, decideNotification, inQuietHours, memoryLogStore, runSlot, type NotifyUser } from './notify'

const user: NotifyUser = { userId: 'u1', timezone: 'Europe/Madrid', reminderSlots: [9, 12, 15, 18, 21], remindersPaused: false, quietHours: { from: 22, to: 8 } }
const pending = { count: 3, minutes: 50, overdue: 0 }

describe('P10 franjas locales con cambio horario', () => {
  it('09:00 local es la misma franja antes y después del cambio de marzo/octubre', () => {
    expect(activeSlot(new Date('2026-03-28T08:05:00Z'), user)).toBe(9) // CET
    expect(activeSlot(new Date('2026-03-29T07:05:00Z'), user)).toBe(9) // CEST
    expect(activeSlot(new Date('2026-03-29T08:05:00Z'), user)).toBe(null) // 10:05 local
    expect(activeSlot(new Date('2026-10-24T19:05:00Z'), user)).toBe(21) // CEST
    expect(activeSlot(new Date('2026-10-25T20:05:00Z'), user)).toBe(21) // CET
  })
})

describe('P11 cron dos veces → un único aviso por franja', () => {
  it('deduplica por usuario/fecha local/franja', async () => {
    const store = memoryLogStore()
    const now = new Date('2026-12-09T08:00:00Z')
    let sent = 0
    const send = async () => ((sent++, { ok: true }))
    const d1 = decideNotification(now, user, pending)
    const d2 = decideNotification(new Date('2026-12-09T08:15:00Z'), user, pending)
    expect(await runSlot(d1, store, send)).toBe('sent')
    expect(await runSlot(d2, store, send)).toBe('duplicate')
    expect(await runSlot(d1, store, send)).toBe('duplicate')
    expect(sent).toBe(1)
  })
  it('una franja distinta el mismo día sí envía', async () => {
    const store = memoryLogStore()
    let sent = 0
    const send = async () => ((sent++, { ok: true }))
    await runSlot(decideNotification(new Date('2026-12-09T08:00:00Z'), user, pending), store, send)
    await runSlot(decideNotification(new Date('2026-12-09T11:00:00Z'), user, pending), store, send)
    expect(sent).toBe(2)
  })
  it('reintenta un fallo un número limitado de veces', async () => {
    const store = memoryLogStore()
    let calls = 0
    const send = async () => ((calls++, { ok: false }))
    const d = decideNotification(new Date('2026-12-09T08:00:00Z'), user, pending)
    expect(await runSlot(d, store, send)).toBe('failed')
    expect(await runSlot(d, store, send)).toBe('failed')
    expect(await runSlot(d, store, send)).toBe('duplicate')
    expect(calls).toBe(2)
  })
  it('suscripción caducada (404/410) se señala para desactivarla', async () => {
    const d = decideNotification(new Date('2026-12-09T08:00:00Z'), user, pending)
    expect(await runSlot(d, memoryLogStore(), async () => ({ ok: false, gone: true }))).toBe('gone')
  })
})

describe('P12 sin pendientes no se envía', () => {
  it('omite si todo está hecho, en pausa o en silencio nocturno', () => {
    const t = new Date('2026-12-09T08:00:00Z')
    expect(decideNotification(t, user, { count: 0, minutes: 0, overdue: 0 })).toEqual({ send: false, reason: 'nothing-pending' })
    expect(decideNotification(t, { ...user, remindersPaused: true }, pending)).toEqual({ send: false, reason: 'paused' })
    expect(decideNotification(new Date('2026-12-09T20:00:00Z'), { ...user, reminderSlots: [21], quietHours: { from: 21, to: 8 } }, pending)).toEqual({ send: false, reason: 'quiet-hours' })
  })
  it('silencio nocturno con intervalo que cruza medianoche', () => {
    expect(inQuietHours(23, { from: 22, to: 8 })).toBe(true)
    expect(inQuietHours(3, { from: 22, to: 8 })).toBe(true)
    expect(inQuietHours(9, { from: 22, to: 8 })).toBe(false)
  })
})

describe('mensajes', () => {
  it('textos concretos según franja y atrasos', () => {
    expect(buildMessage(9, 9, pending).body).toBe('Buongiorno! Tu primera tarea de hoy está lista')
    expect(buildMessage(9, 9, { ...pending, overdue: 2, count: 5, firstTitle: 'Gramática' }).body).toBe('Tienes 5 actividades pendientes. Empezamos por Gramática')
    expect(buildMessage(15, 9, pending).body).toBe('Te quedan 3 actividades y aproximadamente 50 minutos')
  })
})
