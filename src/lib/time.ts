// Utilidades de fecha. Almacenamiento en UTC (ISO), presentación en la zona del usuario.
export const DEFAULT_TZ = 'Europe/Madrid'

export interface LocalParts {
  y: number
  m: number
  d: number
  h: number
  min: number
  s: number
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    fmtCache.set(tz, f)
  }
  return f
}

export function localParts(date: Date, tz = DEFAULT_TZ): LocalParts {
  const out: Record<string, number> = {}
  for (const p of fmt(tz).formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value)
  }
  return { y: out.year, m: out.month, d: out.day, h: out.hour, min: out.minute, s: out.second }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Fecha local "YYYY-MM-DD". */
export function localDateKey(date: Date, tz = DEFAULT_TZ): string {
  const p = localParts(date, tz)
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

/** Desfase de la zona respecto a UTC, en minutos, en un instante dado. */
export function tzOffsetMinutes(date: Date, tz = DEFAULT_TZ): number {
  const p = localParts(date, tz)
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s)
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000)
}

/** Convierte una hora de pared local (fecha + hora) al instante UTC correcto, incluido el cambio horario. */
export function localToUtc(dateKey: string, hour: number, minute = 0, tz = DEFAULT_TZ): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d, hour, minute)
  const off1 = tzOffsetMinutes(new Date(guess), tz)
  let utc = guess - off1 * 60000
  const off2 = tzOffsetMinutes(new Date(utc), tz)
  if (off2 !== off1) utc = guess - off2 * 60000
  return new Date(utc)
}

export function addDays(dateKey: string, n: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/** Última franja (hora) que ya ha empezado a la hora local indicada, o null si aún no empieza ninguna. */
export function currentSlot(now: Date, slots: number[], tz = DEFAULT_TZ): number | null {
  const p = localParts(now, tz)
  const sorted = [...slots].sort((a, b) => a - b)
  let found: number | null = null
  for (const s of sorted) if (p.h >= s) found = s
  return found
}

export function slotKey(userId: string, dateKey: string, slot: number): string {
  return `${userId}|${dateKey}|${pad(slot)}`
}

export function formatDateEs(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  )
}
