import { useEffect, useState } from 'react'

let waiting: ServiceWorker | null = null
const listeners = new Set<(v: boolean) => void>()
const emit = (v: boolean) => listeners.forEach((l) => l(v))

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return
  const url = `${import.meta.env.BASE_URL}sw.js`
  navigator.serviceWorker
    .register(url, { scope: import.meta.env.BASE_URL })
    .then((reg) => {
      const track = (w: ServiceWorker | null) => {
        if (!w) return
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            waiting = w
            emit(true)
          }
        })
      }
      if (reg.waiting && navigator.serviceWorker.controller) {
        waiting = reg.waiting
        emit(true)
      }
      reg.addEventListener('updatefound', () => track(reg.installing))
      // Comprobación periódica de nuevas versiones.
      setInterval(() => void reg.update(), 60 * 60 * 1000)
    })
    .catch(() => {})
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return
    reloaded = true
    window.location.reload()
  })
}

/** Aplica la actualización (el progreso ya está guardado en IndexedDB). */
export function applyUpdate() {
  waiting?.postMessage({ type: 'SKIP_WAITING' })
}

export function useUpdateAvailable(): boolean {
  const [v, setV] = useState(waiting !== null)
  useEffect(() => {
    listeners.add(setV)
    return () => {
      listeners.delete(setV)
    }
  }, [])
  return v
}
