import { CURRICULUM } from '../../content'
import { dayIsComplete } from '../../lib/planner'
import { recentReviewAccuracy } from '../../lib/planner'
import { skillStats, vocabStats } from '../../lib/stats'
import { useApp } from '../../state/AppState'

export function Progress() {
  const { tasks, attempts, reviews } = useApp()
  const days = CURRICULUM.filter((c) => dayIsComplete(tasks, c.day)).length
  const stats = skillStats(attempts)
  const v = vocabStats(reviews)
  const acc = recentReviewAccuracy(attempts)
  const diag = attempts.filter((a) => a.taskId.includes('|d0|') && a.kind === 'question')
  const diagByskill = ['global', 'detail', 'inference'].map((s) => {
    const rows = diag.filter((a) => a.skill === s)
    return { s, right: rows.reduce((n, a) => n + a.score, 0), total: rows.length }
  })
  const evals = tasks.filter((t) => t.type === 'reading_unseen' && t.result)
  const empty = attempts.length === 0

  return (
    <div className="stack">
      <h1>Progreso</h1>
      <p className="muted">Solo se muestran resultados calculados con tus intentos reales. Si no hay datos, lo verás indicado.</p>
      <section className="card">
        <h2>Curso</h2>
        <p>
          <strong>{days}</strong> de 30 días completados.
        </p>
      </section>

      {empty ? (
        <section className="card">
          <h2>Sin datos todavía</h2>
          <p>Completa tu primera tarea y aquí aparecerán tus resultados por competencia.</p>
        </section>
      ) : (
        <>
          <section className="card">
            <h2>Resultados por competencia</h2>
            <ul className="skills">
              {stats.map((s) => {
                const pct = Math.round((s.right / s.total) * 100)
                return (
                  <li key={s.skill}>
                    <div className="row between">
                      <span>{s.label}</span>
                      <span>
                        {pct} % <span className="muted">({s.right % 1 ? s.right.toFixed(1) : s.right}/{s.total})</span>
                      </span>
                    </div>
                    <div className="bar" aria-hidden>
                      <span style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
          <section className="card">
            <h2>Vocabulario</h2>
            <dl className="stats">
              <div>
                <dt>Palabras expuestas</dt>
                <dd>{v.exposed}</dd>
              </div>
              <div>
                <dt>Dominadas (reconocer)</dt>
                <dd>{v.recMastered}</dd>
              </div>
              <div>
                <dt>Dominadas (producir)</dt>
                <dd>{v.prodMastered}</dd>
              </div>
              <div>
                <dt>Precisión repaso (últ. 20)</dt>
                <dd>{acc === null ? 'sin datos' : `${Math.round(acc * 100)} %`}</dd>
              </div>
            </dl>
          </section>
          {diag.length > 0 && (
            <section className="card">
              <h2>Diagnóstico inicial</h2>
              <p>
                {diag.reduce((n, a) => n + a.score, 0)} de {diag.length} aciertos. Por tipo:{' '}
                {diagByskill
                  .filter((d) => d.total)
                  .map((d) => `${d.s === 'global' ? 'global' : d.s === 'detail' ? 'detalle' : 'inferencia'} ${d.right}/${d.total}`)
                  .join(' · ')}
                .
              </p>
            </section>
          )}
          {evals.length > 0 && (
            <section className="card">
              <h2>Lecturas de evaluación</h2>
              <ul className="plain">
                {evals.map((t) => (
                  <li key={t.id}>
                    Día {t.curriculumDay}: {t.result!.score}/{t.result!.total} {t.result!.passed ? '(superada)' : '(por debajo del 80 %)'}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
