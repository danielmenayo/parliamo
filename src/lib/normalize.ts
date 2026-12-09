// Normalización de respuestas según la guía editorial:
// NFC, espacios, mayúsculas y puntuación final; se conservan e/è, si/sì y apóstrofos relevantes.

const APOSTROPHES = /[’‘`´ʼ]/g

export function normalizeAnswer(input: string): string {
  return input
    .normalize('NFC')
    .replace(APOSTROPHES, "'")
    .replace(/[ \s]+/g, ' ')
    .trim()
    .replace(/[.!?¡¿,;:]+$/g, '')
    .replace(/^[¡¿]+/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim()
    .toLocaleLowerCase('it-IT')
}

/** Igualdad estricta tras normalizar. Las tildes/acentos cuentan (e ≠ è). */
export function answersEqual(a: string, b: string): boolean {
  return normalizeAnswer(a) === normalizeAnswer(b)
}

/** Para respuestas en español ante preguntas de comprensión: ignora mayúsculas y tildes. */
export function normalizeLoose(input: string): string {
  return normalizeAnswer(input)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .normalize('NFC')
}
