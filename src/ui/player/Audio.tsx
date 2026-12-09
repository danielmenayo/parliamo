import { Turtle, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { italianVoice, speak, speechSupported, whenVoicesReady } from '../../lib/speech'

export function useItalianVoice(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    void whenVoicesReady().then(() => alive && setOk(speechSupported() && !!italianVoice()))
    return () => {
      alive = false
    }
  }, [])
  return ok
}

export function AudioButtons({ text, compact = false }: { text: string; compact?: boolean }) {
  const ok = useItalianVoice()
  if (ok === null) return null
  if (!ok) {
    return (
      <p className="note" role="status">
        Este dispositivo no tiene voz italiana (it-IT). Puedes seguir estudiando con el texto; el audio no está disponible aquí.
      </p>
    )
  }
  return (
    <div className="row" role="group" aria-label="Audio">
      <button type="button" className="btn ghost" onClick={() => speak(text, false)} aria-label="Escuchar a velocidad normal">
        <Volume2 size={18} aria-hidden /> {compact ? '' : 'Normal'}
      </button>
      <button type="button" className="btn ghost" onClick={() => speak(text, true)} aria-label="Escuchar despacio">
        <Turtle size={18} aria-hidden /> {compact ? '' : 'Lento'}
      </button>
    </div>
  )
}
