import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getLesson } from '../../content'
import { attemptsForRun, completeTask, getActiveSession, recordAttempt, setActiveSession } from '../../lib/engine'
import { isUnlocked, nextTask } from '../../lib/planner'
import { useApp } from '../../state/AppState'
import type { Attempt, Question, Task } from '../../types'
import { go, Link } from '../router'
import { AudioButtons } from './Audio'
import { CardsStep } from './CardsStep'
import { ExerciseView } from './ExerciseView'
import { OralStep } from './OralStep'
import { Quiz } from './Quiz'
import { Reader } from './Reader'
import { buildSteps, isExamTask, taskGoal, taskTitle, type Step } from './steps'

const TAG_ES: Record<string, string> = { global: 'idea global', detail: 'detalles', inference: 'inferencia', rec: 'reconocimiento', prod: 'producción' }

/** Montar con key={taskId}. La tarea se «congela» al abrirla para que el resumen no desaparezca al actualizarse el estado. */
export function TaskPlayer({ taskId }: { taskId: string }) {
  const app = useApp()
  const [frozen] = useState(() => {
    const t = app.tasks.find((x) => x.id === taskId)
    return t ? { task: t, locked: t.status === 'pending' && !isUnlocked(t, app.tasks) } : null
  })
  if (!frozen) {
    return (
      <section className="card">
        <h1>Tarea no encontrada</h1>
        <Link to="/" className="btn primary">
          Volver al inicio
        </Link>
      </section>
    )
  }
  if (frozen.locked) {
    const n = nextTask(app.tasks, app.today)
    return (
      <section className="card">
        <h1>Esta tarea aún está bloqueada</h1>
        <p>Primero hay que completar sus prerrequisitos (por ejemplo, un refuerzo tras una evaluación por debajo del 80 %).</p>
        {n && n.id !== taskId ? (
          <Link to={`/tarea/${encodeURIComponent(n.id)}`} className="btn primary">
            Ir a la siguiente tarea
          </Link>
        ) : (
          <Link to="/" className="btn primary">
            Volver al inicio
          </Link>
        )}
      </section>
    )
  }
  return <Player task={frozen.task} />
}

function Player({ task }: { task: Task }) {
  const { db, refresh } = useApp()
  const lesson = getLesson(task.curriculumDay)
  const steps = useMemo(() => buildSteps(task, lesson), [task, lesson])
  const [idx, setIdx] = useState<number | null>(null)
  const [runAttempts, setRunAttempts] = useState<Attempt[]>([])
  const [outcome, setOutcome] = useState<{ passed: boolean; score: number; total: number; reinforce: boolean } | null>(null)
  const finalizing = useRef(false)

  // Restaurar sesión sin duplicar puntuación: los intentos ya guardados se reutilizan.
  useEffect(() => {
    void (async () => {
      const [sess, att] = await Promise.all([getActiveSession(db), attemptsForRun(db, task.id, task.run)])
      setRunAttempts(att)
      const restored = sess && sess.taskId === task.id && sess.run === task.run ? Math.min(sess.index, steps.length - 1) : 0
      setIdx(task.status === 'done' ? steps.length - 1 : restored)
    })()
  }, [db, task.id, task.run, task.status, steps.length])

  const goTo = useCallback(
    async (i: number) => {
      setIdx(i)
      await setActiveSession(db, { taskId: task.id, run: task.run, index: i, answered: [], startedAt: new Date().toISOString() })
    },
    [db, task.id, task.run],
  )

  const save = useCallback(
    async (a: Omit<Attempt, 'id' | 'userId' | 'taskId' | 'run' | 'createdAt'> & { key: string }) => {
      const full: Attempt = {
        ...a,
        id: `${task.id}:r${task.run}:${a.key}`,
        userId: task.userId,
        taskId: task.id,
        run: task.run,
        createdAt: new Date().toISOString(),
      }
      await recordAttempt(db, full)
      setRunAttempts((prev) => (prev.some((p) => p.id === full.id) ? prev : [...prev, full]))
    },
    [db, task.id, task.run, task.userId],
  )

  const finish = useCallback(async () => {
    if (finalizing.current) return
    finalizing.current = true
    const att = await attemptsForRun(db, task.id, task.run)
    const scoring = isExamTask(task) ? att.filter((a) => a.kind === 'question') : att.filter((a) => a.skill !== 'speaking')
    const score = scoring.reduce((s, a) => s + a.score, 0)
    let total = scoring.length
    if (isExamTask(task)) total = steps.reduce((n, s) => n + (s.k === 'quiz' ? s.reading.questions.length : 0), 0)
    const res = await completeTask(db, task.id, score, total, new Date())
    await setActiveSession(db, null)
    setOutcome({ passed: res.passed, score, total, reinforce: !!res.reinforceTask })
    await refresh()
  }, [db, task, steps, refresh])

  if (idx === null) return <div className="skeleton" style={{ height: 200 }} />
  const step = steps[idx]
  const advance = () => void goTo(Math.min(idx + 1, steps.length - 1))
  const last = idx === steps.length - 1
  const answeredQuestions: Record<string, number> = {}
  for (const a of runAttempts) if (a.kind === 'question') answeredQuestions[a.exerciseId] = Number(a.response)

  return (
    <div className="player">
      <div className="player-head">
        <Link to="/" className="btn ghost small" aria-label="Salir y volver al inicio (tu progreso se conserva)">
          <ArrowLeft size={18} aria-hidden /> Salir
        </Link>
        <div className="player-title">
          <strong>{taskTitle(task, lesson)}</strong>
          <span className="muted"> · ~{task.estimatedMinutes} min</span>
        </div>
      </div>
      <div className="progressbar" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={idx + 1} aria-label="Progreso de la sesión">
        <span style={{ width: `${((idx + 1) / steps.length) * 100}%` }} />
      </div>

      <StepView
        step={step}
        task={task}
        lessonTitle={lesson?.title}
        onNext={advance}
        isLast={last}
        save={save}
        answeredQuestions={answeredQuestions}
        runAttempts={runAttempts}
        outcome={outcome}
        finish={finish}
        done={task.status === 'done'}
      />
    </div>
  )
}

