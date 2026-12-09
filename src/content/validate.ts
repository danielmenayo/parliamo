// Validador de contenido: IDs duplicados, referencias inexistentes, ejercicios sin clave,
// opciones duplicadas y prerrequisitos cíclicos.
import type { Exercise, Lesson, Reading } from '../types'

export interface ValidationResult {
  ok: boolean
  errors: string[]
}

export function validateContent(lessons: Lesson[], diagnostic?: { id: string; readings: Reading[] }): ValidationResult {
  const errors: string[] = []
  const ids = new Map<string, number>()
  const see = (id: string, where: string) => {
    if (!id) errors.push(`${where}: id vacío`)
    ids.set(id, (ids.get(id) ?? 0) + 1)
  }

  const validateReading = (r: Reading) => {
    see(r.id, 'lectura')
    if (!r.text.trim()) errors.push(`${r.id}: texto vacío`)
    if (!r.translation.trim()) errors.push(`${r.id}: sin traducción`)
    if (r.questions.length === 0) errors.push(`${r.id}: sin preguntas`)
    for (const q of r.questions) {
      see(q.id, 'pregunta')
      validateOptions(q.id, q.options, q.answer, errors)
    }
    const lower = r.text.toLocaleLowerCase('it-IT')
    for (const g of r.glossary) {
      if (!lower.includes(g.it.toLocaleLowerCase('it-IT').replace(/^\W+|\W+$/g, ''))) {
        errors.push(`${r.id}: glosario «${g.it}» no aparece en el texto`)
      }
    }
  }

  const validateExercise = (e: Exercise) => {
    see(e.id, 'ejercicio')
    if (e.answer === undefined || e.answer === null || e.answer === '') {
      if (e.type !== 'match') errors.push(`${e.id}: ejercicio sin clave`)
    }
    if (!e.explanation?.trim()) errors.push(`${e.id}: sin explicación`)
    if (e.type === 'mcq' || e.type === 'error') {
      if (!e.options) errors.push(`${e.id}: sin opciones`)
      else validateOptions(e.id, e.options, Number(e.answer), errors)
    }
    if (e.type === 'match') {
      if (!e.pairs || e.pairs.length < 2) errors.push(`${e.id}: match necesita ≥2 pares`)
      else {
        const left = e.pairs.map((p) => p[0])
        const right = e.pairs.map((p) => p[1])
        if (new Set(left).size !== left.length || new Set(right).size !== right.length) errors.push(`${e.id}: pares duplicados`)
      }
    }
    if (e.type === 'order') {
      const a = String(e.answer).split(/\s+/).filter(Boolean).sort().join('|')
      const t = (e.tokens ?? []).slice().sort().join('|')
      if (a !== t) errors.push(`${e.id}: las fichas no coinciden con la respuesta`)
    }
    if (e.type === 'dictation' && !e.text) errors.push(`${e.id}: dictado sin texto`)
    if (e.type === 'cloze' && !(e.text ?? '').includes('___')) errors.push(`${e.id}: cloze sin hueco ___`)
  }

  const lessonIds = new Set(lessons.map((l) => l.id))
  if (diagnostic) {
    lessonIds.add(diagnostic.id)
    diagnostic.readings.forEach(validateReading)
  }

  for (const l of lessons) {
    see(l.id, 'lección')
    const wordIds = new Set<string>()
    for (const w of l.words) {
      see(w.id, 'palabra')
      wordIds.add(w.id)
      if (!w.es || !w.example || !w.exampleEs) errors.push(`${w.id}: palabra incompleta`)
      if (w.gender && !w.article) errors.push(`${w.id}: género sin artículo`)
    }
    if (l.words.length < 15 || l.words.length > 25) errors.push(`${l.id}: ${l.words.length} palabras (se esperan 15–25)`)
    if (l.readings.filter((r) => r.kind === 'guided').length < 2) errors.push(`${l.id}: faltan 2 lecturas guiadas`)
    if (l.readings.filter((r) => r.kind === 'unseen').length < 1) errors.push(`${l.id}: falta lectura inédita`)
    if (l.exercises.length < 12) errors.push(`${l.id}: menos de 12 ejercicios`)
    if (new Set(l.exercises.map((e) => e.type)).size < 5) errors.push(`${l.id}: poca variedad de tipos de ejercicio`)
    l.readings.forEach(validateReading)
    validateReading(l.retryReading)
    l.exercises.forEach(validateExercise)
    l.reinforcement.forEach(validateExercise)
    for (const e of [...l.exercises, ...l.reinforcement]) {
      if (e.wordId && !wordIds.has(e.wordId)) errors.push(`${e.id}: wordId inexistente ${e.wordId}`)
    }
    // Separación evaluación / práctica: la lectura inédita no puede coincidir con la guiada ni con la de reintento.
    const texts = [...l.readings, l.retryReading].map((r) => r.text)
    if (new Set(texts).size !== texts.length) errors.push(`${l.id}: textos de lectura repetidos`)
    for (const p of l.prerequisites) if (!lessonIds.has(p)) errors.push(`${l.id}: prerrequisito inexistente ${p}`)
  }

  for (const [id, n] of ids) if (n > 1) errors.push(`ID duplicado: ${id} (${n} veces)`)

  const cyc = findCycle(lessons)
  if (cyc) errors.push(`prerrequisitos cíclicos: ${cyc.join(' → ')}`)
  return { ok: errors.length === 0, errors }
}

function validateOptions(id: string, options: string[], answer: number, errors: string[]) {
  if (options.length < 2) errors.push(`${id}: menos de 2 opciones`)
  if (new Set(options.map((o) => o.trim().toLocaleLowerCase())).size !== options.length) errors.push(`${id}: opciones duplicadas`)
  if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) errors.push(`${id}: clave de respuesta fuera de rango`)
}

export function findCycle(lessons: { id: string; prerequisites: string[] }[]): string[] | null {
  const graph = new Map(lessons.map((l) => [l.id, l.prerequisites]))
  const state = new Map<string, 0 | 1 | 2>()
  const stack: string[] = []
  const visit = (id: string): string[] | null => {
    if (state.get(id) === 2) return null
    if (state.get(id) === 1) return [...stack.slice(stack.indexOf(id)), id]
    state.set(id, 1)
    stack.push(id)
    for (const p of graph.get(id) ?? []) {
      if (!graph.has(p)) continue
      const c = visit(p)
      if (c) return c
    }
    stack.pop()
    state.set(id, 2)
    return null
  }
  for (const id of graph.keys()) {
    const c = visit(id)
    if (c) return c
  }
  return null
}
