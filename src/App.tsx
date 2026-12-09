import { useEffect } from 'react'
import { nextTask } from './lib/planner'
import { AppProvider, useApp } from './state/AppState'
import { Layout } from './ui/Layout'
import { go, useRoute } from './ui/router'
import { Course } from './ui/pages/Course'
import { Home } from './ui/pages/Home'
import { Library } from './ui/pages/Library'
import { Progress } from './ui/pages/Progress'
import { Review } from './ui/pages/Review'
import { Settings } from './ui/pages/Settings'
import { TaskPlayer } from './ui/player/TaskPlayer'

function GoNext() {
  const { tasks, today } = useApp()
  const n = nextTask(tasks, today)
  useEffect(() => {
    go(n ? `/tarea/${encodeURIComponent(n.id)}` : '/')
  }, [n])
  return null
}

function Routes() {
  const route = useRoute()
  let page
  switch (route[0]) {
    case undefined:
      page = <Home />
      break
    case 'curso':
      page = <Course />
      break
    case 'repaso':
      page = <Review />
      break
    case 'biblioteca':
      page = <Library />
      break
    case 'progreso':
      page = <Progress />
      break
    case 'ajustes':
      page = <Settings />
      break
    case 'siguiente':
      page = <GoNext />
      break
    case 'tarea':
      page = route[1] ? <TaskPlayer key={route[1]} taskId={route[1]} /> : <Home />
      break
    default:
      page = (
        <section className="card">
          <h1>Página no encontrada</h1>
          <a href="#/" className="btn primary">
            Ir al inicio
          </a>
        </section>
      )
  }
  return <Layout route={route}>{page}</Layout>
}

export default function App() {
  return (
    <AppProvider>
      <Routes />
    </AppProvider>
  )
}