interface SVProps {
  step: Step
  task: Task
  lessonTitle?: string
  onNext: () => void
  isLast: boolean
  save: (a: Omit<Attempt, 'id' | 'userId' | 'taskId' | 'run' | 'createdAt'> & { key: string }) => Promise<void>
  answeredQuestions: Record<string, number>
  runAttempts: Attempt[]
  outcome: { passed: boolean; score: number; total: number; reinforce: boolean } | null
  finish: () => Promise<void>
  done: boolean
}

function StepView({ step, task, onNext, isLast, save, answeredQuestions, runAttempts, outcome, finish, done }: SVProps) {
  const lesson = getLesson(task.curriculumDay)
  const exStart = useRef(Date.now())
  useEffect(() => {
    exStart.current = Date.now()
  }, [step])

  switch (step.k) {
    case 'words':
      return (
        <section className="stack">
          <article className="card">
            <p className="label">Palabras nuevas · {step.words.length}</p>
            <p className="note">Primero conócelas en contexto. Después las practicarás y pasarán a tus repasos.</p>
          </article>
          {step.words.map((w) => (
            <article key={w.id} className="card word">
              <div className="row between">
                <p className="bigword" lang="it">
                  {w.article ? (w.article === "l'" ? "l'" : `${w.article} `) : ''}
                  {w.lemma}
                </p>
                <AudioButtons text={w.lemma} compact />
              </div>
              <p>
                {w.es}
                {w.gender ? <span className="muted"> · {w.gender === 'm' ? 'masculino' : w.gender === 'f' ? 'femenino' : 'm/f'}</span> : null}
              </p>
              <p lang="it">{w.example}</p>
              <p className="translation">{w.exampleEs}</p>
            </article>
          ))}
          <button type="button" className="btn primary block" onClick={onNext}>
            Empezar a practicar
          </button>
        </section>
      )
    case 'explain': {
      const e = lesson?.explanation
      if (!e) return null
      return (
        <section className="stack">
          <article className="card">
            <p className="label">Explicación</p>
            <h2>{e.title}</h2>
            {e.body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </article>
          <article className="card">
            <p className="label">Ejemplos</p>
            <ul className="examples">
              {e.examples.map((x, i) => (
                <li key={i}>
                  <span lang="it">{x.it}</span> <span className="muted">— {x.es}</span>
                </li>
              ))}
            </ul>
          </article>
          <button type="button" className="btn primary block" onClick={onNext}>
            Practicar
          </button>
        </section>
      )
    }
    case 'read':
      return (
        <section className="stack">
          <Reader reading={step.reading} help={step.help} />
          <button type="button" className="btn primary block" onClick={onNext}>
            {step.help ? 'Responder preguntas' : step.reading.kind === 'diagnostic' || step.reading.kind === 'unseen' || step.reading.kind === 'retry' ? 'Ya lo he leído · Preguntas' : 'Ya lo he leído · Ver con glosario'}
          </button>
        </section>
      )
    case 'quiz':
      return (
        <Quiz
          key={step.reading.id}
          reading={step.reading}
          exam={step.exam}
          answered={answeredQuestions}
          showText={!step.exam}
          onAnswer={async (q: Question, chosen, ms) => {
            await save({
              key: q.id,
              exerciseId: q.id,
              kind: 'question',
              response: String(chosen),
              score: chosen === q.answer ? 1 : 0,
              skill: q.skill,
              tags: [q.skill],
              duration: Math.round(ms / 1000),
            })
          }}
          onDone={onNext}
        />
      )
    case 'ex': {
      const prior = runAttempts.find((a) => a.exerciseId === step.ex.id)
      return (
        <ExerciseView
          key={step.ex.id}
          exercise={step.ex}
          initialResponse={prior?.response}
          isLast={false}
          onSubmit={async (response, _ok, score) => {
            await save({
              key: step.ex.id,
              exerciseId: step.ex.id,
              kind: 'exercise',
              response,
              score,
              skill: step.ex.block === 'vocab' ? 'vocab' : step.ex.block === 'grammar' ? 'grammar' : step.ex.block === 'listen' ? 'listening' : 'practice',
              tags: step.ex.tags,
              duration: Math.round((Date.now() - exStart.current) / 1000),
            })
          }}
          onContinue={onNext}
        />
      )
    }
    case 'cards':
      return <CardsStep onDone={onNext} />
    case 'oral':
      return (
        <OralStep
          items={lesson?.oral ?? []}
          onRate={async (i, r) =>
            save({ key: `oral${i}`, exerciseId: `${lesson?.id}.oral${i + 1}`, kind: 'exercise', response: r, score: r === 'bien' ? 1 : r === 'regular' ? 0.5 : 0, skill: 'speaking', tags: ['oral'], duration: 0 })
          }
          onDone={onNext}
        />
      )
    case 'examReview':
      return (
        <section className="stack">
          <article className="card">
            <p className="label">Resultados de la prueba</p>
            {step.readings.map((r) => {
              const right = r.questions.filter((q) => answeredQuestions[q.id] === q.answer).length
              return (
                <div key={r.id} className="stack">
                  <h2>
                    {r.title}: {right} de {r.questions.length}
                  </h2>
                  <ul className="review-list">
                    {r.questions.map((q) => {
                      const mine = answeredQuestions[q.id]
                      const ok = mine === q.answer
                      return (
                        <li key={q.id}>
                          <p>
                            <strong>{ok ? '✔' : '✘'} {q.prompt}</strong>
                          </p>
                          {!ok && (
                            <p>
                              Tu respuesta: {mine !== undefined ? q.options[mine] : '—'}. Correcta: <strong>{q.options[q.answer]}</strong>
                            </p>
                          )}
                          <p className="muted">{q.explanation}</p>
                        </li>
                      )
                    })}
                  </ul>
                  <details>
                    <summary>Texto, traducción y glosario</summary>
                    <p lang="it">{r.text}</p>
                    <p className="translation">{r.translation}</p>
                    {r.glossary.length > 0 && (
                      <ul>
                        {r.glossary.map((g) => (
                          <li key={g.it}>
                            <span lang="it">{g.it}</span> = {g.es}
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                </div>
              )
            })}
          </article>
          <button type="button" className="btn primary block" onClick={onNext}>
            Continuar
          </button>
        </section>
      )
    case 'summary':
      return <Summary task={task} runAttempts={runAttempts} outcome={outcome} finish={finish} done={done} />
  }
  void isLast
}

function Summary({ task, runAttempts, outcome, finish, done }: Pick<SVProps, 'task' | 'runAttempts' | 'outcome' | 'finish' | 'done'>) {
  const { tasks, today } = useApp()
  const started = useRef(false)
  useEffect(() => {
    if (!done && !started.current) {
      started.current = true
      void finish()
    }
  }, [done, finish])

  const nxt = nextTask(tasks, today)
  const wrongTags = Array.from(new Set(runAttempts.filter((a) => a.score < 1 && a.skill !== 'speaking').flatMap((a) => a.tags)))
  const shown = outcome ?? (task.result ? { passed: task.result.passed, score: task.result.score, total: task.result.total, reinforce: !!task.needsReinforcement } : null)

  if (!shown) return <div className="skeleton" style={{ height: 160 }} aria-busy="true" />
  const pct = shown.total ? Math.round((shown.score / shown.total) * 100) : 0
  const exam = isExamTask(task)
  return (
    <section className="card summary" aria-live="polite">
      <p className="label">Sesión terminada</p>
      <h2>
        {shown.score % 1 === 0 ? shown.score : shown.score.toFixed(1)} de {shown.total} aciertos ({pct} %)
      </h2>
      {task.type === 'diagnostic' && <p>Es tu punto de partida: no hay nota mínima. Lo compararás con las pruebas de los días 7, 14, 21 y 30.</p>}
      {exam && task.type === 'reading_unseen' && !shown.passed && (
        <p role="alert">
          No se alcanza el 80 % necesario. No pasa nada: se ha creado un <strong>refuerzo</strong> con ejercicios distintos y después repetirás la lectura con un texto nuevo.
        </p>
      )}
      {exam && task.type === 'reading_unseen' && shown.passed && <p>Superado el umbral del 80 %: el siguiente bloque queda desbloqueado.</p>}
      {wrongTags.length > 0 && (
        <p>
          Conceptos a reforzar: <strong>{wrongTags.map((t) => TAG_ES[t] ?? t).join(', ')}</strong>
        </p>
      )}
      {nxt ? (
        <button type="button" className="btn primary block" onClick={() => go(`/tarea/${encodeURIComponent(nxt.id)}`)}>
          Siguiente: {taskTitle(nxt, getLesson(nxt.curriculumDay))}
        </button>
      ) : (
        <p>No quedan tareas por hoy. Vuelve mañana para el siguiente día del curso.</p>
      )}
      <Link to="/" className="btn block">
        Volver al inicio
      </Link>
      <p className="muted">{taskGoal(task)}</p>
    </section>
  )
}
