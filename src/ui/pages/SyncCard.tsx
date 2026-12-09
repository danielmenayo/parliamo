import { useCallback, useEffect, useState } from 'react'
import { disablePush, enablePush, pushState, sendTestPush, type PushState } from '../../lib/push'
import { adoptServerData, getMeta, pairDevice, unpair, type SyncMeta } from '../../lib/sync'
import { useApp } from '../../state/AppState'

const PUSH_TEXT: Record<PushState, string> = {
  unsupported: 'Este navegador no es compatible con avisos push.',
  'needs-install': 'En iPhone los avisos solo funcionan con la app añadida a la pantalla de inicio (iOS 16.4 o superior): Compartir → Añadir a pantalla de inicio, y ábrela desde el icono.',
  denied: 'Permiso denegado en el sistema. Actívalo en Ajustes del sistema → Notificaciones → Parliamo!.',
  default: 'Permiso aún no concedido.',
  subscribed: 'Suscrito en este dispositivo.',
  'no-server': 'Vincula primero el dispositivo con el servidor.',
}

export function SyncCard() {
  const { db, sync, syncNow, refresh } = useApp()
  const [meta, setMeta] = useState<SyncMeta>({})
  const [ps, setPs] = useState<PushState>('no-server')
  const [url, setUrl] = useState('')
  const [token, setToken] = useState('')
  const [msg, setMsg] = useState('')
  const [adopt, setAdopt] = useState(false)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    const m = await getMeta(db)
    setMeta(m)
    setPs(await pushState(db))
    setUrl((u) => u || m.apiBase || (import.meta.env.VITE_API_URL as string | undefined) || 'https://parliamo-api.parliamo-worker.workers.dev')
  }, [db])
  useEffect(() => {
    void reload()
  }, [reload, sync.state])

  const paired = !!meta.session

  const doPair = async () => {
    setBusy(true)
    setMsg('')
    const r = await pairDevice(db, url, token, /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : 'Mac')
    setToken('')
    if (!r.ok) setMsg(r.error)
    else if (r.serverHasData) setAdopt(true)
    else {
      setMsg('Vinculado. Se están enviando tus datos al servidor…')
      await syncNow()
    }
    setBusy(false)
    await reload()
  }

  return (
    <section className="card">
      <h2>Sincronización y avisos</h2>
      {!paired && !adopt && (
        <div className="stack">
          <p>
            Vincula este dispositivo con tu servidor personal para sincronizar entre iPhone y Mac y recibir avisos. Sin vincular, todo funciona en local. El token de emparejamiento lo genera tu script de instalación; no se comparte por chat.
          </p>
          <label className="field">
            <span>URL del servidor (https)</span>
            <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://parliamo-api.tu-usuario.workers.dev" inputMode="url" autoCapitalize="off" spellCheck={false} />
          </label>
          <label className="field">
            <span>Token de emparejamiento</span>
            <input className="input" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
          </label>
          <button type="button" className="btn primary" disabled={busy || !url || token.length < 20} onClick={() => void doPair()}>
            Vincular
          </button>
        </div>
      )}
      {adopt && (
        <div role="alertdialog" className="feedback ko">
          <p className="feedback-title">El servidor ya tiene datos de otro dispositivo</p>
          <p>
            Para unificar, este dispositivo <strong>sustituirá sus datos locales por los del servidor</strong>. Si aquí tenías progreso que no está en el servidor, expórtalo antes (Copia de seguridad, más abajo) y cancela.
          </p>
          <div className="row">
            <button
              type="button"
              className="btn primary"
              onClick={async () => {
                setBusy(true)
                const r = await adoptServerData(db)
                setAdopt(false)
                setMsg(r.ok ? `Datos del servidor cargados (${r.received} cambios).` : `No se pudo completar: ${r.error}`)
                await refresh()
                setBusy(false)
                await reload()
              }}
            >
              Usar los datos del servidor
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await unpair(db)
                setAdopt(false)
                await reload()
              }}
            >
              Cancelar y desvincular
            </button>
          </div>
        </div>
      )}
      {paired && (
        <div className="stack">
          <p>
            <strong>Vinculado</strong> a {meta.apiBase}. Estado: {sync.state === 'syncing' ? 'sincronizando…' : sync.state === 'error' ? 'pendiente (sin conexión o error)' : 'al día'}
            {sync.pending > 0 && ` · ${sync.pending} cambios por enviar`}
            {meta.lastOkAt && ` · última sincronización: ${new Date(meta.lastOkAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}`}
          </p>
          {meta.lastError && (
            <p className="note" role="status">
              {meta.lastError}
            </p>
          )}
          <div className="row">
            <button type="button" className="btn" onClick={() => void syncNow()}>
              Sincronizar ahora
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await disablePush(db).catch(() => {})
                await unpair(db)
                await reload()
                await refresh()
              }}
            >
              Desvincular este dispositivo
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p className="note" role="status">
          {msg}
        </p>
      )}

      <h3 style={{ marginTop: 16 }}>Avisos push</h3>
      <p>
        <strong>Estado:</strong> {PUSH_TEXT[ps]}
      </p>
      <p className="muted">La entrega depende del sistema operativo y no está garantizada. «Enviado» no significa «recibido».</p>
      <div className="row">
        {ps === 'default' && (
          <button
            type="button"
            className="btn primary"
            onClick={async () => {
              const r = await enablePush(db)
              setMsg(r.message)
              await reload()
            }}
          >
            Activar avisos
          </button>
        )}
        {ps === 'subscribed' && (
          <>
            <button type="button" className="btn" onClick={async () => setMsg(await sendTestPush(db))}>
              Enviar aviso de prueba
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await disablePush(db)
                setMsg('Avisos desactivados en este dispositivo.')
                await reload()
              }}
            >
              Desactivar avisos
            </button>
          </>
        )}
      </div>
    </section>
  )
}
