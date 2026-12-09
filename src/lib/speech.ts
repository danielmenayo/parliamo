// Voz: Web Speech API (síntesis it-IT) con detección de soporte. Sin evaluación de acento.
export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'
}

export function italianVoice(): SpeechSynthesisVoice | null {
  if (!speechSupported()) return null
  const voices = window.speechSynthesis.getVoices()
  return voices.find((v) => v.lang.toLowerCase().replace('_', '-') === 'it-it') ?? voices.find((v) => v.lang.toLowerCase().startsWith('it')) ?? null
}

/** Espera a que el navegador cargue las voces (en Safari/Chrome llegan de forma asíncrona). */
export function whenVoicesReady(timeoutMs = 1500): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSupported()) return resolve()
    if (window.speechSynthesis.getVoices().length > 0) return resolve()
    const done = () => {
      window.speechSynthesis.removeEventListener('voiceschanged', done)
      resolve()
    }
    window.speechSynthesis.addEventListener('voiceschanged', done)
    setTimeout(done, timeoutMs)
  })
}

export function speak(text: string, slow = false): boolean {
  const voice = italianVoice()
  if (!speechSupported() || !voice) return false
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.voice = voice
  u.lang = 'it-IT'
  u.rate = slow ? 0.7 : 1
  window.speechSynthesis.speak(u)
  return true
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel()
}

export function recordingSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'
}
