import { useState } from 'react'
import type { Question, Reading } from '../../types'

interface Props {
  reading: Reading
  /** exam: sin corrección hasta el final (no se muestra la respuesta tras cada pregunta). */
  exam: boolean
  answered: Record<string, number>
  onAnswer: (q: Question, chosen: number, ms: number) => Promise<void>
  onDone: () => void
  showText?: boolean
}

export function Quiz({ reading, exam, answered, onAnswer, onDone, showText }: Props) {
  const firstOpen = reading.questions.findIndex((q) => answered[q.id] === undefined)
  const [i, setI] = useState(firstOpen === -1 ? reading.questions.length - 1 : firstOpen)
  const [choice, setChoice] = useState<number | null>(null)
  const [started, setStarted] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const q = reading.questions[i]
  const prior = answered[q.id]
  const done = prior !== undefined
  const last = i === reading.questions.length - 1

  const submit = async () => {
    if (busy || done || choice === null) return
    setBusy(true)
    await onAnswer(q, choice, Date.now() - started)
    setBusy(false)
    if (exam) next()
  }
  const next = () => {
    setChoice(null)
    setStarted(Date.now())
    if (last) onDone()
    else setI(i + 1)
  }

  const sel = done ? prior : choice
  return (
    <section className="card exercise">
      <p className="label">
        Pregunta {i + 1} de {reading.questions.length} · {exam ? 'sin ayudas' : 'comprensión'}
      </p>
      {showText && (
        <p className="readtext small" lang="it">
          {reading.text}
        </p>
      )}
      <h2 className="prompt">{q.prompt}</h2>
      <fieldset className="options" disabled={done || busy}>
        <legend className="sr-only">Opciones</legend>
        {q.options.map((o, k) => {
          const state = done && !exam ? (k === q.answer ? 'right' : k === prior ? 'wrong' : '') : ''
          return (
            <label key={k} className={`option ${sel === k ? 'selected' : ''} ${state}`}>
              <input type="radio" name={q.id} checked={sel === k} onChange={() => setChoice(k)} />
              <span>{o}</span>
            </label>
          )
        })}
      </fieldset>
      {!done && (
        <button type="button" className="btn primary block" onClick={() => void submit()} disabled={choice === null || busy}>
          {exam ? (last ? 'Enviar y terminar' : 'Siguiente') : 'Comprobar'}
        </button>
      )}
      {done && !exam && (
        <div className={`feedback ${prior === q.answer ? 'ok' : 'ko'}`} role="status">
          <p className="feedback-title">{prior === q.answer ? '✔ Correcto' : '✘ Incorrecto'}</p>
          {prior !== q.answer && (
            <p>
              Respuesta correcta: <strong>{q.options[q.answer]}</strong>
            </p>
          )}
          <p>{q.explanation}</p>
          <button type="button" className="btn primary block" onClick={next} autoFocus>
            {last ? 'Continuar' : 'Siguiente pregunta'}
          </button>
        </div>
      )}
      {done && exam && (
        <button type="button" className="btn primary block" onClick={next}>
          {last ? 'Terminar' : 'Siguiente'}
        </button>
      )}
    </section>
  )
}
