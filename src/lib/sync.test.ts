import { describe, expect, it } from 'vitest'
import { openDB } from 'idb'
import { handle } from '../../worker/src/index'
import { addUser, makeEnv } from '../../worker/test/helpers'
import { openDb } from './db'
import { completeTask, ensurePlan, getSettings, gradeReview, recordAttempt, saveWord } from './engine'
import { adoptServerData, getMeta, pairDevice, pendingCount, syncNow } from './sync'
import type { Attempt } from '../types'

const TOKEN = 'pairing-' + 'k'.repeat(40)
let n = 0

async function world() {
  const { env } = await makeEnv()
  await addUser(env, 'srv-user', TOKEN)
  let now = new Date('2026-12-09T08:00:00Z')
  const fetchImpl: typeof fetch = async (input, init) => handle(new Request(String(input), init), env, now, async () => new Response(null, { status: 201 }))
  const device = async (name: string) => openDb(`sync-${name}-${++n}`)
  return { env, fetchImpl, device, setNow: (d: Date) => (now = d) }
}
const API = 'http://localhost:8787'
const t0 = new Date('2026-12-09T08:00:00Z')

describe('sincronización cliente ↔ worker (dos dispositivos)', () => {
  it('vincula, sube todo, el segundo dispositivo adopta los datos y ambos convergen sin duplicados', async () => {
    const w = await world()
    const mac = await w.device('mac')
    await ensurePlan(mac, t0)
    const diag = (await mac.getAll('tasks')).find((t) => t.type === 'diagnostic')!
    const att: Attempt = { id: `${diag.id}:r0:q1`, userId: diag.userId, taskId: diag.id, exerciseId: 'q1', kind: 'question', response: '0', score: 1, tags: [], duration: 1, run: 0, createdAt: t0.toISOString() }
    await recordAttempt(mac, att)
    await completeTask(mac, diag.id, 1, 1, new Date(t0.getTime() + 1000))
    await saveWord(mac, { it: 'ciao', es: 'hola' }, t0)

    expect((await pairDevice(mac, API, TOKEN, 'Mac', w.fetchImpl)).ok).toBe(true)
    expect((await pairDevice(mac, API, 'mal-' + 'x'.repeat(30), 'Mac', w.fetchImpl)).ok).toBe(false)
    const r1 = await syncNow(mac, w.fetchImpl, new Date(t0.getTime() + 5000))
    expect(r1.ok).toBe(true)
    expect(await pendingCount(mac)).toBe(0)
    const again = await syncNow(mac, w.fetchImpl, new Date(t0.getTime() + 9000)) // sin cambios: no reenvía
    expect(again.sent).toBe(0)

    const iphone = await w.device('iphone')
    await ensurePlan(iphone, t0) // plan propio con otro userId (se descartará al adoptar)
    const p = await pairDevice(iphone, API, TOKEN, 'iPhone', w.fetchImpl)
    expect(p.ok && p.serverHasData).toBe(true)
    await adoptServerData(iphone, w.fetchImpl, new Date(t0.getTime() + 10000))
    expect((await getSettings(iphone)).userId).toBe((await getSettings(mac)).userId)
    const tasksPhone = await iphone.getAll('tasks')
    expect(tasksPhone.find((t) => t.type === 'diagnostic')?.status).toBe('done') // completada en el Mac
    expect((await iphone.getAll('attempts')).length).toBe(1)
    expect((await iphone.getAll('savedWords')).length).toBe(1)

    // El iPhone completa la siguiente tarea; el Mac la recibe tras sincronizar. IDs idénticos → sin copias.
    await ensurePlan(iphone, t0)
    const next = (await iphone.getAll('tasks')).find((t) => t.type === 'vocab')!
    await completeTask(iphone, next.id, 7, 7, new Date(t0.getTime() + 60000))
    await syncNow(iphone, w.fetchImpl, new Date(t0.getTime() + 61000))
    await syncNow(mac, w.fetchImpl, new Date(t0.getTime() + 62000))
    expect((await mac.get('tasks', next.id))?.status).toBe('done')
    expect((await mac.getAll('tasks')).length).toBe((await iphone.getAll('tasks')).length)
    expect((await mac.getAll('reviews')).length).toBe((await iphone.getAll('reviews')).length)
  })

  it('offline: el error no pierde datos y se reenvía al recuperar la conexión', async () => {
    const w = await world()
    const d = await w.device('off')
    await ensurePlan(d, t0)
    await pairDevice(d, API, TOKEN, 'Mac', w.fetchImpl)
    const down: typeof fetch = async () => {
      throw new TypeError('network')
    }
    const r = await syncNow(d, down, new Date(t0.getTime() + 1000))
    expect(r.ok).toBe(false)
    expect((await getMeta(d)).lastError).toMatch(/Sin conexión/)
    expect(await pendingCount(d)).toBeGreaterThan(0)
    expect((await syncNow(d, w.fetchImpl, new Date(t0.getTime() + 2000))).ok).toBe(true)
    expect(await pendingCount(d)).toBe(0)
  })

  it('sesión revocada: se limpia y se informa sin tocar los datos locales', async () => {
    const w = await world()
    const d = await w.device('rev')
    await ensurePlan(d, t0)
    await pairDevice(d, API, TOKEN, 'Mac', w.fetchImpl)
    await w.env.DB.prepare('UPDATE sessions SET revoked = 1').run()
    const before = (await d.getAll('tasks')).length
    const r = await syncNow(d, w.fetchImpl, new Date(t0.getTime() + 1000))
    expect(r.error).toBe('sesión caducada')
    expect((await getMeta(d)).session).toBeUndefined()
    expect((await d.getAll('tasks')).length).toBe(before)
  })

  it('repaso: gana el cambio más reciente entre dispositivos', async () => {
    const w = await world()
    const a = await w.device('ra')
    await ensurePlan(a, t0)
    await pairDevice(a, API, TOKEN, 'A', w.fetchImpl)
    const item = { itemId: 'w1#rec', wordId: 'w1', mode: 'rec' as const, userId: 'u', dueAt: t0.toISOString(), intervalDays: 0, ease: 2, repetitions: 0, lapses: 0, correctDays: [], updatedAt: t0.toISOString() }
    await a.put('reviews', item)
    await syncNow(a, w.fetchImpl, new Date(t0.getTime() + 1000))
    const b = await w.device('rb')
    await pairDevice(b, API, TOKEN, 'B', w.fetchImpl)
    await adoptServerData(b, w.fetchImpl, new Date(t0.getTime() + 2000))
    await gradeReview(b, 'w1#rec', 2, new Date(t0.getTime() + 3600_000))
    await gradeReview(a, 'w1#rec', 0, new Date(t0.getTime() + 60_000)) // antes en el tiempo
    await syncNow(b, w.fetchImpl, new Date(t0.getTime() + 3700_000))
    await syncNow(a, w.fetchImpl, new Date(t0.getTime() + 3800_000))
    await syncNow(b, w.fetchImpl, new Date(t0.getTime() + 3900_000))
    const ra = await a.get('reviews', 'w1#rec')
    const rb = await b.get('reviews', 'w1#rec')
    expect(ra?.updatedAt).toBe(rb?.updatedAt)
    expect(ra?.repetitions).toBe(1) // ganó el «Bien» más reciente de B
  })
})

describe('migración de IndexedDB v1 → v2', () => {
  it('conserva los datos existentes al añadir el almacén meta', async () => {
    const name = `mig-${++n}`
    const v1 = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('settings')
        db.createObjectStore('tasks', { keyPath: 'id' }).createIndex('by-day', 'curriculumDay')
        db.createObjectStore('reviews', { keyPath: 'itemId' }).createIndex('by-due', 'dueAt')
        db.createObjectStore('attempts', { keyPath: 'id' }).createIndex('by-task', 'taskId')
        db.createObjectStore('savedWords', { keyPath: 'id' })
        db.createObjectStore('session')
      },
    })
    await v1.put('tasks', { id: 't-old', curriculumDay: 1 })
    v1.close()
    const v2 = await openDb(name)
    expect((await v2.get('tasks', 't-old'))?.id).toBe('t-old')
    expect(v2.objectStoreNames.contains('meta')).toBe(true)
  })
})
