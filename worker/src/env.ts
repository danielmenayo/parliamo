export interface D1Like {
  prepare(sql: string): D1Stmt
  batch(stmts: D1Stmt[]): Promise<unknown[]>
}
export interface D1Stmt {
  bind(...v: unknown[]): D1Stmt
  run(): Promise<{ meta?: { changes?: number } }>
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
}
export interface Env {
  DB: D1Like
  ALLOWED_ORIGIN: string
  VAPID_PUBLIC: string
  VAPID_PRIVATE: string
  VAPID_SUBJECT: string
}
