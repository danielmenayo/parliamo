import { Download, Upload } from 'lucide-react'
import { useState } from 'react'
import { applyImport, buildExport, parseExport, type ParseResult } from '../../lib/exportImport'
import { italianVoice, recordingSupported, speechSupported } from '../../lib/speech'
import { useApp } from '../../state/AppState'
import { useItalianVoice } from '../player/Audio'
import { APP_VERSION } from '../../version'
import { SyncCard } from './SyncCard'

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6)

export function Settings() {
  const { settings, updateSettings, db, refresh } = useApp()
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  const [pendingText, setPendingText] = useState<string>('')
  const [msg, setMsg] = useState('')
  const voice = useItalianVoice()
  void italianVoice


  const doExport = async () => {
    const file = await buildExport(db)
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `parliamo-copia-${file.exportedAt.slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setMsg('Copia exportada. Guárdala en un lugar seguro.')
  }

  const onFile = async (f: File | undefined) => {
    setMsg('')
    if (!f) return
    if (f.size > 20 * 1024 * 1024) return setParsed({ ok: false, errors: ['El archivo es demasiado grande.'] })
    const text = await f.text()
    setPendingText(text)
    setParsed(parseExport(text))
  }

  const confirmImport = async () => {
    const p = parseExport(pendingText)
    if (!p.ok || !p.data) return
    await applyImport(db, p.data)
    setParsed(null)
    setPendingText('')
    await refresh()
    setMsg('Copia restaurada correctamente.')
  }

  const setSlot = (i: number, h: number) => {
    const s = [...settings.reminderSlots]
    s[i] = h
    void updateSettings({ reminderSlots: s })
  }

  return (
    <div className="stack">
      <h1>Ajustes</h1>

      <section className="card">
        <h2>Horario y duración</h2>
        <label className="field">
          <span>Minutos al día: <strong>{settings.dailyMinutes}</strong></span>
          <input type="range" min={30} max={120} step={5} value={settings.dailyMinutes} onChange={(e) => void updateSettings({ dailyMinutes: Number(e.target.value) })} />
        </label>
        <p className="muted">Entre 30 y 120. Afecta a la duración estimada de las tareas que se creen a partir de ahora. Zona horaria: {settings.timezone}.</p>
        <fieldset className="slots">
          <legend>Franjas diarias (hora local)</legend>
          {['Vocabulario', 'Gramática', 'Lectura guiada', 'Lectura sin ayuda', 'Repaso y oral'].map((label, i) => (
            <label key={label} className="field inline">
              <span>{label}</span>
              <select className="input" value={settings.reminderSlots[i]} onChange={(e) => setSlot(i, Number(e.target.value))}>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
        <p className="muted">Las franjas se aplican a las tareas nuevas y serán la base de los avisos cuando estén disponibles.</p>
      </section>

      <SyncCard />

      <section className="card">
        <h2>Recordatorios</h2>
        <label className="field inline">
          <input type="checkbox" checked={settings.remindersPaused} onChange={(e) => void updateSettings({ remindersPaused: e.target.checked })} />
          <span>Pausar avisos (no borra tu historial)</span>
        </label>
        <p className="muted">Silencio nocturno: de {settings.quietHours.from}:00 a {settings.quietHours.to}:00. Se aplica cuando los avisos están vinculados y activos.</p>
      </section>

      <section className="card">
        <h2>Voz y micrófono</h2>
        <ul className="plain">
          <li>Síntesis de voz: {speechSupported() ? 'compatible' : 'no compatible'}</li>
          <li>Voz italiana (it-IT): {voice === null ? 'comprobando…' : voice ? 'disponible' : 'no encontrada en este dispositivo'}</li>
          <li>Grabación opcional: {recordingSupported() ? 'compatible' : 'no compatible'}</li>
        </ul>
        <p className="muted">
          Según el navegador, la voz puede procesarse en servidores remotos del fabricante del sistema. La app no evalúa tu acento ni sube tus grabaciones: se quedan en tu dispositivo.
        </p>
      </section>

      <section className="card">
        <h2>Apariencia</h2>
        <label className="field inline">
          <span>Tema</span>
          <select className="input" value={settings.theme} onChange={(e) => void updateSettings({ theme: e.target.value as 'auto' | 'light' | 'dark' })}>
            <option value="auto">Automático (sistema)</option>
            <option value="light">Claro</option>
            <option value="dark">Oscuro</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h2>Copia de seguridad</h2>
        <p>Exporta todo tu progreso a un archivo JSON y restáuralo cuando quieras. No hay sincronización entre dispositivos en esta versión: la copia es el modo de moverlo.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => void doExport()}>
            <Download size={18} aria-hidden /> Exportar
          </button>
          <label className="btn" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.querySelector('input') as HTMLInputElement).click()}>
            <Upload size={18} aria-hidden /> Importar…
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
        </div>
        {msg && (
          <p className="note" role="status">
            {msg}
          </p>
        )}
        {parsed && !parsed.ok && (
          <div role="alert" className="feedback ko">
            <p className="feedback-title">No se puede importar este archivo. Tus datos no se han tocado.</p>
            <ul>
              {parsed.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        {parsed?.ok && parsed.data && (
          <div role="alertdialog" className="feedback ok" aria-label="Confirmar restauración">
            <p className="feedback-title">Archivo válido</p>
            <p>
              Copia del {parsed.data.exportedAt.slice(0, 10)}: {parsed.data.tasks.length} tareas, {parsed.data.attempts.length} intentos, {parsed.data.reviews.length} tarjetas.
            </p>
            <p>
              <strong>Restaurar reemplaza todos los datos actuales de este dispositivo.</strong> Si dudas, cancela y exporta antes una copia.
            </p>
            <div className="row">
              <button type="button" className="btn primary" onClick={() => void confirmImport()}>
                Reemplazar y restaurar
              </button>
              <button type="button" className="btn" onClick={() => { setParsed(null); setPendingText('') }}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Privacidad</h2>
        <p>Tu progreso se guarda en este dispositivo (IndexedDB). Si vinculas un servidor propio, tambien se copia ahi (tus tareas, intentos y repasos) para sincronizar y enviar avisos; no hay anuncios ni analitica. El token de sesion se guarda en este dispositivo y puedes revocarlo desvinculando.</p>
        <p className="muted">Parliamo! v{APP_VERSION}</p>
      </section>
    </div>
  )
}
