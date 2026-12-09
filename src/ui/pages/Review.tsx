import { useState } from 'react'
import { dueCountOf, vocabStats } from '../../lib/stats'
import { useApp } from '../../state/AppState'
import { CardsStep } from '../player/CardsStep'

export function Review() {
  const { reviews, now, refresh } = useApp()
  const [running, setRunning] = useState(false)
  const [finished, setFinished] = useState<number | null>(null)
  const due = dueCountOf(reviews, now)
  const v = vocabStats(reviews)
  const nextDue = reviews.filter((r) => new Date(r.dueAt) > now).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0]

  if (running) {
    return (
      <div className="stack">
        <h1>Repaso</h1>
        <CardsStep
          onDone={async (n) => {
            setRunning(false)
            setFinished(n)
            await refresh()
          }}
        />
      </div>
    )
  }
  return (
    <div className="stack">
      <h1>Repaso</h1>
      {finished !== null && (
        <p className="note" role="status">
          Repaso terminado: {finished} {finished === 1 ? 'tarjeta valorada' : 'tarjetas valoradas'}.
        </p>
      )}
      <section className="card">
        {reviews.length === 0 ? (
          <>
            <h2>Aún no tienes tarjetas</h2>
            <p>Las palabras entran en el repaso al completar la tarea de vocabulario de cada día.</p>
          </>
        ) : due > 0 ? (
          <>
            <h2>
              {due} {due === 1 ? 'tarjeta vencida' : 'tarjetas vencidas'}
            </h2>
            <button type="button" className="btn primary block big" onClick={() => setRunning(true)}>
              Empezar repaso
            </button>
          </>
        ) : (
          <>
            <h2>Todo al día</h2>
            <p>{nextDue ? `La próxima tarjeta vence el ${new Date(nextDue.dueAt).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}.` : ''}</p>
          </>
        )}
      </section>
      <section className="card">
        <h2>Tu vocabulario</h2>
        <dl className="stats">
          <div>
            <dt>Expuestas</dt>
            <dd>{v.exposed}</dd>
          </div>
          <div>
            <dt>Reconocidas (dominio)</dt>
            <dd>{v.recMastered}</dd>
          </div>
          <div>
            <dt>En producción</dt>
            <dd>{v.prodActive}</dd>
          </div>
          <div>
            <dt>Producidas (dominio)</dt>
            <dd>{v.prodMastered}</dd>
          </div>
        </dl>
        <p className="muted">«Dominio» exige al menos tres recuperaciones correctas en días distintos. Estar expuesto a una palabra no cuenta como dominarla.</p>
      </section>
    </div>
  )
}
