import { Check, Lightbulb, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { gradeExercise } from '../../lib/grade'
import { shuffleSeeded } from '../../content/schema'
import type { Exercise } from '../../types'
import { AudioButtons, useItalianVoice } from './Audio'

interface Props {
  exercise: Exercise
  initialResponse?: string
  onSubmit: (response: string, correct: boolean, score: number) => void | Promise<void>
  onContinue: () => void
  isLast?: boolean
}

export function ExerciseView({ exercise: ex, initialResponse, onSubmit, onContinue, isLast }: Props) {
  const [text, setText] = useState('')
  const [choice, setChoice] = useState<number | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [pairs, setPairs] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(initialResponse !== undefined)
  const [response, setResponse] = useState<string | undefined>(initialResponse)
  const [hint, setHint] = useState(false)
  const voice = useItalianVoice()

  const result = submitted && response !== undefined ? gradeExercise(ex, response) : null
  const rightOptions = useMemo(() => shuffleSeeded((ex.pairs ?? []).map((p) => p[1]), ex.id + 'r'), [ex])

  const current = (): string | null => {
    switch (ex.type) {
      case 'mcq':
      case 'error':
        return choice === null ? null : String(choice)
      case 'order':
        return picked.length === 0 ? null : picked.map((p) => ex.tokens![Number(p.slice(1))]).join(' ')
      case 'match':
        return Object.keys(pairs).length === (ex.pairs?.length ?? 0) ? JSON.stringify(pairs) : null
      default:
        return text.trim() === '' ? null : text
    }
  }
  const resp = current()

  const submit = async () => {
    if (submitted || resp === null) return // bloquea el doble envío
    setSubmitted(true)
    setResponse(resp)
    const g = gradeExercise(ex, resp)
    await onSubmit(resp, g.correct, g.score)
  }

  const typed = ex.type === 'cloze' || ex.type === 'translate' || ex.type === 'conjugate' || ex.type === 'dictation'
  const hintText = typed ? `Empieza por «${String(ex.answer).charAt(0)}» · ${String(ex.answer).replace(/\s+/g, ' ').length} caracteres` : ''
  const remaining = (ex.tokens ?? []).map((t, i) => ({ t, i })).filter(({ i }) => !picked.includes(`#${i}`))

  return (
    <section className="card exercise" aria-live="polite">
      <p className="label">{labelFor(ex.type)}</p>
      <h2 className="prompt">{ex.prompt}</h2>

      {ex.type === 'dictation' && (
        <div className="stack">
          {voice ? (
            <AudioButtons text={ex.text ?? ''} />
          ) : (
            <p className="note" role="status">
              Sin voz italiana en este dispositivo: copia la frase escrita para practicar la ortografía.
              <br />
              <strong lang="it">{ex.text}</strong>
            </p>
          )}
        </div>
      )}

      {ex.type === 'cloze' && ex.text && (
        <p className="sentence" lang="it">
          {ex.text}
        </p>
      )}

      {(ex.type === 'mcq' || ex.type === 'error') && (
        <fieldset className="options" disabled={submitted}>
          <legend className="sr-only">Opciones</legend>
          {ex.options?.map((o, i) => {
            const state = result ? (i === Number(ex.answer) ? 'right' : String(i) === response ? 'wrong' : '') : ''
            return (
              <label key={i} className={`option ${choice === i || response === String(i) ? 'selected' : ''} ${state}`}>
                <input type="radio" name={ex.id} checked={choice === i || response === String(i)} onChange={() => setChoice(i)} />
                <span>{o}</span>
                {state === 'right' && <Check size={18} aria-label="correcta" />}
                {state === 'wrong' && <X size={18} aria-label="tu respuesta, incorrecta" />}
              </label>
            )
          })}
        </fieldset>
      )}

      {typed && (
        <div className="stack">
          <label className="sr-only" htmlFor={`in-${ex.id}`}>
            Tu respuesta
          </label>
          <input
            id={`in-${ex.id}`}
            className="input"
            value={submitted ? (response ?? '') : text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void submit()}
            disabled={submitted}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            lang={ex.prompt.toLowerCase().includes('en español') ? 'es' : 'it'}
            placeholder="Escribe tu respuesta"
          />
          {!submitted && hintText && (
            <button type="button" className="btn ghost small" onClick={() => setHint(true)} aria-expanded={hint}>
              <Lightbulb size={16} aria-hidden /> Pista
            </button>
          )}
          {hint && !submitted && <p className="note">{hintText}</p>}
        </div>
      )}

      {ex.type === 'order' && (
        <div className="stack">
          <p className="sentence" lang="it" aria-label="Tu frase" style={{ minHeight: 48 }}>
            {picked.map((p) => ex.tokens![Number(p.slice(1))]).join(' ') || '…'}
          </p>
          {!submitted && (
            <div className="chips" role="group" aria-label="Palabras disponibles">
              {remaining.map(({ t, i }) => (
                <button key={i} type="button" className="chip" onClick={() => setPicked([...picked, `#${i}`])}>
                  {t}
                </button>
              ))}
              {picked.length > 0 && (
                <button type="button" className="chip ghost" onClick={() => setPicked(picked.slice(0, -1))}>
                  Deshacer
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {ex.type === 'match' && (
        <div className="stack">
          {ex.pairs?.map(([l]) => (
            <div className="matchrow" key={l}>
              <span lang="it" className="matchleft">
                {l}
              </span>
              <label className="sr-only" htmlFor={`m-${ex.id}-${l}`}>
                Significado de {l}
              </label>
              <select
                id={`m-${ex.id}-${l}`}
                className="input"
                disabled={submitted}
                value={submitted ? (JSON.parse(response ?? '{}')[l] ?? '') : (pairs[l] ?? '')}
                onChange={(e) => setPairs({ ...pairs, [l]: e.target.value })}
              >
                <option value="">Elige…</option>
                {rightOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {!submitted && (
        <button type="button" className="btn primary block" onClick={() => void submit()} disabled={resp === null}>
          Comprobar
        </button>
      )}

      {result && (
        <div className={`feedback ${result.correct ? 'ok' : 'ko'}`} role="status">
          <p className="feedback-title">
            {result.correct ? <Check size={20} aria-hidden /> : <X size={20} aria-hidden />}
            {result.correct ? ' Correcto' : result.score > 0 ? ' Parcialmente correcto' : ' Incorrecto'}
          </p>
          {!result.correct && (
            <p>
              Respuesta correcta: <strong lang={ex.type === 'translate' && /español/i.test(ex.prompt) ? 'es' : 'it'}>{result.expected}</strong>
            </p>
          )}
          <p>{ex.explanation}</p>
          <button type="button" className="btn primary block" onClick={onContinue} autoFocus>
            {isLast ? 'Terminar' : 'Continuar'}
          </button>
        </div>
      )}
    </section>
  )
}

function labelFor(t: Exercise['type']): string {
  return (
    {
      mcq: 'Opción múltiple',
      cloze: 'Completa el hueco',
      translate: 'Traducción',
      order: 'Ordena la frase',
      match: 'Relaciona',
      conjugate: 'Conjugación',
      dictation: 'Dictado',
      error: 'Detecta el error',
    } as const
  )[t]
}
