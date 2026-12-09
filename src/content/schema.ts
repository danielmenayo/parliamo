// Forma "cruda" de los JSON de contenido (compacta, pensada para redactar a mano)
// y su normalización al modelo tipado de ../types.
import type { Exercise, Explanation, Lesson, Question, Reading, Skill, Word } from '../types'

type RawWord = [string, string, string, string, string?, string?]
type RawQuestion = [string, string[], number, Skill, string]

export interface RawReading {
  id: string
  title: string
  kind: Reading['kind']
  text: string
  translation: string
  glossary: [string, string][]
  questions: RawQuestion[]
}

export interface RawLesson {
  id: string
  day: number
  title: string
  objective: string
  prerequisites: string[]
  minutes: number
  words: RawWord[]
  explanation: Explanation
  readings: RawReading[]
  retryReading: RawReading
  oral: { it: string; es: string }[]
  exercises: Partial<Exercise>[]
  reinforcement: Partial<Exercise>[]
}

export interface RawDiagnostic {
  id: string
  title: string
  readings: RawReading[]
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** Mezcla determinista (la clave correcta no queda siempre en la primera posición). */
function seededShuffle<T>(arr: T[], seed: string): T[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  const rnd = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function shuffleSeeded<T>(arr: T[], seed: string): T[] {
  return seededShuffle(arr, seed)
}

function mapQuestion(rq: RawQuestion, id: string): Question {
  const [prompt, options, answer, skill, explanation] = rq
  const correct = options[answer]
  const shuffled = seededShuffle(options, id)
  return { id, prompt, options: shuffled, answer: shuffled.indexOf(correct), skill, explanation }
}

export function normalizeReading(r: RawReading): Reading {
  return {
    id: r.id,
    title: r.title,
    kind: r.kind,
    text: r.text,
    translation: r.translation,
    glossary: r.glossary.map(([it, es]) => ({ it, es })),
    questions: r.questions.map((q, i) => mapQuestion(q, `${r.id}.q${i + 1}`)),
  }
}

function mapExercise(e: Partial<Exercise>, id: string): Exercise {
  const ex = { difficulty: 1, tags: [], ...e, id } as Exercise
  if ((ex.type === 'mcq' || ex.type === 'error') && ex.options) {
    const correct = ex.options[Number(ex.answer)]
    ex.options = seededShuffle(ex.options, id)
    ex.answer = ex.options.indexOf(correct)
  }
  if (ex.type === 'order' && ex.tokens) ex.tokens = seededShuffle(ex.tokens, id)
  return ex
}

export function normalizeLesson(raw: RawLesson): Lesson {
  const words: Word[] = raw.words.map(([lemma, es, example, exampleEs, article, gender]) => ({
    id: `${raw.id}.w.${slug(lemma)}`,
    lemma,
    es,
    example,
    exampleEs,
    ...(article ? { article } : {}),
    ...(gender ? { gender: gender as Word['gender'] } : {}),
  }))
  return {
    id: raw.id,
    day: raw.day,
    title: raw.title,
    objective: raw.objective,
    prerequisites: raw.prerequisites,
    minutes: raw.minutes,
    words,
    explanation: raw.explanation,
    readings: raw.readings.map(normalizeReading),
    retryReading: normalizeReading(raw.retryReading),
    oral: raw.oral ?? [],
    exercises: raw.exercises.map((e, i) => mapExercise(e, `${raw.id}.x${String(i + 1).padStart(2, '0')}`)),
    reinforcement: raw.reinforcement.map((e, i) => mapExercise(e, `${raw.id}.f${String(i + 1).padStart(2, '0')}`)),
  }
}
