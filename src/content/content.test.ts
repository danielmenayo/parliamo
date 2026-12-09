import { describe, expect, it } from 'vitest'
import { DIAGNOSTIC, LESSONS } from './index'
import { findCycle, validateContent } from './validate'

describe('contenido', () => {
  it('el contenido publicado supera el validador', () => {
    const r = validateContent(LESSONS, DIAGNOSTIC)
    expect(r.errors).toEqual([])
  })
  it('rechaza IDs duplicados', () => {
    const l = structuredClone(LESSONS)
    l[1].words[0].id = l[0].words[0].id
    expect(validateContent(l, DIAGNOSTIC).errors.join()).toMatch(/duplicado/)
  })
  it('rechaza ejercicios sin clave', () => {
    const l = structuredClone(LESSONS)
    l[0].exercises[2].answer = ''
    expect(validateContent(l, DIAGNOSTIC).errors.join()).toMatch(/sin clave/)
  })
  it('rechaza opciones duplicadas', () => {
    const l = structuredClone(LESSONS)
    const mcq = l[0].exercises.find((e) => e.type === 'mcq')!
    mcq.options![1] = mcq.options![0]
    expect(validateContent(l, DIAGNOSTIC).errors.join()).toMatch(/opciones duplicadas/)
  })
  it('rechaza referencias inexistentes', () => {
    const l = structuredClone(LESSONS)
    l[0].prerequisites = ['zzz']
    expect(validateContent(l, DIAGNOSTIC).errors.join()).toMatch(/inexistente/)
  })
  it('rechaza prerrequisitos cíclicos', () => {
    expect(findCycle([{ id: 'a', prerequisites: ['b'] }, { id: 'b', prerequisites: ['a'] }])).not.toBeNull()
    expect(findCycle([{ id: 'a', prerequisites: [] }, { id: 'b', prerequisites: ['a'] }])).toBeNull()
  })
  it('la clave correcta no está siempre en primera posición', () => {
    const positions = LESSONS.flatMap((l) => l.readings.flatMap((r) => r.questions.map((q) => q.answer)))
    expect(new Set(positions).size).toBeGreaterThan(1)
  })
})
