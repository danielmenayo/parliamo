import type { CurriculumDay } from '../types'

// Calendario curricular fijado por docs de pedagogía (01_Programa_30_dias.pdf).
const T: [string, 'normal' | 'evaluation'][] = [
  ['Diagnóstico, cognados y saludos', 'normal'],
  ['Artículos, género y plurales', 'normal'],
  ['Essere, avere y negación', 'normal'],
  ['Presente regular y pronombres', 'normal'],
  ['Conectores, preguntas y números', 'normal'],
  ['Rutinas, horas y verbos frecuentes', 'normal'],
  ['Evaluación y refuerzo', 'evaluation'],
  ['Preposiciones y lugares', 'normal'],
  ['Comida y menús', 'normal'],
  ['Compras y precios', 'normal'],
  ['Verbos modales', 'normal'],
  ['Mensajes y planes', 'normal'],
  ['Pronombres de objeto: reconocimiento', 'normal'],
  ['Evaluación y refuerzo', 'evaluation'],
  ['Passato prossimo: reconocimiento', 'normal'],
  ['Participios frecuentes', 'normal'],
  ['Imperfetto: reconocimiento', 'normal'],
  ['Contraste de pasados en historias', 'normal'],
  ['Futuro y planes', 'normal'],
  ['Noticias sencillas y conectores', 'normal'],
  ['Evaluación y refuerzo', 'evaluation'],
  ['Opiniones y comparaciones', 'normal'],
  ['Condicional: reconocimiento', 'normal'],
  ['Anuncios y correos', 'normal'],
  ['Viajes y reseñas', 'normal'],
  ['Marketing y tecnología', 'normal'],
  ['Textos con inferencias', 'normal'],
  ['Lectura autónoma y velocidad', 'normal'],
  ['Consolidación de errores', 'normal'],
  ['Evaluación final y plan siguiente', 'evaluation'],
]

export const CURRICULUM: CurriculumDay[] = T.map(([title, kind], i) => ({
  day: i + 1,
  title,
  objective: 'Lectura inédita, práctica contextual y repaso de prerrequisitos.',
  kind,
}))

export const TOTAL_DAYS = CURRICULUM.length
