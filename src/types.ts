// ---------- Contenido ----------
export type Skill = 'global' | 'detail' | 'inference'

export interface Word {
  id: string
  lemma: string
  form?: string
  gender?: 'm' | 'f' | 'm/f'
  article?: string
  es: string
  example: string
  exampleEs: string
}

export interface Question {
  id: string
  prompt: string
  options: string[]
  answer: number
  skill: Skill
  explanation: string
}

export interface GlossaryEntry {
  it: string
  es: string
}

export interface Reading {
  id: string
  title: string
  kind: 'guided' | 'unseen' | 'retry' | 'diagnostic'
  text: string
  translation: string
  glossary: GlossaryEntry[]
  questions: Question[]
}

export type ExerciseType = 'mcq' | 'cloze' | 'translate' | 'order' | 'match' | 'conjugate' | 'dictation' | 'error'
export type Block = 'vocab' | 'grammar' | 'listen' | 'practice' | 'reinforce'

export interface Exercise {
  id: string
  type: ExerciseType
  block: Block
  prompt: string
  /** Texto en italiano que se muestra o se lee (dictado, cloze con frase…). */
  text?: string
  options?: string[]
  /** Respuesta correcta: texto (cloze/translate/conjugate/dictation), índice (mcq/error) o frase completa (order). */
  answer: string | number
  variants?: string[]
  /** order: fichas desordenadas. */
  tokens?: string[]
  /** match: pares [it, es]. */
  pairs?: [string, string][]
  hint?: string
  explanation: string
  difficulty: 1 | 2 | 3
  tags: string[]
  wordId?: string
}

export interface Explanation {
  title: string
  body: string[]
  examples: { it: string; es: string }[]
}

export interface Lesson {
  id: string
  day: number
  title: string
  objective: string
  prerequisites: string[]
  minutes: number
  words: Word[]
  explanation: Explanation
  readings: Reading[]
  retryReading: Reading
  oral: { it: string; es: string }[]
  exercises: Exercise[]
  reinforcement: Exercise[]
}

export interface CurriculumDay {
  day: number
  title: string
  objective: string
  kind: 'normal' | 'evaluation'
}

// ---------- Estado de usuario ----------
export type TaskType = 'vocab' | 'grammar' | 'reading_guided' | 'reading_unseen' | 'review' | 'reinforce' | 'diagnostic'
export type TaskStatus = 'pending' | 'done'

export interface Task {
  id: string
  userId: string
  curriculumDay: number
  slot: number
  type: TaskType
  assignedDate: string
  dueAt: string
  estimatedMinutes: number
  priority: number
  status: TaskStatus
  prerequisites: string[]
  run: number
  attempts: number
  needsReinforcement?: boolean
  wordCount?: number
  result?: { score: number; total: number; passed: boolean; completedAt: string }
  updatedAt: string
}

export type Grade = 0 | 1 | 2 | 3

export interface ReviewItem {
  itemId: string
  wordId: string
  mode: 'rec' | 'prod'
  userId: string
  dueAt: string
  intervalDays: number
  ease: number
  repetitions: number
  lapses: number
  correctDays: string[]
  updatedAt: string
}

export interface Attempt {
  id: string
  userId: string
  taskId: string
  exerciseId: string
  kind: 'exercise' | 'question' | 'review'
  response: string
  score: number
  skill?: Skill | 'vocab' | 'grammar' | 'practice' | 'listening' | 'speaking'
  tags: string[]
  duration: number
  run: number
  createdAt: string
}

export interface SavedWord {
  id: string
  wordId?: string
  it: string
  es: string
  createdAt: string
}

export interface Settings {
  userId: string
  timezone: string
  dailyMinutes: number
  reminderSlots: number[]
  remindersPaused: boolean
  quietHours: { from: number; to: number }
  theme: 'auto' | 'light' | 'dark'
  createdAt: string
  version: number
}

export interface ActiveSession {
  taskId: string
  run: number
  index: number
  /** ids de ejercicios ya respondidos en esta ejecución */
  answered: string[]
  startedAt: string
  phase?: string
}

export interface ExportFile {
  app: 'parliamo'
  schemaVersion: number
  exportedAt: string
  settings: Settings
  tasks: Task[]
  reviews: ReviewItem[]
  attempts: Attempt[]
  savedWords: SavedWord[]
}
