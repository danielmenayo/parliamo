import { CheckCircle2, Clock, Lock, ShieldCheck } from 'lucide-react'
import { AVAILABLE_DAYS, CURRICULUM, getLesson } from '../../content'
import { currentCurriculumDay, dayIsComplete } from '../../lib/planner'
import { useApp } from '../../state/AppState'
import { Link } from '../router'
import { taskTitle } from '../player/steps'

export function Course() {
  const { tasks } = useApp()
  const current = currentCurriculumDay(tasks)
  return (
    <div className="stack">
      <h1>Curso de 30 días</h1>
      <p className="muted">
        Los días se desbloquean en orden y las evaluaciones son obligatorias: no se pueden saltar. Contenido publicado: días 1–{AVAILABLE_DAYS}. El resto está en preparación y no es accesible todavía.
      </p>
      <ol className="daymap">
        {CURRICULUM.map((c) => {
          const complete = dayIsComplete(tasks, c.day)
          const available = c.day <= AVAILABLE_DAYS
          const status = complete ? 'complete' : !available ? 'soon' : c.day === current ? 'current' : c.day < current ? 'current' : 'locked'
          const dayTasks = tasks.filter((t) => t.curriculumDay === c.day).sort((a, b) => a.priority - b.priority || a.slot - b.slot)
          return (
            <li key={c.day} className={`daycard ${status}`}>
              <details open={status === 'current'}>
                <summary>
                  <span className="daynum">{c.day}</span>
                  <span className="daytitle">
                    {c.title}
                    {c.kind === 'evaluation' && (
                      <span className="badge">
                        <ShieldCheck size={14} aria-hidden /> Evaluación obligatoria
                      </span>
                    )}
                  </span>
                  <span className="daystate">
                    {complete && (
                      <>
                        <CheckCircle2 size={16} aria-hidden /> Completado
                      </>
                    )}
                    {status === 'current' && !complete && (
                      <>
                        <Clock size={16} aria-hidden /> En curso
                      </>
                    )}
                    {status === 'locked' && (
                      <>
                        <Lock size={16} aria-hidden /> Bloqueado
                      </>
                    )}
                    {status === 'soon' && 'Próximamente'}
                  </span>
                </summary>
                <div className="daybody">
                  <p>{getLesson(c.day)?.objective ?? c.objective}</p>
                  {status === 'soon' && <p className="muted">Contenido en preparación (fases 3–4). No hay sesiones activas para este día.</p>}
                  {status === 'locked' && <p className="muted">Se desbloquea al completar el día {c.day - 1}{c.day - 1 > 0 && CURRICULUM[c.day - 2].kind === 'evaluation' ? ' y su evaluación' : ''}.</p>}
                  {dayTasks.length > 0 && (
                    <ul className="plain">
                      {dayTasks.map((t) => (
                        <li key={t.id}>
                          {t.status === 'done' ? '✔' : '○'} {taskTitle(t, getLesson(t.curriculumDay))} ·{' '}
                          {t.status === 'done' && t.result ? `${t.result.score}/${t.result.total}` : `${t.estimatedMinutes} min`}{' '}
                          {t.status === 'pending' && (
                            <Link to={`/tarea/${encodeURIComponent(t.id)}`} className="inline">
                              Abrir
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
