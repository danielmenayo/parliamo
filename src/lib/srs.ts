// Repetición espaciada: variante sencilla documentada (ver docs/DECISIONES.md).
//  0 Otra vez (fallo): vuelve a la cola de sesión y vence en 10 minutos.
//  1 Difícil: vence al día siguiente.
//  2 Bien: primer acierto 1 día; después intervalo × 2.
//  3 Fácil: primer acierto 3 días; después intervalo × 2.5.
// Intervalos enteros en días, máximo 180. Dominio = ≥3 recuperaciones correctas en días distintos.
import { addDays, localDateKey, localToUtc } from './time'
import type { Grade, ReviewItem } from '../types'

export const MAX_INTERVAL_DAYS = 180
export const FAIL_DELAY_MIN = 10
export const MASTERY_DISTINCT_DAYS = 3

export function newReviewItem(
  itemId: string,
  wordId: string,
  mode: 'rec' | 'prod',
  userId: string,
  dueAt: Date,
): ReviewItem {
  return {
    itemId,
    wordId,
    mode,
    userId,
    dueAt: dueAt.toISOString(),
    intervalDays: 0,
    ease: 2.0,
    repetitions: 0,
    lapses: 0,
    correctDays: [],
    updatedAt: dueAt.toISOString(),
  }
}

export function applyGrade(item: ReviewItem, grade: Grade, now: Date, tz?: string): ReviewItem {
  const next: ReviewItem = { ...item, correctDays: [...item.correctDays] }
  const today = localDateKey(now, tz)
  if (grade === 0) {
    next.lapses += 1
    next.repetitions = 0
    next.intervalDays = 0
    next.ease = Math.max(1.3, item.ease - 0.2)
    next.dueAt = new Date(now.getTime() + FAIL_DELAY_MIN * 60000).toISOString()
  } else {
    let interval: number
    if (grade === 1) {
      interval = 1
      next.ease = Math.max(1.3, item.ease - 0.15)
    } else if (grade === 2) {
      interval = item.repetitions === 0 ? 1 : Math.round(Math.max(1, item.intervalDays) * 2)
    } else {
      interval = item.repetitions === 0 ? 3 : Math.round(Math.max(1, item.intervalDays) * 2.5)
      next.ease = item.ease + 0.1
    }
    next.intervalDays = Math.min(MAX_INTERVAL_DAYS, Math.max(1, interval))
    next.repetitions = item.repetitions + 1
    next.dueAt = dueAtForDays(today, next.intervalDays, tz)
    if (!next.correctDays.includes(today)) next.correctDays.push(today)
  }
  next.updatedAt = now.toISOString()
  return next
}

/** Vence a primera hora (06:00 local) del día destino, para que no dependa de la hora exacta del repaso. */
function dueAtForDays(todayKey: string, days: number, tz?: string): string {
  const target = addDays(todayKey, days)
  return localToUtc(target, 6, 0, tz).toISOString()
}


export function isMastered(item: ReviewItem): boolean {
  return item.correctDays.length >= MASTERY_DISTINCT_DAYS
}

export function isDue(item: ReviewItem, now: Date): boolean {
  return new Date(item.dueAt).getTime() <= now.getTime()
}
