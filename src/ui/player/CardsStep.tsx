import { useEffect, useRef, useState } from 'react'
import { getWord } from '../../content'
import { dueReviews, gradeReview } from '../../lib/engine'
import { useApp } from '../../state/AppState'
import type { Grade, ReviewItem } from '../../types'
import { AudioButtons } from './Audio'

const GRADES: { g: Grade; label: string; hint: string }[] = [
  { g: 0, label: 'Otra vez', hint: 'No lo recordé' },
  { g: 1, label: 'Difícil', hint: 'Con esfuerzo' },
  { g: 2, label: 'Bien', hint: 'Lo recordé' },
  { g: 3, label: 'Fácil', hint: 'Sin dudar' },
]

/** Tarjetas de repaso. Un fallo vuelve a la cola de la sesión (en la base vence a los 10 min). */
export function CardsStep({ limit = 20, onDone }: { limit?: number; onDone: (n: number) => void }) {
  const { db, refresh } = useApp()
  const [queue, setQueue] = useState<ReviewItem[] | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [count, setCount] = useState(0)
  const busy = useRef(false)

  useEffect(() => {
    void dueReviews(db, new Date()).then((d) => setQueue(d.slice(0, limit)))
  }, [db, limit])

  if (!queue) return <div className="skeleton" style={{ height: 160 }} />
  if (queue.length === 0) {
    return (
      <section className="card">
        <h2>Sin tarjetas vencidas</h2>
        <p>No tienes repasos pendientes ahora mismo. Los nuevos aparecerán cuando venzan.</p>
        <button type="button" className="btn primary block" onClick={() => onDone(count)}>
          Continuar
        </button>
      </section>
    )
  }
  const item = queue[0]
  const word = getWord(item.wordId)
  if (!word) {
    return (
      <section className="card">
        <p>Esta tarjeta ya no existe en el contenido.</p>
        <button type="button" className="btn" onClick={() => setQueue(queue.slice(1))}>
          Saltar
        </button>
      </section>
    )
  }
  const prod = item.mode === 'prod'

  const answer = async (g: Grade) => {
    if (busy.current) return
    busy.current = true
    await gradeReview(db, item.itemId, g, new Date())
    setCount((c) => c + 1)
    setRevealed(false)
    const rest = queue.slice(1)
    setQueue(g === 0 ? [...rest, item] : rest) // el fallo vuelve a la cola de la sesión
    busy.current = false
    if (rest.length === 0 && g !== 0) {
      await refresh()
      onDone(count + 1)
    }
  }

  return (
    <section className="card flash">
      <p className="label">
        {prod ? 'Producción' : 'Reconocimiento'} · quedan {queue.length}
      </p>
      <p className="bigword" lang={prod ? 'es' : 'it'}>
        {prod ? word.es : `${word.article && word.article !== "l'" ? word.article + ' ' : word.article === "l'" ? "l'" : ''}${word.lemma}`}
      </p>
      {!prod && <AudioButtons text={word.lemma} compact />}
      {!revealed ? (
        <button type="button" className="btn primary block" onClick={() => setRevealed(true)}>
          Mostrar respuesta
        </button>
      ) : (
        <>
          <div className="answerbox">
            <p className="bigword" lang={prod ? 'it' : 'es'}>
              {prod ? word.lemma : word.es}
            </p>
            <p lang="it">{word.example}</p>
            <p className="translation">{word.exampleEs}</p>
          </div>
          <div className="grades" role="group" aria-label="¿Cómo lo recordaste?">
            {GRADES.map(({ g, label, hint }) => (
              <button key={g} type="button" className={`btn grade g${g}`} onClick={() => void answer(g)}>
                <span>{label}</span>
                <small>{hint}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
