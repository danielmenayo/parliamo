import { DIAGNOSTIC } from '../../content'
import { wordsOf } from '../../lib/engine'
import type { Exercise, Lesson, Reading, Task, Word } from '../../types'

export type Step =
  | { k: 'words'; words: Word[] }
  | { k: 'explain' }
  | { k: 'read'; reading: Reading; help: boolean }
  | { k: 'quiz'; reading: Reading; exam: boolean }
  | { k: 'ex'; ex: Exercise }
  | { k: 'cards' }
  | { k: 'oral' }
  | { k: 'examReview'; readings: Reading[] }
  | { k: 'summary' }

export function isExamTask(task: Task): boolean {
  return task.type === 'reading_unseen' || task.type === 'diagnostic'
}

export function buildSteps(task: Task, lesson: Lesson | undefined): Step[] {
  const ex = (block: Exercise['block']): Step[] => (lesson?.exercises ?? []).filter((e) => e.block === block).map((e) => ({ k: 'ex' as const, ex: e }))
  switch (task.type) {
    case 'diagnostic': {
      const steps: Step[] = []
      for (const r of DIAGNOSTIC.readings) steps.push({ k: 'read', reading: r, help: false }, { k: 'quiz', reading: r, exam: true })
      steps.push({ k: 'examReview', readings: DIAGNOSTIC.readings }, { k: 'summary' })
      return steps
    }
    case 'vocab':
      return [{ k: 'words', words: wordsOf(task) }, ...ex('vocab'), { k: 'summary' }]
    case 'grammar':
      return [{ k: 'explain' }, ...ex('grammar'), { k: 'summary' }]
    case 'reading_guided': {
      if (!lesson) return [{ k: 'summary' }]
      const [r1, r2] = lesson.readings.filter((r) => r.kind === 'guided')
      const steps: Step[] = [
        { k: 'read', reading: r1, help: false },
        { k: 'read', reading: r1, help: true },
        { k: 'quiz', reading: r1, exam: false },
      ]
      if (r2) steps.push({ k: 'read', reading: r2, help: true }, { k: 'quiz', reading: r2, exam: false })
      steps.push(...ex('practice'), { k: 'summary' })
      return steps
    }
    case 'reading_unseen': {
      if (!lesson) return [{ k: 'summary' }]
      const r = task.run === 0 ? lesson.readings.find((x) => x.kind === 'unseen')! : lesson.retryReading
      return [{ k: 'read', reading: r, help: false }, { k: 'quiz', reading: r, exam: true }, { k: 'examReview', readings: [r] }, { k: 'summary' }]
    }
    case 'review':
      return [{ k: 'cards' }, ...ex('listen'), { k: 'oral' }, { k: 'summary' }]
    case 'reinforce':
      return [...(lesson?.reinforcement ?? []).map((e) => ({ k: 'ex' as const, ex: e })), { k: 'summary' }]
  }
}

export function taskTitle(task: Task, lesson: Lesson | undefined): string {
  const d = lesson ? `Día ${task.curriculumDay}` : ''
  const label: Record<Task['type'], string> = {
    vocab: 'Vocabulario nuevo',
    grammar: 'Gramática',
    reading_guided: 'Lectura guiada',
    reading_unseen: 'Lectura sin ayuda (evaluación)',
    review: 'Repaso, escucha y oral',
    reinforce: 'Refuerzo',
    diagnostic: 'Diagnóstico inicial',
  }
  return task.type === 'diagnostic' ? label.diagnostic : `${d} · ${label[task.type]}`
}

export function taskGoal(task: Task): string {
  switch (task.type) {
    case 'vocab':
      return 'Conocer las palabras nuevas del día con ejemplos y practicarlas.'
    case 'grammar':
      return 'Entender la estructura del día con ejemplos y ejercicios.'
    case 'reading_guided':
      return 'Leer sin ayuda, luego con glosario, y responder preguntas.'
    case 'reading_unseen':
      return 'Leer un texto nuevo sin ayudas. Se necesita un 80 % para avanzar.'
    case 'review':
      return 'Repasar tarjetas vencidas, dictado y repetición oral.'
    case 'reinforce':
      return 'Reforzar lo que falló con ejercicios distintos antes de reintentar.'
    case 'diagnostic':
      return 'Dos textos nuevos, sin glosario ni audio. Sirve para medir tu punto de partida.'
  }
}
