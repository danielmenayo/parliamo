import { Mic, Square } from 'lucide-react'
import { useRef, useState } from 'react'
import { recordingSupported } from '../../lib/speech'
import { AudioButtons } from './Audio'

type SelfEval = 'bien' | 'regular' | 'repetir'

export function OralStep({
  items,
  onRate,
  onDone,
}: {
  items: { it: string; es: string }[]
  onRate: (index: number, rating: SelfEval) => Promise<void>
  onDone: () => void
}) {
  const [i, setI] = useState(0)
  const [rated, setRated] = useState(false)
  const [rec, setRec] = useState<'idle' | 'recording' | 'denied' | 'done'>('idle')
  const [url, setUrl] = useState<string | null>(null)
  const mr = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const item = items[i]

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream)
      chunks.current = []
      r.ondataavailable = (e) => chunks.current.push(e.data)
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        if (url) URL.revokeObjectURL(url)
        setUrl(URL.createObjectURL(new Blob(chunks.current, { type: r.mimeType || 'audio/mp4' })))
        setRec('done')
      }
      mr.current = r
      r.start()
      setRec('recording')
    } catch {
      setRec('denied')
    }
  }

  const rate = async (r: SelfEval) => {
    if (rated) return
    setRated(true)
    await onRate(i, r)
  }
  const next = () => {
    setRated(false)
    setRec('idle')
    setUrl(null)
    if (i === items.length - 1) onDone()
    else setI(i + 1)
  }

  return (
    <section className="card">
      <p className="label">
        Oral · repite en voz alta · {i + 1} de {items.length}
      </p>
      <p className="bigword" lang="it">
        {item.it}
      </p>
      <p className="translation">{item.es}</p>
      <AudioButtons text={item.it} />
      <p className="note">Tu pronunciación no se evalúa automáticamente: escúchate y valórate tú mismo. La grabación es opcional y se queda en tu dispositivo.</p>
      {recordingSupported() ? (
        <div className="row">
          {rec !== 'recording' ? (
            <button type="button" className="btn" onClick={() => void startRec()}>
              <Mic size={18} aria-hidden /> Grabarme (opcional)
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => mr.current?.stop()}>
              <Square size={18} aria-hidden /> Detener
            </button>
          )}
        </div>
      ) : (
        <p className="note">Este navegador no permite grabar audio; puedes seguir sin grabación.</p>
      )}
      {rec === 'denied' && (
        <p className="note" role="alert">
          Micrófono denegado. Puedes continuar sin grabarte: repite en voz alta y valórate.
        </p>
      )}
      {url && <audio controls src={url} aria-label="Tu grabación" />}
      {!rated ? (
        <div className="grades three" role="group" aria-label="Autoevaluación">
          <button type="button" className="btn" onClick={() => void rate('repetir')}>
            Repetir más
          </button>
          <button type="button" className="btn" onClick={() => void rate('regular')}>
            Regular
          </button>
          <button type="button" className="btn primary" onClick={() => void rate('bien')}>
            Lo dije bien
          </button>
        </div>
      ) : (
        <button type="button" className="btn primary block" onClick={next} autoFocus>
          {i === items.length - 1 ? 'Terminar' : 'Siguiente frase'}
        </button>
      )}
    </section>
  )
}
