import { normalizeLesson, normalizeReading, type RawDiagnostic, type RawLesson } from './schema'
import { CURRICULUM, TOTAL_DAYS } from './curriculum'
import type { Lesson, Reading, Word } from '../types'
import diagRaw from './raw/diagnostic.json'
import d01 from './raw/d01.json'
import d02 from './raw/d02.json'
import d03 from './raw/d03.json'
import d04 from './raw/d04.json'
import d05 from './raw/d05.json'
import d06 from './raw/d06.json'
import d07 from './raw/d07.json'
import d08 from './raw/d08.json'
import d09 from './raw/d09.json'
import d10 from './raw/d10.json'
import d11 from './raw/d11.json'
import d12 from './raw/d12.json'
import d13 from './raw/d13.json'
import d14 from './raw/d14.json'

export { CURRICULUM, TOTAL_DAYS }

const RAW_LESSONS = [d01, d02, d03, d04, d05, d06, d07, d08, d09, d10, d11, d12, d13, d14] as unknown as RawLesson[]

export const LESSONS: Lesson[] = RAW_LESSONS.map(normalizeLesson)

export const DIAGNOSTIC: { id: string; title: string; readings: Reading[] } = (() => {
  const raw = diagRaw as unknown as RawDiagnostic
  return { id: raw.id, title: raw.title, readings: raw.readings.map(normalizeReading) }
})()

/** Días con contenido completo publicado (el resto se muestra como «próximamente»). */
export const AVAILABLE_DAYS = LESSONS.length

export function getLesson(day: number): Lesson | undefined {
  return LESSONS.find((l) => l.day === day)
}

export function allWords(): Word[] {
  return LESSONS.flatMap((l) => l.words)
}

export function getWord(id: string): Word | undefined {
  return allWords().find((w) => w.id === id)
}

export function findExercise(id: string) {
  for (const l of LESSONS) {
    const e = [...l.exercises, ...l.reinforcement].find((x) => x.id === id)
    if (e) return e
  }
  return undefined
}
