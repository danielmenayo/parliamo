import { beforeEach, describe, expect, it } from 'vitest'
import { openDb, type DB } from './db'
import { attemptsForRun, completeTask, dueReviews, ensurePlan, getSettings, gradeReview, recordAttempt, nextTaskFor } from './engine'
import { applyImport, buildExport, parseExport } from './exportImport'
import { LESSONS } from '../content'
import type { Attempt } from '../types'

let db: DB
let n = 0
beforeEach(async () => {
  db = await openDb(`test-${++n}`)
})
const t0 = new Date('2026-12-09T08:00:00Z')

describe('P01 completar tarea, recargar, intento único', () => {
  it('persiste el estado tras reabrir la base y no duplica intentos', async () => {
    await ensurePlan(db, t0)
    const task = (await db.getAll('tasks')).find((t) => t.type === 'diagnostic')!
    const att: Attempt = { id: `${task.id}:r0:q1`, userId: task.userId, taskId: task.id, exerciseId: 'q1', kind: 'question', response: '0', score: 1, tags: [], duration: 1, run: 0, createdAt: t0.toISOString() }
    expect(await recordAttempt(db, att)).toBe(true)
    expect(await recordAttempt(db, att)).toBe(false) // doble envío
    await completeTask(db, task.id, 1, 1, t0)
    await completeTask(db, task.id, 1, 1, t0) // repetido: monótono, sin efecto
    db.close()
    const reopened = await openDb(`test-${n}`)
    const t = await reopened.get('tasks', task.id)
    expect(t?.status).toBe('done')
    expect(t?.attempts).toBe(1)
    expect(await attemptsForRun(reopened, task.id, 0)).toHaveLength(1)
    reopened.close()
  })
})

describe('P05 evaluación 79 % vs 80 %', () => {
  async function unseen() {
    await ensurePlan(db, t0)
    return (await db.getAll('tasks')).find((t) => t.type === 'reading_unseen')!
  }
  it('79 % genera refuerzo y bloquea el reintento', async () => {
    const task = await unseen()
    const r = await completeTask(db, task.id, 79, 100, t0)
    expect(r.passed).toBe(false)
    expect(r.reinforceTask?.type).toBe('reinforce')
    const after = await db.get('tasks', task.id)
    expect(after?.status).toBe('pending')
    expect(after?.needsReinforcement).toBe(true)
    expect(after?.prerequisites).toContain(r.reinforceTask!.id)
  })
  it('80 % desbloquea', async () => {
    const task = await unseen()
    const r = await completeTask(db, task.id, 80, 100, t0)
    expect(r.passed).toBe(true)
    expect((await db.get('tasks', task.id))?.status).toBe('done')
  })
})

describe('P04 fallo de repaso', () => {
  it('un fallo vence en 10 minutos y no desaparece', async () => {
    await ensurePlan(db, t0)
    const lesson = LESSONS[0]
    await db.put('reviews', { itemId: `${lesson.words[0].id}#rec`, wordId: lesson.words[0].id, mode: 'rec', userId: 'u', dueAt: t0.toISOString(), intervalDays: 0, ease: 2, repetitions: 0, lapses: 0, correctDays: [], updatedAt: t0.toISOString() })
    expect(await dueReviews(db, t0)).toHaveLength(1)
    const r = await gradeReview(db, `${lesson.words[0].id}#rec`, 0, t0)
    expect(new Date(r.dueAt).getTime() - t0.getTime()).toBe(600000)
    expect(await dueReviews(db, t0)).toHaveLength(0)
    expect(await dueReviews(db, new Date(t0.getTime() + 600000))).toHaveLength(1)
  })
})

describe('plan completo del día 1 → día 2', () => {
  it('completar las cinco tareas del día 1 genera el día 2 sin duplicados', async () => {
    await ensurePlan(db, t0)
    let guard = 0
    while (guard++ < 12) {
      const t = await nextTaskFor(db, t0)
      if (!t || t.curriculumDay >= 2) break
      await completeTask(db, t.id, 5, 5, t0)
    }
    const tasks = await db.getAll('tasks')
    expect(tasks.filter((t) => t.curriculumDay === 2)).toHaveLength(5)
    expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length)
    // el vocabulario del día 1 pasó a repaso
    expect((await db.getAll('reviews')).length).toBe(LESSONS[0].words.length)
  })
})

describe('P07 importación', () => {
  it('JSON inválido no modifica los datos', async () => {
    await ensurePlan(db, t0)
    const before = await db.getAll('tasks')
    for (const bad of ['no json', '{}', JSON.stringify({ app: 'parliamo', schemaVersion: 99 }), '[1,2]']) {
      expect(parseExport(bad).ok).toBe(false)
    }
    expect(await db.getAll('tasks')).toEqual(before)
  })
  it('exporta y restaura ida y vuelta', async () => {
    await ensurePlan(db, t0)
    const s = await getSettings(db, t0)
    const file = await buildExport(db, t0)
    const parsed = parseExport(JSON.stringify(file))
    expect(parsed.ok).toBe(true)
    const db2 = await openDb(`test-restore-${n}`)
    await applyImport(db2, parsed.data!)
    expect((await getSettings(db2)).userId).toBe(s.userId)
    expect((await db2.getAll('tasks')).length).toBe(file.tasks.length)
    db2.close()
  })
  it('rechaza archivos con tareas duplicadas o fechas dañadas', async () => {
    await ensurePlan(db, t0)
    const file = await buildExport(db, t0)
    file.tasks.push(file.tasks[0])
    expect(parseExport(JSON.stringify(file)).ok).toBe(false)
    const f2 = await buildExport(db, t0)
    f2.reviews.push({ itemId: 'x', wordId: 'x', mode: 'rec', userId: 'u', dueAt: 'basura', intervalDays: 0, ease: 2, repetitions: 0, lapses: 0, correctDays: [], updatedAt: '' })
    expect(parseExport(JSON.stringify(f2)).ok).toBe(false)
  })
})
