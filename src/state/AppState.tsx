import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { openDb, type DB } from '../lib/db'
import { ensurePlan, getSettings, saveSettings as persistSettings } from '../lib/engine'
import { getMeta, pendingCount, syncNow } from '../lib/sync'
import { localDateKey } from '../lib/time'
import type { Attempt, ReviewItem, SavedWord, Settings, Task } from '../types'

export interface SyncStatus {
  state: 'off' | 'idle' | 'syncing' | 'error'
  lastOkAt?: string
  error?: string
  pending: number
}

export interface AppData {
  sync: SyncStatus
  syncNow: () => Promise<void>
  db: DB
  settings: Settings
  tasks: Task[]
  reviews: ReviewItem[]
  attempts: Attempt[]
  saved: SavedWord[]
  now: Date
  today: string
  refresh: () => Promise<void>
  updateSettings: (patch: Partial<Settings>) => Promise<void>
}

const Ctx = createContext<AppData | null>(null)

export function useApp(): AppData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp fuera de AppProvider')
  return v
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<Pick<AppData, 'settings' | 'tasks' | 'reviews' | 'attempts' | 'saved'> | null>(null)
  const [now, setNow] = useState(() => new Date())
  const dbRef = useRef<DB | null>(null)
  const [sync, setSync] = useState<SyncStatus>({ state: 'off', pending: 0 })
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async (d: DB) => {
    const when = new Date()
    await ensurePlan(d, when)
    const [settings, tasks, reviews, attempts, saved] = await Promise.all([
      getSettings(d, when),
      d.getAll('tasks'),
      d.getAll('reviews'),
      d.getAll('attempts'),
      d.getAll('savedWords'),
    ])
    setData({ settings, tasks, reviews, attempts, saved })
    setNow(when)
  }, [])

  const runSync = useCallback(async () => {
    const d = dbRef.current
    if (!d) return
    const m = await getMeta(d)
    if (!m.session) return setSync({ state: 'off', pending: 0, error: m.lastError })
    setSync((s) => ({ ...s, state: 'syncing' }))
    const r = await syncNow(d)
    await load(d)
    const m2 = await getMeta(d)
    setSync({ state: m2.session ? (r.ok ? 'idle' : 'error') : 'off', lastOkAt: m2.lastOkAt, error: m2.lastError, pending: await pendingCount(d) })
  }, [load])

  const scheduleSync = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void runSync(), 3000)
  }, [runSync])

  useEffect(() => {
    if (!db) return
    void runSync()
    const on = () => void runSync()
    window.addEventListener('online', on)
    const id = window.setInterval(() => !document.hidden && void runSync(), 5 * 60_000)
    return () => {
      window.removeEventListener('online', on)
      window.clearInterval(id)
    }
  }, [db, runSync])

  useEffect(() => {
    let cancelled = false
    openDb()
      .then(async (d) => {
        if (cancelled) return
        dbRef.current = d
        setDb(d)
        await load(d)
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
    }
  }, [load])

  // Reloj: detecta el cambio de día natural y de franja sin recargar.
  useEffect(() => {
    const tick = () => {
      if (dbRef.current && !document.hidden) void load(dbRef.current)
    }
    const id = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [load])

  const value = useMemo<AppData | null>(() => {
    if (!db || !data) return null
    return {
      db,
      ...data,
      now,
      today: localDateKey(now, data.settings.timezone),
      sync,
      syncNow: runSync,
      refresh: async () => {
        await load(db)
        scheduleSync()
      },
      updateSettings: async (patch) => {
        await persistSettings(db, { ...data.settings, ...patch })
        await load(db)
      },
    }
  }, [db, data, now, load, sync, runSync, scheduleSync])

  if (error) {
    return (
      <div className="boot" role="alert">
        <h1>No se pudo abrir el almacenamiento local</h1>
        <p>{error}</p>
        <p>Parliamo! guarda tu progreso en IndexedDB. Comprueba que el navegador no esté en modo privado y vuelve a cargar.</p>
      </div>
    )
  }
  if (!value) {
    return (
      <div className="boot" aria-busy="true" aria-live="polite">
        <div className="skeleton" style={{ width: 160, height: 28 }} />
        <div className="skeleton" style={{ width: '100%', height: 120 }} />
      </div>
    )
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
