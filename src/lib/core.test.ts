import { describe, expect, it } from 'vitest'
import { gradeExercise, passes } from './grade'
import { answersEqual, normalizeAnswer } from './normalize'
import { applyGrade, isMastered, newReviewItem } from './srs'
import { addDays, currentSlot, localDateKey, localToUtc, localParts } from './time'
import { currentCurriculumDay, nextTask, planTasks, recoveryPlan, wordCountFor, isOverdue } from './planner'
import type { Exercise, Settings, Task } from '../types'

const settings: Settings = {
  userId: 'u1', timezone: 'Europe/Madrid', dailyMinutes: 90, reminderSlots: [9, 12, 15, 18, 21],
  remindersPaused: false, quietHours: { from: 22, to: 8 }, theme: 'auto', createdAt: '2026-01-01T00:00:00Z', version: 1,
}
const plan = (now: Date, tasks: Task[], avail = 3) =>
  planTasks({ settings, now, tasks, availableDays: avail, diagnosticAvailable: true, recentAccuracy: null, wordsPerDay: () => 20 })

describe('P06 normalización', () => {
  it('normaliza espacios, mayúsculas y puntuación', () => {
    expect(normalizeAnswer('  Oggi   SONO a casa. ')).toBe('oggi sono a casa')
    expect(answersEqual("Un’amica", "un'amica")).toBe(true)
  })
  it('distingue e/è y si/sì', () => {
    expect(answersEqual('e', 'è')).toBe(false)
    expect(answersEqual('si', 'sì')).toBe(false)
    const ex = { id: 'x', type: 'conjugate', block: 'grammar', prompt: '', answer: 'è', explanation: 'e', difficulty: 1, tags: [] } as Exercise
    expect(gradeExercise(ex, 'è').correct).toBe(true)
    expect(gradeExercise(ex, 'e').correct).toBe(false)
  })
  it('acepta variantes explícitas y no usa coincidencia difusa', () => {
    const ex = { id: 'x', type: 'translate', block: 'practice', prompt: '', answer: 'Oggi lavoro', variants: ['Lavoro oggi'], explanation: 'e', difficulty: 1, tags: [] } as Exercise
    expect(gradeExercise(ex, 'lavoro oggi!').correct).toBe(true)
    expect(gradeExercise(ex, 'Oggi lavro').correct).toBe(false)
  })
})

describe('P05 umbral 80 %', () => {
  it('79 % no supera y 80 % sí', () => {
    expect(passes(79, 100)).toBe(false)
    expect(passes(80, 100)).toBe(true)
    expect(passes(4, 5)).toBe(true)
    expect(passes(3, 5)).toBe(false)
  })
})

describe('P04 repaso espaciado', () => {
  const now = new Date('2026-12-09T10:00:00Z')
  const base = newReviewItem('i1', 'w1', 'rec', 'u1', now)
  it('fallo vence en 10 minutos', () => {
    const r = applyGrade({ ...base, repetitions: 3, intervalDays: 8 }, 0, now)
    expect(new Date(r.dueAt).getTime() - now.getTime()).toBe(10 * 60000)
    expect(r.lapses).toBe(1)
    expect(r.repetitions).toBe(0)
  })
  it('difícil → mañana; bien 1 día y luego ×2; fácil 3 días y luego ×2,5', () => {
    expect(applyGrade(base, 1, now).intervalDays).toBe(1)
    const g1 = applyGrade(base, 2, now)
    expect(g1.intervalDays).toBe(1)
    expect(applyGrade(g1, 2, now).intervalDays).toBe(2)
    const e1 = applyGrade(base, 3, now)
    expect(e1.intervalDays).toBe(3)
    expect(applyGrade(e1, 3, now).intervalDays).toBe(8) // 3×2.5=7.5 → 8
  })
  it('limita a 180 días', () => {
    expect(applyGrade({ ...base, repetitions: 5, intervalDays: 150 }, 3, now).intervalDays).toBe(180)
  })
  it('dominio requiere 3 días distintos', () => {
    let it = base
    it = applyGrade(it, 2, new Date('2026-12-09T10:00:00Z'))
    it = applyGrade(it, 2, new Date('2026-12-09T20:00:00Z'))
    expect(isMastered(it)).toBe(false)
    it = applyGrade(it, 2, new Date('2026-12-10T10:00:00Z'))
    expect(isMastered(it)).toBe(false)
    it = applyGrade(it, 2, new Date('2026-12-12T10:00:00Z'))
    expect(isMastered(it)).toBe(true)
  })
})

