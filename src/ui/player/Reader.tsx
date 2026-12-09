import { BookmarkPlus, Languages } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useApp } from '../../state/AppState'
import { saveWord } from '../../lib/engine'
import type { GlossaryEntry, Reading } from '../../types'
import { AudioButtons } from './Audio'

type Piece = { text: string; entry?: GlossaryEntry }

/** Parte el texto en trozos; las entradas de glosario (incluidas las de varias palabras) son pulsables. */
export function tokenize(text: string, glossary: GlossaryEntry[]): Piece[] {
  const entries = [...glossary].sort((a, b) => b.it.length - a.it.length)
  const pieces: Piece[] = []
  let rest = text
  const lowerAll = () => rest.toLocaleLowerCase('it-IT')
  while (rest.length) {
    let best: { idx: number; len: number; entry: GlossaryEntry } | null = null
    const low = lowerAll()
    for (const e of entries) {
      const needle = e.it.toLocaleLowerCase('it-IT')
      let from = 0
      while (from <= low.length) {
        const idx = low.indexOf(needle, from)
        if (idx < 0) break
        const before = idx === 0 ? ' ' : low[idx - 1]
        const after = idx + needle.length >= low.length ? ' ' : low[idx + needle.length]
        const isWord = (c: string) => /[\p{L}\p{N}]/u.test(c)
        if (!isWord(before) && !isWord(after)) {
          if (!best || idx < best.idx || (idx === best.idx && needle.length > best.len)) best = { idx, len: needle.length, entry: e }
          break
        }
        from = idx + 1
      }
    }
    if (!best) {
      pieces.push({ text: rest })
      break
    }
    if (best.idx > 0) pieces.push({ text: rest.slice(0, best.idx) })
    pieces.push({ text: rest.slice(best.idx, best.idx + best.len), entry: best.entry })
    rest = rest.slice(best.idx + best.len)
  }
  return pieces
}

export function Reader({ reading, help, onTranslationView }: { reading: Reading; help: boolean; onTranslationView?: () => void }) {
  const { db, refresh } = useApp()
  const [open, setOpen] = useState<GlossaryEntry | null>(null)
  const [showTr, setShowTr] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const pieces = useMemo(() => (help ? tokenize(reading.text, reading.glossary) : [{ text: reading.text }]), [help, reading])

  return (
    <article className="card reader">
      <p className="label">{help ? 'Segunda pasada · glosario contextual' : 'Primera pasada · sin ayudas'}</p>
      <h2>{reading.title}</h2>
      <p className="readtext" lang="it">
        {pieces.map((p, i) =>
          p.entry ? (
            <button key={i} type="button" className="gloss" onClick={() => setOpen(p.entry!)} aria-label={`${p.text}: ver significado`}>
              {p.text}
            </button>
          ) : (
            <span key={i}>{p.text}</span>
          ),
        )}
      </p>
      {help && (
        <>
          <AudioButtons text={reading.text} />
          {open && (
            <div className="popover" role="dialog" aria-label="Significado">
              <p>
                <strong lang="it">{open.it}</strong> = {open.es}
              </p>
              <div className="row">
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={async () => {
                    await saveWord(db, { it: open.it, es: open.es })
                    await refresh()
                    setSavedMsg(`«${open.it}» guardada en tu vocabulario.`)
                  }}
                >
                  <BookmarkPlus size={16} aria-hidden /> Guardar palabra
                </button>
                <button type="button" className="btn ghost small" onClick={() => setOpen(null)}>
                  Cerrar
                </button>
              </div>
            </div>
          )}
          {savedMsg && (
            <p className="note" role="status">
              {savedMsg}
            </p>
          )}
          <button
            type="button"
            className="btn ghost small"
            aria-expanded={showTr}
            onClick={() => {
              if (!showTr) onTranslationView?.()
              setShowTr(!showTr)
            }}
          >
            <Languages size={16} aria-hidden /> {showTr ? 'Ocultar traducción' : 'Ver traducción'}
          </button>
          {showTr && <p className="translation">{reading.translation}</p>}
        </>
      )}
    </article>
  )
}
