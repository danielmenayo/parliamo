// Planificador determinista. Todas las funciones son puras (sin acceso a IndexedDB ni al reloj).
import { addDays, localDateKey, localToUtc } from './time'
import type { Settings, Task, TaskType } from '../types'

export const DEFAULT_SLOTS = [9, 12, 15, 18, 21]
export const BASE_MINUTES = 90

/** Reparto aproximado: 25% vocab · 15% gramática · lectura 45% · escucha+oral+repaso 15% (ver docs/DECISIONES.md). */
export const SLOT_PLAN: { type: TaskType; minutes: number }[] = [
  { type: 'vocab', minutes: 15 },
  { type: 'grammar', minutes: 15 },
  { type: 'reading_guided', minutes: 20 },
  { type: 'reading_unseen', minutes: 20 },
  { type: 'review', minutes: 20 },
]

const pad = (n: number) => String(n).padStart(2, '0')

export function taskId(userId: string, day: number, slot: number, type: TaskType): string {
  return `${userId}|d${day}|${pad(slot)}|${type}`
}

export function reinforceId(userId: string, day: number, run: number): string {
  return `${userId}|d${day}|reinforce|r${run}`
}

export const DIAGNOSTIC_DAY = 0

export function scaledMinutes(base: number, dailyMinutes: number): number {
  return Math.max(5, Math.round((base * dailyMinutes) / BASE_MINUTES / 5) * 5)
}

export function dayIsComplete(tasks: Task[], day: number): boolean {
  const dayTasks = tasks.filter((t) => t.curriculumDay === day)
  if (dayTasks.length === 0) return false
  const base = SLOT_PLAN.every((p) => dayTasks.some((t) => t.type === p.type && t.status === 'done'))
  const noOpen = dayTasks.every((t) => t.status === 'done')
  return base && noOpen
}

export function completedDays(tasks: Task[], availableDays: number): number[] {
  const out: number[] = []
  for (let d = 1; d <= availableDays; d++) if (dayIsComplete(tasks, d)) out.push(d)
  return out
}

/** Primer día curricular no completo (1..). Los días se desbloquean estrictamente en orden. */
export function currentCurriculumDay(tasks: Task[], totalDays = 30): number {
  for (let d = 1; d <= totalDays; d++) if (!dayIsComplete(tasks, d)) return d
  return totalDays + 1
}

export function lastCompletionDate(tasks: Task[], day: number, tz?: string): string | null {
  let latest: string | null = null
  for (const t of tasks) {
    if (t.curriculumDay === day && t.result?.completedAt) {
      if (!latest || t.result.completedAt > latest) latest = t.result.completedAt
    }
  }
  return latest ? localDateKey(new Date(latest), tz) : null
}

/** Volumen de palabras nuevas: se reduce gradualmente si el repaso reciente baja del 75 %. */
export function wordCountFor(total: number, recentAccuracy: number | null, threshold = 0.75): number {
  if (recentAccuracy === null || recentAccuracy >= threshold) return total
  const factor = Math.max(0.5, recentAccuracy / threshold)
  return Math.min(total, Math.max(Math.min(10, total), Math.round(total * factor)))
}

export interface PlanInput {
  settings: Settings
  now: Date
  tasks: Task[]
  /** Días con contenido publicado (1..n). */
  availableDays: number
  diagnosticAvailable: boolean
  recentAccuracy: number | null
  wordsPerDay: (day: number) => number
}

