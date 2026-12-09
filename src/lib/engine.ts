// Motor de aplicación: operaciones sobre IndexedDB. Sin dependencias de React.
import { AVAILABLE_DAYS, getLesson } from '../content'
import { DEFAULT_TZ, addDays, localDateKey, localToUtc } from './time'
import { DEFAULT_SLOTS, nextTask, planTasks, recentReviewAccuracy, reinforceId, scaledMinutes, SLOT_PLAN } from './planner'
import { passes } from './grade'
import { applyGrade, newReviewItem } from './srs'
import type { DB } from './db'
import type { ActiveSession, Attempt, Grade, ReviewItem, SavedWord, Settings, Task, Word } from '../types'

export const SETTINGS_KEY = 'main'

export function defaultSettings(now = new Date()): Settings {
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `u${Date.now()}`
  return {
    userId: id,
    timezone: DEFAULT_TZ,
    dailyMinutes: 90,
    reminderSlots: DEFAULT_SLOTS,
    remindersPaused: false,
    quietHours: { from: 22, to: 8 },
    theme: 'auto',
    createdAt: now.toISOString(),
    version: 1,
  }
}

export async function getSettings(db: DB, now = new Date()): Promise<Settings> {
  const s = await db.get('settings', SETTINGS_KEY)
  if (s) return s
  const d = defaultSettings(now)
  await db.put('settings', d, SETTINGS_KEY)
  return d
}

export async function saveSettings(db: DB, s: Settings): Promise<Settings> {
  const next = { ...s, version: s.version + 1 }
  await db.put('settings', next, SETTINGS_KEY)
  return next
}

/** Crea las tareas que falten (idempotente). Devuelve las nuevas. */
export async function ensurePlan(db: DB, now = new Date()): Promise<Task[]> {
  const settings = await getSettings(db, now)
  const tx = db.transaction(['tasks', 'attempts'], 'readwrite')
  const tasks = await tx.objectStore('tasks').getAll()
  const attempts = await tx.objectStore('attempts').getAll()
  const created = planTasks({
    settings,
    now,
    tasks,
    availableDays: AVAILABLE_DAYS,
    diagnosticAvailable: true,
    recentAccuracy: recentReviewAccuracy(attempts),
    wordsPerDay: (d) => getLesson(d)?.words.length ?? 0,
  })
  for (const t of created) {
    if (!(await tx.objectStore('tasks').get(t.id))) await tx.objectStore('tasks').put(t)
  }
  await tx.done
  return created
}

export async function recordAttempt(db: DB, a: Attempt): Promise<boolean> {
  const tx = db.transaction('attempts', 'readwrite')
  const existing = await tx.store.get(a.id)
  if (existing) {
    await tx.done
    return false
  }
  await tx.store.put(a)
  await tx.done
  return true
}

export async function attemptsForRun(db: DB, taskId: string, run: number): Promise<Attempt[]> {
  const all = await db.getAllFromIndex('attempts', 'by-task', taskId)
  return all.filter((a) => a.run === run)
}

export interface CompletionResult {
  task: Task
  passed: boolean
  reinforceTask?: Task
}

/**
 * Cierra una tarea. Monótono: una tarea terminada nunca vuelve a «pendiente».
 * Si es la lectura inédita y no llega al 80 %, genera un refuerzo con ítems distintos y bloquea el reintento.
 */
export async function completeTask(
  db: DB,
  taskId: string,
  score: number,
  total: number,
  now = new Date(),
): Promise<CompletionResult> {
  const settings = await getSettings(db, now)
  const task = await db.get('tasks', taskId)
  if (!task) throw new Error(`Tarea inexistente: ${taskId}`)
  if (task.status === 'done') return { task, passed: true }

  const needsThreshold = task.type === 'reading_unseen'
  const ok = needsThreshold ? passes(score, total) : true
  if (!ok) {
    const run = task.run + 1
    const rid = reinforceId(task.userId, task.curriculumDay, run)
    const updated: Task = {
      ...task,
      run,
      attempts: task.attempts + 1,
      needsReinforcement: true,
      prerequisites: Array.from(new Set([...task.prerequisites, rid])),
      result: { score, total, passed: false, completedAt: now.toISOString() },
      updatedAt: now.toISOString(),
    }
    const today = localDateKey(now, settings.timezone)
    const reinforce: Task = {
      id: rid,
      userId: task.userId,
      curriculumDay: task.curriculumDay,
      slot: task.slot,
      type: 'reinforce',
      assignedDate: today,
      dueAt: now.toISOString(),
      estimatedMinutes: scaledMinutes(15, settings.dailyMinutes),
      priority: task.priority - 0.5,
      status: 'pending',
      prerequisites: [],
      run: 0,
      attempts: 0,
      updatedAt: now.toISOString(),
    }
    const tx = db.transaction('tasks', 'readwrite')
    await tx.store.put(updated)
    if (!(await tx.store.get(rid))) await tx.store.put(reinforce)
    await tx.done
    return { task: updated, passed: false, reinforceTask: reinforce }
  }

  const done: Task = {
    ...task,
    status: 'done',
    needsReinforcement: false,
    attempts: task.attempts + 1,
    result: { score, total, passed: true, completedAt: now.toISOString() },
    updatedAt: now.toISOString(),
  }
  await db.put('tasks', done)
  if (task.type === 'vocab') await enrollWords(db, done, now)
  await ensurePlan(db, now)
  return { task: done, passed: true }
}

