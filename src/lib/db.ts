import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ActiveSession, Attempt, ReviewItem, SavedWord, Settings, Task } from '../types'

export const DB_NAME = 'parliamo'
export const DB_VERSION = 2

interface ParliamoDB extends DBSchema {
  settings: { key: string; value: Settings }
  tasks: { key: string; value: Task; indexes: { 'by-day': number } }
  reviews: { key: string; value: ReviewItem; indexes: { 'by-due': string } }
  attempts: { key: string; value: Attempt; indexes: { 'by-task': string } }
  savedWords: { key: string; value: SavedWord }
  session: { key: string; value: ActiveSession }
  meta: { key: string; value: unknown }
}

export type DB = IDBPDatabase<ParliamoDB>

/** Migraciones por versión: cada bloque solo se ejecuta si la base viene de una versión anterior. */
export async function openDb(name = DB_NAME): Promise<DB> {
  return openDB<ParliamoDB>(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('settings')
        const tasks = db.createObjectStore('tasks', { keyPath: 'id' })
        tasks.createIndex('by-day', 'curriculumDay')
        const reviews = db.createObjectStore('reviews', { keyPath: 'itemId' })
        reviews.createIndex('by-due', 'dueAt')
        const attempts = db.createObjectStore('attempts', { keyPath: 'id' })
        attempts.createIndex('by-task', 'taskId')
        db.createObjectStore('savedWords', { keyPath: 'id' })
        db.createObjectStore('session')
      }
      if (oldVersion < 2) {
        // v2: metadatos de sincronizacion (sesion, cursores). No se exportan en las copias.
        db.createObjectStore('meta')
      }
    },
  })
}
