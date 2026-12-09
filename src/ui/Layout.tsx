import { BarChart3, BookOpen, Home, Layers, Map, Settings as Cog, WifiOff } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { currentCurriculumDay } from '../lib/planner'
import { dueCountOf } from '../lib/stats'
import { useApp } from '../state/AppState'
import { Link } from './router'
import { applyUpdate, useUpdateAvailable } from '../pwa'

const NAV = [
  { to: '/', key: '', label: 'Inicio', Icon: Home },
  { to: '/curso', key: 'curso', label: 'Curso', Icon: Map },
  { to: '/repaso', key: 'repaso', label: 'Repaso', Icon: Layers },
  { to: '/biblioteca', key: 'biblioteca', label: 'Biblioteca', Icon: BookOpen },
  { to: '/progreso', key: 'progreso', label: 'Progreso', Icon: BarChart3 },
]

export function Layout({ route, children }: { route: string[]; children: ReactNode }) {
  const { tasks, reviews, now, settings } = useApp()
  const day = Math.min(currentCurriculumDay(tasks), 30)
  const due = dueCountOf(reviews, now)
  const update = useUpdateAvailable()
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  useEffect(() => {
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.dataset.theme = settings.theme === 'auto' ? '' : dark ? 'dark' : 'light'
  }, [settings.theme])
  const playing = route[0] === 'tarea'
  const active = route[0] ?? ''

  return (
    <div className="shell">
      <a href="#main" className="skip">
        Saltar al contenido
      </a>
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Parliamo! — inicio">
          Parliamo<span>!</span>
        </Link>
        <span className="dayChip" title="Día curricular (independiente del día natural)">
          Día {day} de 30
        </span>
        <Link to="/ajustes" className="iconbtn" aria-label="Ajustes">
          <Cog size={22} aria-hidden />
        </Link>
      </header>
      <nav className={`nav ${playing ? 'hide-mobile' : ''}`} aria-label="Principal">
        {NAV.map(({ to, key, label, Icon }) => (
          <Link key={to} to={to} className={`navitem ${active === key ? 'on' : ''}`} aria-current={active === key ? 'page' : undefined}>
            <Icon size={22} aria-hidden />
            <span>{label}</span>
            {key === 'repaso' && due > 0 && <b className="dot" aria-label={`${due} vencidas`}>{due}</b>}
          </Link>
        ))}
      </nav>
      <main id="main" className="main" tabIndex={-1}>
        {!online && (
          <p className="banner" role="status">
            <WifiOff size={16} aria-hidden /> Sin conexión: puedes estudiar el contenido descargado. Tu progreso se guarda en este dispositivo.
          </p>
        )}
        {update && (
          <p className="banner" role="status">
            Hay una versión nueva disponible.{' '}
            <button type="button" className="btn small" onClick={() => applyUpdate()} disabled={playing}>
              Actualizar
            </button>
            {playing && ' (termina la sesión primero)'}
          </p>
        )}
        {children}
      </main>
    </div>
  )
}