/** Devuelve solo las tareas NUEVAS a crear (idempotente: ids estables, nunca duplica). */
export function planTasks(input: PlanInput): Task[] {
  const { settings, now, tasks, availableDays } = input
  const tz = settings.timezone
  const today = localDateKey(now, tz)
  const existing = new Set(tasks.map((t) => t.id))
  const created: Task[] = []
  const nowIso = now.toISOString()
  const slots = settings.reminderSlots.length === SLOT_PLAN.length ? [...settings.reminderSlots].sort((a, b) => a - b) : DEFAULT_SLOTS

  const diagId = taskId(settings.userId, DIAGNOSTIC_DAY, slots[0], 'diagnostic')
  const hasDiag = tasks.some((t) => t.type === 'diagnostic')
  if (input.diagnosticAvailable && !hasDiag && !existing.has(diagId)) {
    created.push({
      id: diagId,
      userId: settings.userId,
      curriculumDay: DIAGNOSTIC_DAY,
      slot: slots[0],
      type: 'diagnostic',
      assignedDate: today,
      dueAt: localToUtc(today, slots[0], 0, tz).toISOString(),
      estimatedMinutes: scaledMinutes(20, settings.dailyMinutes),
      priority: 0,
      status: 'pending',
      prerequisites: [],
      run: 0,
      attempts: 0,
      updatedAt: nowIso,
    })
  }
  const diagTask = tasks.find((t) => t.type === 'diagnostic') ?? created.find((t) => t.type === 'diagnostic')

  const day = currentCurriculumDay(tasks)
  if (day > availableDays) return created
  const hasDayTasks = tasks.some((t) => t.curriculumDay === day)
  if (hasDayTasks) return created

  let assigned = today
  if (day > 1) {
    const last = lastCompletionDate(tasks, day - 1, tz)
    if (last && last >= today) assigned = addDays(last, 1)
  } else if (diagTask?.status === 'done' && diagTask.result) {
    // Día 1 empieza el mismo día natural del diagnóstico (el diagnóstico es previo, no un día).
    assigned = today
  }

  const wordCount = input.wordsPerDay(day)
  const reduced = wordCountFor(wordCount, input.recentAccuracy)
  let prevId: string | null = diagTask ? diagTask.id : null
  SLOT_PLAN.forEach((p, i) => {
    const id = taskId(settings.userId, day, slots[i], p.type)
    if (existing.has(id)) {
      prevId = id
      return
    }
    created.push({
      id,
      userId: settings.userId,
      curriculumDay: day,
      slot: slots[i],
      type: p.type,
      assignedDate: assigned,
      dueAt: localToUtc(assigned, slots[i], 0, tz).toISOString(),
      estimatedMinutes: scaledMinutes(p.minutes, settings.dailyMinutes),
      priority: day * 10 + i,
      status: 'pending',
      prerequisites: prevId ? [prevId] : [],
      run: 0,
      attempts: 0,
      wordCount: p.type === 'vocab' ? reduced : undefined,
      updatedAt: nowIso,
    })
    prevId = id
  })
  return created
}

export function isUnlocked(task: Task, all: Task[]): boolean {
  return task.prerequisites.every((p) => all.find((t) => t.id === p)?.status === 'done')
}

export function isOverdue(task: Task, today: string): boolean {
  return task.status === 'pending' && task.assignedDate < today
}

/** Orden: atrasadas primero (más antiguas), luego por día curricular y franja. */
export function orderedPending(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((t) => t.status === 'pending' && t.assignedDate <= today)
    .sort((a, b) => a.assignedDate.localeCompare(b.assignedDate) || a.curriculumDay - b.curriculumDay || a.priority - b.priority || a.slot - b.slot)
}

/** Siguiente tarea desbloqueada: prerrequisitos cumplidos. */
export function nextTask(tasks: Task[], today: string): Task | null {
  for (const t of orderedPending(tasks, today)) if (isUnlocked(t, tasks)) return t
  return null
}

export function pendingSummary(tasks: Task[], today: string) {
  const pending = orderedPending(tasks, today)
  const overdue = pending.filter((t) => isOverdue(t, today))
  return {
    pending,
    overdue,
    totalMinutes: pending.reduce((s, t) => s + t.estimatedMinutes, 0),
    overdueMinutes: overdue.reduce((s, t) => s + t.estimatedMinutes, 0),
  }
}

/** Recuperación: reparte las obligaciones atrasadas sin borrarlas; máx. 30 % extra del presupuesto diario por día. */
export function recoveryPlan(overdueMinutes: number, dailyMinutes: number, today: string): { date: string; minutes: number }[] {
  if (overdueMinutes <= 0) return []
  const cap = Math.max(10, Math.round(dailyMinutes * 0.3))
  const plan: { date: string; minutes: number }[] = []
  let left = overdueMinutes
  let i = 0
  while (left > 0 && i < 60) {
    const m = Math.min(cap, left)
    plan.push({ date: addDays(today, i), minutes: m })
    left -= m
    i++
  }
  return plan
}

export function recentReviewAccuracy(attempts: { kind: string; score: number; createdAt: string }[], n = 20): number | null {
  const rev = attempts.filter((a) => a.kind === 'review').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, n)
  if (rev.length < 5) return null
  return rev.reduce((s, a) => s + a.score, 0) / rev.length
}
