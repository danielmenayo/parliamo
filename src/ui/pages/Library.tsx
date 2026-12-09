import { useState } from 'react'
import { LESSONS } from '../../content'
import { useApp } from '../../state/AppState'
import { AudioButtons } from '../player/Audio'

const TABS = ['Gramática', 'Vocabulario', 'Historias', 'Escucha', 'Diálogos'] as const
type Tab = (typeof TABS)[number]

export function Library() {
  const [tab, setTab] = useState<Tab>('Gramática')
  const { saved, tasks } = useApp()
  const doneUnseen = new Set(tasks.filter((t) => t.type === 'reading_unseen' && t.status === 'done').map((t) => t.curriculumDay))
  return (
    <div className="stack">
      <h1>Biblioteca</h1>
      <p className="muted">Consulta libre: puedes mirar cualquier material publicado cuando quieras. Las lecturas de evaluación solo aparecen después de hacerlas.</p>
      <div className="tabs" role="tablist" aria-label="Secciones de la biblioteca">
        {TABS.map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'Gramática' &&
        LESSONS.map((l) => (
          <details key={l.id} className="card">
            <summary>
              <strong>Día {l.day}:</strong> {l.explanation.title}
            </summary>
            {l.explanation.body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            <ul className="examples">
              {l.explanation.examples.map((x, i) => (
                <li key={i}>
                  <span lang="it">{x.it}</span> <span className="muted">— {x.es}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}

      {tab === 'Vocabulario' && (
        <>
          {saved.length > 0 && (
            <section className="card">
              <h2>Palabras guardadas ({saved.length})</h2>
              <ul className="plain">
                {saved.map((w) => (
                  <li key={w.id}>
                    <span lang="it">{w.it}</span> — {w.es}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {LESSONS.map((l) => (
            <details key={l.id} className="card">
              <summary>
                <strong>Día {l.day}:</strong> {l.words.length} palabras
              </summary>
              <ul className="plain">
                {l.words.map((w) => (
                  <li key={w.id}>
                    <span lang="it">
                      {w.article ? (w.article === "l'" ? "l'" : `${w.article} `) : ''}
                      {w.lemma}
                    </span>{' '}
                    — {w.es}
                    <br />
                    <small className="muted" lang="it">
                      {w.example}
                    </small>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </>
      )}

      {tab === 'Historias' &&
        LESSONS.flatMap((l) => l.readings.filter((r) => r.kind === 'guided' || (r.kind === 'unseen' && doneUnseen.has(l.day)))).map((r) => (
          <details key={r.id} className="card">
            <summary>{r.title}</summary>
            <p className="readtext" lang="it">
              {r.text}
            </p>
            <AudioButtons text={r.text} />
            <details>
              <summary>Ver traducción y glosario</summary>
              <p className="translation">{r.translation}</p>
              <ul className="plain">
                {r.glossary.map((g) => (
                  <li key={g.it}>
                    <span lang="it">{g.it}</span> = {g.es}
                  </li>
                ))}
              </ul>
            </details>
          </details>
        ))}

      {tab === 'Escucha' &&
        LESSONS.flatMap((l) => [
          ...l.readings.filter((r) => r.kind === 'guided').map((r) => ({ key: r.id, label: r.title, text: r.text })),
          ...l.oral.map((o, i) => ({ key: `${l.id}.o${i}`, label: `Frase ${l.day}.${i + 1}`, text: o.it })),
        ]).map((a) => (
          <article key={a.key} className="card">
            <h2>{a.label}</h2>
            <p lang="it" className="readtext small">
              {a.text}
            </p>
            <AudioButtons text={a.text} />
          </article>
        ))}

      {tab === 'Diálogos' && (
        <section className="card">
          <h2>Sin diálogos todavía</h2>
          <p>Los diálogos ramificados se publican en la fase 4 del desarrollo. No hay ninguno activo en esta versión.</p>
        </section>
      )}
    </div>
  )
}
