import type { DB } from './db'
import { SETTINGS_KEY } from './engine'
import type { Attempt, ExportFile, ReviewItem, SavedWord, Settings, Task } from '../types'

export const EXPORT_SCHEMA_VERSION = 1

export async function buildExport(db: DB, now = new Date()): Promise<ExportFile> {
  const settings = await db.get('settings', SETTINGS_KEY)
  if (!settings) throw new Error('No hay datos que exportar')
  return {
    app: 'parliamo',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    settings,
    tasks: await db.getAll('tasks'),
    reviews: await db.getAll('reviews'),
    attempts: await db.getAll('attempts'),
    savedWords: await db.getAll('savedWords'),
  }
}

export interface ParseResult {
  ok: boolean
  errors: string[]
  data?: ExportFile
}

const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Valida sin tocar la base de datos. */
export function parseExport(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['El archivo no es un JSON válido.'] }
  }
  const errors: string[] = []
  if (!isObj(raw)) return { ok: false, errors: ['Estructura inesperada.'] }
  if (raw.app !== 'parliamo') errors.push('El archivo no es una copia de Parliamo!.')
  if (raw.schemaVersion !== EXPORT_SCHEMA_VERSION) errors.push(`Versión de esquema no soportada: ${String(raw.schemaVersion)}.`)
  const s = raw.settings
  if (!isObj(s) || !isStr(s.userId) || !isStr(s.timezone) || !isNum(s.dailyMinutes) || !Array.isArray(s.reminderSlots)) {
    errors.push('Ajustes ausentes o dañados.')
  } else if (s.dailyMinutes < 10 || s.dailyMinutes > 240) errors.push('Minutos diarios fuera de rango.')
  const arr = (k: string): unknown[] => {
    const v = raw[k]
    if (!Array.isArray(v)) {
      errors.push(`Falta la lista «${k}».`)
      return []
    }
    return v
  }
  const tasks = arr('tasks')
  const reviews = arr('reviews')
  const attempts = arr('attempts')
  const saved = arr('savedWords')
  const ids = new Set<string>()
  tasks.forEach((t, i) => {
    if (!isObj(t) || !isStr(t.id) || !isNum(t.curriculumDay) || (t.status !== 'pending' && t.status !== 'done') || !isStr(t.assignedDate)) {
      errors.push(`Tarea #${i + 1} inválida.`)
    } else if (ids.has(t.id)) errors.push(`Tarea duplicada: ${t.id}`)
    else ids.add(t.id as string)
  })
  reviews.forEach((r, i) => {
    if (!isObj(r) || !isStr(r.itemId) || !isStr(r.dueAt) || !isNum(r.intervalDays) || !isNum(r.repetitions) || Number.isNaN(Date.parse(String(r.dueAt)))) {
      errors.push(`Tarjeta #${i + 1} inválida.`)
    }
  })
  const aids = new Set<string>()
  attempts.forEach((a, i) => {
    if (!isObj(a) || !isStr(a.id) || !isStr(a.taskId) || !isNum(a.score)) errors.push(`Intento #${i + 1} inválido.`)
    else if (aids.has(a.id as string)) errors.push(`Intento duplicado: ${a.id}`)
    else aids.add(a.id as string)
  })
  saved.forEach((w, i) => {
    if (!isObj(w) || !isStr(w.id) || !isStr(w.it) || !isStr(w.es)) errors.push(`Palabra guardada #${i + 1} inválida.`)
  })
  if (errors.length) return { ok: false, errors: errors.slice(0, 8) }
  return { ok: true, errors: [], data: raw as unknown as ExportFile }
}

/** Sustituye los datos locales por los del archivo, en una sola transacción (todo o nada). */
export async function applyImport(db: DB, data: ExportFile): Promise<void> {
  const tx = db.transaction(['settings', 'tasks', 'reviews', 'attempts', 'savedWords', 'session'], 'readwrite')
  await Promise.all([
    tx.objectStore('settings').clear(),
    tx.objectStore('tasks').clear(),
    tx.objectStore('reviews').clear(),
    tx.objectStore('attempts').clear(),
    tx.objectStore('savedWords').clear(),
    tx.objectStore('session').clear(),
  ])
  await tx.objectStore('settings').put(data.settings as Settings, SETTINGS_KEY)
  for (const t of data.tasks as Task[]) await tx.objectStore('tasks').put(t)
  for (const r of data.reviews as ReviewItem[]) await tx.objectStore('reviews').put(r)
  for (const a of data.attempts as Attempt[]) await tx.objectStore('attempts').put(a)
  for (const w of data.savedWords as SavedWord[]) await tx.objectStore('savedWords').put(w)
  await tx.done
}