describe('P10 cambio horario Europe/Madrid', () => {
  it('franjas locales en horario de verano e invierno', () => {
    // 29-mar-2026: salto a CEST. 25-oct-2026: vuelta a CET.
    expect(localToUtc('2026-03-28', 9).toISOString()).toBe('2026-03-28T08:00:00.000Z')
    expect(localToUtc('2026-03-29', 9).toISOString()).toBe('2026-03-29T07:00:00.000Z')
    expect(localToUtc('2026-10-24', 21).toISOString()).toBe('2026-10-24T19:00:00.000Z')
    expect(localToUtc('2026-10-25', 21).toISOString()).toBe('2026-10-25T20:00:00.000Z')
  })
  it('detecta la hora local y la franja correctamente', () => {
    const d = new Date('2026-03-29T07:00:00Z')
    expect(localParts(d).h).toBe(9)
    expect(currentSlot(d, [9, 12, 15, 18, 21])).toBe(9)
    expect(currentSlot(new Date('2026-03-29T06:59:00Z'), [9, 12, 15, 18, 21])).toBe(null)
    expect(localDateKey(new Date('2026-10-25T22:30:00Z'))).toBe('2026-10-25')
    expect(localDateKey(new Date('2026-10-25T23:30:00Z'))).toBe('2026-10-26')
  })
  it('addDays cruza el cambio de hora', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
  })
})

describe('P03 generación idempotente / P02 medianoche', () => {
  const now = new Date('2026-12-09T08:00:00Z')
  it('generar dos veces no duplica IDs', () => {
    const a = plan(now, [])
    const b = plan(now, a)
    expect(b).toHaveLength(0)
    expect(new Set(a.map((t) => t.id)).size).toBe(a.length)
    expect(a.filter((t) => t.curriculumDay === 1)).toHaveLength(5)
    expect(a.some((t) => t.type === 'diagnostic')).toBe(true)
  })
  it('las pendientes sobreviven a la medianoche y no se crean copias', () => {
    const a = plan(now, [])
    const next = new Date('2026-12-10T09:00:00Z')
    const b = plan(next, a)
    expect(b).toHaveLength(0)
    const today = localDateKey(next)
    expect(a.every((t) => isOverdue(t, today))).toBe(true)
    expect(nextTask(a, today)?.type).toBe('diagnostic')
  })
  it('el día curricular no avanza hasta completar el actual', () => {
    const a = plan(now, [])
    expect(currentCurriculumDay(a)).toBe(1)
    const done = a.map((t) => ({ ...t, status: 'done' as const, result: { score: 5, total: 5, passed: true, completedAt: now.toISOString() } }))
    expect(currentCurriculumDay(done)).toBe(2)
    const d2 = plan(now, done)
    expect(d2.filter((t) => t.curriculumDay === 2)).toHaveLength(5)
    // completado hoy → el día 2 se asigna a mañana
    expect(d2[0].assignedDate).toBe('2026-12-10')
  })
  it('no genera más allá del contenido disponible', () => {
    const a = plan(now, [], 0)
    expect(a.filter((t) => t.curriculumDay >= 1)).toHaveLength(0)
  })
  it('encadena prerrequisitos y no ofrece tareas bloqueadas', () => {
    const a = plan(now, [])
    const today = localDateKey(now)
    expect(nextTask(a, today)?.type).toBe('diagnostic')
    const withDiag = a.map((t) => (t.type === 'diagnostic' ? { ...t, status: 'done' as const } : t))
    expect(nextTask(withDiag, today)?.type).toBe('vocab')
  })
})

describe('recuperación', () => {
  it('reduce palabras nuevas con precisión < 75 % de forma gradual', () => {
    expect(wordCountFor(20, null)).toBe(20)
    expect(wordCountFor(20, 0.8)).toBe(20)
    expect(wordCountFor(20, 0.6)).toBeLessThan(20)
    expect(wordCountFor(20, 0.1)).toBe(10)
  })
  it('reparte atrasos sin eliminarlos', () => {
    const p = recoveryPlan(100, 90, '2026-12-09')
    expect(p.reduce((s, x) => s + x.minutes, 0)).toBe(100)
    expect(p[0].date).toBe('2026-12-09')
  })
})
