import { isMastered } from './srs'
import type { Attempt, ReviewItem } from '../types'

export function dueCountOf(reviews: ReviewItem[], now: Date): number {
  return reviews.filter((r) => new Date(r.dueAt).getTime() <= now.getTime()).length
}

export interface SkillStat {
  skill: string
  label: string
  right: number
  total: number
}

const LABELS: Record<string, string> = {
  global: 'Lectura · idea global',
  detail: 'Lectura · detalles',
  inference: 'Lectura · inferencia',
  vocab: 'Vocabulario (ejercicios)',
  grammar: 'Gramática',
  practice: 'Práctica contextual',
  listening: 'Escucha / dictado',
  speaking: 'Oral (autoevaluación)',
}

/** Resultados reales por competencia calculados solo a partir de intentos guardados. */
export function skillStats(attempts: Attempt[]): SkillStat[] {
  const map = new Map<string, { right: number; total: number }>()
  for (const a of attempts) {
    if (a.kind === 'review' || !a.skill) continue
    const m = map.get(a.skill) ?? { right: 0, total: 0 }
    m.right += a.score
    m.total += 1
    map.set(a.skill, m)
  }
  return Object.keys(LABELS)
    .filter((k) => map.has(k))
    .map((k) => ({ skill: k, label: LABELS[k], right: map.get(k)!.right, total: map.get(k)!.total }))
}

export function vocabStats(reviews: ReviewItem[]) {
  const rec = reviews.filter((r) => r.mode === 'rec')
  const prod = reviews.filter((r) => r.mode === 'prod')
  return {
    exposed: rec.length,
    recMastered: rec.filter(isMastered).length,
    prodActive: prod.length,
    prodMastered: prod.filter(isMastered).length,
  }
}
