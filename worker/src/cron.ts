import { decideNotification, MAX_SEND_ATTEMPTS, runSlot, type LogStore, type NotifyUser } from '../../src/lib/notify'
import { localDateKey } from '../../src/lib/time'
import type { Env } from './env'
import { sendPush, type SubRow } from './push'

export function d1LogStore(env: Env, userId: string, now: Date): LogStore {
  return {
    async reserve(key) {
      const r = await env.DB.prepare(
        `INSERT INTO notification_log (key, user_id, status, attempts, sent_at) VALUES (?, ?, 'reserved', 1, ?)
         ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1, status = 'reserved', sent_at = excluded.sent_at
         WHERE notification_log.status = 'failed' AND notification_log.attempts < ?`,
      )
        .bind(key, userId, now.toISOString(), MAX_SEND_ATTEMPTS)
        .run()
      return (r.meta?.changes ?? 0) > 0
    },
    async mark(key, status) {
      await env.DB.prepare('UPDATE notification_log SET status = ? WHERE key = ?').bind(status, key).run()
    },
  }
}

export interface CronReport {
  users: number
  sent: number
  skipped: Record<string, number>
}

export async function runCron(env: Env, now = new Date(), fetchImpl: typeof fetch = fetch): Promise<CronReport> {
  const report: CronReport = { users: 0, sent: 0, skipped: {} }
  const skip = (r: string) => (report.skipped[r] = (report.skipped[r] ?? 0) + 1)
  const users = await env.DB.prepare('SELECT id, settings_json FROM users').all<{ id: string; settings_json: string }>()
  for (const u of users.results) {
    report.users++
    const s = JSON.parse(u.settings_json || '{}') as Partial<NotifyUser>
    if (!Array.isArray(s.reminderSlots) || !s.timezone) {
      skip('sin-ajustes')
      continue
    }
    const user: NotifyUser = {
      userId: u.id,
      timezone: s.timezone,
      reminderSlots: s.reminderSlots,
      remindersPaused: !!s.remindersPaused,
      quietHours: s.quietHours ?? { from: 22, to: 8 },
    }
    const today = localDateKey(now, user.timezone)
    const rows = await env.DB.prepare(
      `SELECT title, assigned_date, estimated_minutes FROM tasks WHERE user_id = ? AND status = 'pending' AND assigned_date <= ?
       ORDER BY assigned_date, curriculum_day, slot`,
    )
      .bind(u.id, today)
      .all<{ title: string; assigned_date: string; estimated_minutes: number }>()
    const pending = {
      count: rows.results.length,
      minutes: rows.results.reduce((n, r) => n + r.estimated_minutes, 0),
      overdue: rows.results.filter((r) => r.assigned_date < today).length,
      firstTitle: rows.results[0]?.title,
    }
    const decision = decideNotification(now, user, pending)
    if (!decision.send) {
      skip(decision.reason)
      continue
    }
    const subs = await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM subscriptions WHERE user_id = ? AND active = 1').bind(u.id).all<SubRow>()
    if (subs.results.length === 0) {
      skip('sin-suscripciones')
      continue
    }
    const outcome = await runSlot(decision, d1LogStore(env, u.id, now), async () => {
      const results = await Promise.all(
        subs.results.map(async (sub) => {
          const r = await sendPush(env, sub, { title: decision.title, body: decision.body, url: decision.deepLink, badge: decision.badge }, fetchImpl)
          if (r.gone) await env.DB.prepare('UPDATE subscriptions SET active = 0 WHERE id = ?').bind(sub.id).run() // 404/410
          return r
        }),
      )
      return { ok: results.some((r) => r.ok), gone: results.every((r) => r.gone) }
    })
    if (outcome === 'sent') report.sent++
    else skip(outcome)
  }
  return report
}
