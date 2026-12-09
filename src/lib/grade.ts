import { answersEqual } from './normalize'
import type { Exercise, Question } from '../types'

export interface GradeResult {
  correct: boolean
  score: number // 0..1
  expected: string
}

/** Corrige un ejercicio de forma determinista. Sin coincidencia difusa. */
export function gradeExercise(ex: Exercise, response: string): GradeResult {
  switch (ex.type) {
    case 'mcq':
    case 'error': {
      const ok = String(response) === String(ex.answer)
      const expected = ex.options ? ex.options[Number(ex.answer)] : String(ex.answer)
      return { correct: ok, score: ok ? 1 : 0, expected }
    }
    case 'order': {
      const ok = answersEqual(response, String(ex.answer)) || (ex.variants ?? []).some((v) => answersEqual(response, v))
      return { correct: ok, score: ok ? 1 : 0, expected: String(ex.answer) }
    }
    case 'match': {
      const pairs = ex.pairs ?? []
      let chosen: Record<string, string> = {}
      try {
        chosen = JSON.parse(response)
      } catch {
        chosen = {}
      }
      const right = pairs.filter(([a, b]) => chosen[a] === b).length
      return {
        correct: right === pairs.length,
        score: pairs.length ? right / pairs.length : 0,
        expected: pairs.map(([a, b]) => `${a} = ${b}`).join(' · '),
      }
    }
    default: {
      const accepted = [String(ex.answer), ...(ex.variants ?? [])]
      const ok = accepted.some((a) => answersEqual(response, a))
      return { correct: ok, score: ok ? 1 : 0, expected: String(ex.answer) }
    }
  }
}

export function gradeQuestion(q: Question, chosen: number): boolean {
  return chosen === q.answer
}

export const PASS_THRESHOLD = 0.8

export function passes(score: number, total: number, threshold = PASS_THRESHOLD): boolean {
  if (total <= 0) return false
  return score / total >= threshold - 1e-9
}
