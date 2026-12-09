import { AlertTriangle, CalendarDays, CheckCircle2, Clock, PlayCircle } from 'lucide-react'
import { AVAILABLE_DAYS, CURRICULUM, getLesson } from '../../content'
import { currentCurriculumDay, isOverdue, nextTask, orderedPending, pendingSummary, recoveryPlan, dayIsComplete } from '../../lib/planner'
import { addDays, formatDateEs } from '../../lib/time'
import { dueCountOf } from '../../lib/stats'
import { useApp } from '../../state/AppState'
import { go, Link } from '../router'
import { taskGoal, taskTitle } from '../player/steps'
import type { Task } from '../../types'

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (h: number) => `${pad(h)}:00`

export function Home() {
  const { tasks, today, settings, reviews, now } = useApp()
  const day = currentCurriculumDay(tasks)
  const next = nextTask(tasks, today)
  const sum = pendingSummary(tasks, today)
  const due = dueCountOf(reviews, now)
  const plan = recoveryPlan(sum.overdueMinutes, settings.dailyMinutes, today)
  const todays = tasks.filter((t) => t.assignedDate === today).sort((a, b) => a.slot - b.slot || a.priority - b.priority)
  const doneToday = todays.filter((t) => t.status === 'done')
  const doneMinutes = doneToday.reduce((s, t) => s + t.estimatedMinutes, 0)
  const contentDone = day > AVAILABLE_DAYS
  const future = tasks.filter((t) => t.status === 'pending' && t.assignedDate > today).sort((a, b) => a.assignedDate.localeCompare(b.assignedDate) || a.slot - b.slot)

  // Los repasos vencidos van antes que el contenido nuevo.
  const reviewFirst = due > 0 && next && next.type !== 'review'

  return (
    <div className="home">
      <div className="col-main">
        <section className="card hero" aria-labelledby="hero-title">
          <p className="label">
            {day <= AVAILABLE_DAYS ? `Día ${Math.min(day, 30)} del reto` : 'Contenido publicado completado'} · {formatDateEs(today)}
          </p>
          {reviewFirst ? (
            <>
              <h1 id="hero-title">Repasa {due} {due === 1 ? 'tarjeta vencida' : 'tarjetas vencidas'}</h1>
              <p>Los repasos vencidos van antes que lo nuevo. Después seguirás con: {taskTitle(next!, getLesson(next!.curriculumDay))}.</p>
              <button type="button" className="btn primary block big" onClick={() => go('/repaso')}>
                <PlayCircle size={22} aria-hidden /> Repasar ahora
              </button>
            </>
          ) : next ? (
            <>
              <h1 id="hero-title">{taskTitle(next, getLesson(next.curriculumDay))}</h1>
              <p>{taskGoal(next)}</p>
              <p className="meta">
                <Clock size={16} aria-hidden /> ~{next.estimatedMinutes} min{isOverdue(next, today) ? ' · atrasada' : ''}
              </p>
              <button type="button" className="btn primary block big" onClick={() => go(`/tarea/${encodeURIComponent(next.id)}`)}>
                <PlayCircle size={22} aria-hidden /> Empezar siguiente tarea
              </button>
            </>
          ) : contentDone ? (
            <>
              <h1 id="hero-title">Has completado todo el contenido disponible</h1>
              <p>
                Están publicados los días 1–{AVAILABLE_DAYS} de 30. Los días siguientes se añaden en las fases 3 y 4 del desarrollo; hasta entonces puedes seguir repasando tarjetas y releyendo la biblioteca.
              </p>
              <Link to="/repaso" className="btn primary block big">
                Ir a repasos
              </Link>
            </>
          ) : (
            <>
              <h1 id="hero-title">Hoy no tienes más tareas</h1>
              <p>
                {future[0]
                  ? `Próxima sesión: ${formatDateEs(future[0].assignedDate)}, ${hhmm(future[0].slot)} (${taskTitle(future[0], getLesson(future[0].curriculumDay))}).`
                  : 'Cuando haya nuevas tareas aparecerán aquí.'}
              </p>
              {due > 0 && (
                <Link to="/repaso" className="btn primary block">
                  Repasar {due} tarjetas
                </Link>
              )}
            </>
          )}
        </section>

        {sum.overdue.length > 0 && (
          <section className="card warn" aria-labelledby="overdue-title">
            <h2 id="overdue-title">
              <AlertTriangle size={20} aria-hidden /> {sum.overdue.length} {sum.overdue.length === 1 ? 'actividad atrasada' : 'actividades atrasadas'} · {sum.overdueMinutes} min
            </h2>
            <p>No se borra nada: el curso no avanza hasta completarlas. Plan de recuperación sugerido (máx. 30 % extra al día):</p>
            <ul className="plain">
              {plan.slice(0, 4).map((p) => (
                <li key={p.date}>
                  {p.date === today ? 'Hoy' : formatDateEs(p.date)}: +{p.minutes} min
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card" aria-labelledby="agenda-title">
          <h2 id="agenda-title">Agenda de hoy</h2>
          {todays.length === 0 ? (
            <p className="muted">No hay tareas asignadas a hoy.</p>
          ) : (
            <ul className="agenda">
              {todays.map((t) => (
                <AgendaRow key={t.id} t={t} />
              ))}
            </ul>
          )}
          <p className="muted">
            Progreso del día: {doneToday.length} de {todays.length} tareas · {doneMinutes} de {todays.reduce((s, t) => s + t.estimatedMinutes, 0) || settings.dailyMinutes} min
          </p>
          <div className="bar" aria-hidden>
            <span style={{ width: `${todays.length ? (doneToday.length / todays.length) * 100 : 0}%` }} />
          </div>
        </section>
      </div>

      <div className="col-side">
        <Calendar />
        <section className="card">
          <h2>Accesos</h2>
          <div className="stack">
            <Link to="/biblioteca" className="btn block">
              Biblioteca
            </Link>
            <Link to="/progreso" className="btn block">
              Progreso real
            </Link>
          </div>
          <p className="muted">
            {orderedPending(tasks, today).length} pendientes · {due} tarjetas vencidas
          </p>
        </section>
      </div>
    </div>
  )
}

function AgendaRow({ t }: { t: Task }) {
  const lesson = getLesson(t.curriculumDay)
  return (
    <li className={`agenda-row ${t.status}`}>
      <span className="time">{hhmm(t.slot)}</span>
      <span className="agenda-text">
        {taskTitle(t, lesson)}
        <small className="muted"> · {t.estimatedMinutes} min</small>
      </span>
      {t.status === 'done' ? (
        <span className="badge ok">
          <CheckCircle2 size={14} aria-hidden /> Hecha
        </span>
      ) : (
        <Link to={`/tarea/${encodeURIComponent(t.id)}`} className="btn small">
          Abrir
        </Link>
      )}
    </li>
  )
}

/** Calendario real: día natural y día curricular son independientes. */
function Calendar() {
  const { tasks, today } = useApp()
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 6))
  return (
    <section className="card" aria-labelledby="cal-title">
      <h2 id="cal-title">
        <CalendarDays size={20} aria-hidden /> Calendario
      </h2>
      <p className="muted">Fecha natural (arriba) y día del curso asignado (abajo).</p>
      <ol className="cal">
        {days.map((d) => {
          const ts = tasks.filter((t) => t.assignedDate === d)
          const cur = ts.length ? Math.max(...ts.map((t) => t.curriculumDay)) : null
          const pending = ts.some((t) => t.status === 'pending')
          const complete = ts.length > 0 && !pending
          const state = d === today ? 'today' : ''
          const label = `${formatDateEs(d)}${cur ? `, día ${cur} del curso, ${complete ? 'completado' : d < today ? 'atrasado' : 'pendiente'}` : ', sin tareas'}`
          return (
            <li key={d} className={`${state} ${complete ? 'done' : pending && d < today ? 'late' : ''}`} aria-label={label} title={label}>
              <span className="d">{Number(d.slice(8))}</span>
              <span className="c">{cur ? `D${cur}${complete ? ' ✔' : pending && d < today ? ' !' : ''}` : '–'}</span>
            </li>
          )
        })}
      </ol>
      <p className="muted small">
        ✔ completado · ! atrasado.{' '}
        {CURRICULUM.filter((c) => dayIsComplete(tasks, c.day)).length} de 30 días del curso completados.
      </p>
    </section>
  )
}