/** Alta de palabras en repaso (solo reconocimiento al principio; la producción se activa tras 2 aciertos). */
export async function enrollWords(db: DB, task: Task, now = new Date()): Promise<void> {
  const lesson = getLesson(task.curriculumDay)
  if (!lesson) return
  const settings = await getSettings(db, now)
  const n = task.wordCount ?? lesson.words.length
  const words = lesson.words.slice(0, n)
  const reviewSlot = settings.reminderSlots[SLOT_PLAN.length - 1] ?? 21
  const planned = localToUtc(task.assignedDate, reviewSlot, 0, settings.timezone)
  const due = planned.getTime() > now.getTime() ? planned : now
  const tx = db.transaction('reviews', 'readwrite')
  for (const w of words) {
    const id = `${w.id}#rec`
    if (!(await tx.store.get(id))) await tx.store.put(newReviewItem(id, w.id, 'rec', task.userId, due))
  }
  await tx.done
}

export async function dueReviews(db: DB, now = new Date()): Promise<ReviewItem[]> {
  const all = await db.getAll('reviews')
  return all.filter((r) => new Date(r.dueAt).getTime() <= now.getTime()).sort((a, b) => a.dueAt.localeCompare(b.dueAt))
}

/** Registra la valoración de una tarjeta: actualiza intervalo, guarda intento y activa producción tras 2 aciertos. */
export async function gradeReview(db: DB, itemId: string, grade: Grade, now = new Date()): Promise<ReviewItem> {
  const settings = await getSettings(db, now)
  const item = await db.get('reviews', itemId)
  if (!item) throw new Error(`Tarjeta inexistente: ${itemId}`)
  const next = applyGrade(item, grade, now, settings.timezone)
  const attempt: Attempt = {
    id: `review:${itemId}:${now.getTime()}`,
    userId: item.userId,
    taskId: `review:${localDateKey(now, settings.timezone)}`,
    exerciseId: itemId,
    kind: 'review',
    response: String(grade),
    score: grade >= 1 ? 1 : 0,
    skill: 'vocab',
    tags: [item.mode],
    duration: 0,
    run: 0,
    createdAt: now.toISOString(),
  }
  const tx = db.transaction(['reviews', 'attempts'], 'readwrite')
  await tx.objectStore('reviews').put(next)
  await tx.objectStore('attempts').put(attempt)
  if (item.mode === 'rec' && next.repetitions >= 2) {
    const pid = `${item.wordId}#prod`
    if (!(await tx.objectStore('reviews').get(pid))) {
      const tomorrow = localToUtc(addDays(localDateKey(now, settings.timezone), 1), 6, 0, settings.timezone)
      await tx.objectStore('reviews').put(newReviewItem(pid, item.wordId, 'prod', item.userId, tomorrow))
    }
  }
  await tx.done
  return next
}

export async function saveWord(db: DB, w: { wordId?: string; it: string; es: string }, now = new Date()): Promise<SavedWord> {
  const id = w.wordId ? `saved:${w.wordId}` : `saved:${w.it.toLowerCase()}`
  const existing = await db.get('savedWords', id)
  if (existing) return existing
  const rec: SavedWord = { id, wordId: w.wordId, it: w.it, es: w.es, createdAt: now.toISOString() }
  await db.put('savedWords', rec)
  return rec
}

export async function getActiveSession(db: DB): Promise<ActiveSession | undefined> {
  return db.get('session', 'active')
}
export async function setActiveSession(db: DB, s: ActiveSession | null): Promise<void> {
  if (s) await db.put('session', s, 'active')
  else await db.delete('session', 'active')
}

export async function nextTaskFor(db: DB, now = new Date()): Promise<Task | null> {
  const settings = await getSettings(db, now)
  const tasks = await db.getAll('tasks')
  return nextTask(tasks, localDateKey(now, settings.timezone))
}

export function wordsOf(task: Task): Word[] {
  const lesson = getLesson(task.curriculumDay)
  if (!lesson) return []
  return lesson.words.slice(0, task.wordCount ?? lesson.words.length)
}
