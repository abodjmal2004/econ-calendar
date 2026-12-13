import type { EconomicEvent, Impact } from 'econ-calendar'
import type { BotSettings } from './store.js'

export interface DueReminder {
  event: EconomicEvent
  lead: number
  key: string
}

/** Does an event pass the user's impact and currency filters? */
export function matchesSettings(event: EconomicEvent, settings: BotSettings): boolean {
  if (!settings.impacts.includes(event.impact)) return false
  if (settings.currencies.length > 0 && !settings.currencies.includes(event.currency)) return false
  return true
}

export function reminderKey(event: EconomicEvent, lead: number): string {
  return `${event.id}:${lead}`
}

/**
 * Reminders that became due since the previous tick.
 * A reminder is due when `now` is inside [eventTime - lead, eventTime - lead + window).
 */
export function dueReminders(
  events: EconomicEvent[],
  settings: BotSettings,
  now: Date,
  wasSent: (key: string) => boolean,
  windowMs = 90_000
): DueReminder[] {
  if (!settings.alertsEnabled) return []
  if (settings.mutedUntil && settings.mutedUntil > now.getTime()) return []
  const due: DueReminder[] = []
  const nowMs = now.getTime()
  for (const event of events) {
    if (!matchesSettings(event, settings)) continue
    const eventMs = new Date(event.date).getTime()
    if (Number.isNaN(eventMs)) continue
    if (eventMs < nowMs) continue
    for (const lead of settings.alertLeadMinutes) {
      const target = eventMs - lead * 60_000
      if (nowMs < target || nowMs >= target + windowMs) continue
      const key = reminderKey(event, lead)
      if (wasSent(key)) continue
      due.push({ event, lead, key })
    }
  }
  return due.sort((a, b) => a.event.date.localeCompare(b.event.date))
}

export interface DueResult {
  event: EconomicEvent
  /** Actual minus forecast when both are numeric, otherwise null. */
  surprise: number | null
  key: string
}

export function resultKey(event: EconomicEvent): string {
  return `${event.id}:result`
}

/**
 * Parse a calendar value such as `0.3%`, `-1.5`, `180K` or `1,234.5`.
 * Returns null for empty or non-numeric values. K/M/B/T scale to units.
 */
export function numericValue(value: string | null | undefined): number | null {
  if (!value) return null
  const cleaned = value.trim().replace(/,/g, '').replace(/\s+/g, '')
  const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(%|[KMBT])?$/i.exec(cleaned)
  if (!match) return null
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return null
  const suffix = (match[2] ?? '').toUpperCase()
  const multiplier = suffix === 'K' ? 1_000 : suffix === 'M' ? 1_000_000 : suffix === 'B' ? 1_000_000_000 : suffix === 'T' ? 1_000_000_000_000 : 1
  return amount * multiplier
}

/** Actual minus forecast, when both values are numeric. */
export function surpriseFor(event: EconomicEvent): number | null {
  const actual = numericValue(event.actual)
  const forecast = numericValue(event.forecast)
  if (actual === null || forecast === null) return null
  return actual - forecast
}

/**
 * Results that became due since the previous tick: released events with an
 * actual value, inside the lookback window so enabling the switch does not
 * replay the whole week. The default window is one day, which also covers
 * the feed cache delaying an actual value by a few minutes.
 */
export function dueResults(
  events: EconomicEvent[],
  settings: BotSettings,
  now: Date,
  wasSent: (key: string) => boolean,
  windowMs = 24 * 60 * 60_000
): DueResult[] {
  if (!settings.resultsEnabled) return []
  if (settings.mutedUntil && settings.mutedUntil > now.getTime()) return []
  const due: DueResult[] = []
  const nowMs = now.getTime()
  for (const event of events) {
    if (!matchesSettings(event, settings)) continue
    if (!event.actual?.trim()) continue
    const eventMs = new Date(event.date).getTime()
    if (Number.isNaN(eventMs)) continue
    if (eventMs > nowMs) continue
    if (Number.isFinite(windowMs) && nowMs - eventMs > windowMs) continue
    const key = resultKey(event)
    if (wasSent(key)) continue
    due.push({ event, surprise: surpriseFor(event), key })
  }
  return due.sort((a, b) => a.event.date.localeCompare(b.event.date))
}

export function localDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export function localHourMinute(date: Date, timeZone: string): { hour: number; minute: number } {
  const parts: Record<string, number> = {}
  for (const part of new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return { hour: (parts.hour ?? 0) % 24, minute: parts.minute ?? 0 }
}

/**
 * Should the daily digest go out now? True once per local day, within a small
 * window after the configured hour so a restart does not spam users.
 */
export function digestDue(settings: BotSettings, now: Date, lastDigestDay: string | undefined, windowMs = 5 * 60_000): boolean {
  if (!settings.digestEnabled) return false
  if (settings.mutedUntil && settings.mutedUntil > now.getTime()) return false
  const day = localDay(now, settings.timeZone)
  if (lastDigestDay === day) return false
  const { hour, minute } = localHourMinute(now, settings.timeZone)
  if (hour !== settings.digestHour) return false
  return minute * 60_000 < windowMs
}

/** Local weekday index (0 = Sunday) of a date in the given time zone. */
export function localWeekday(date: Date, timeZone: string): number {
  return new Date(`${localDay(date, timeZone)}T12:00:00Z`).getUTCDay()
}

/**
 * Should the weekly report go out now? True once per local day, within a small
 * window after the configured hour, when the local weekday matches.
 */
export function weeklyDue(settings: BotSettings, now: Date, lastWeeklyDay: string | undefined, windowMs = 5 * 60_000): boolean {
  if (!settings.weeklyEnabled) return false
  if (settings.mutedUntil && settings.mutedUntil > now.getTime()) return false
  if (localWeekday(now, settings.timeZone) !== settings.weeklyDay) return false
  const day = localDay(now, settings.timeZone)
  if (lastWeeklyDay === day) return false
  const { hour, minute } = localHourMinute(now, settings.timeZone)
  if (hour !== settings.weeklyHour) return false
  return minute * 60_000 < windowMs
}

/** Events for the next 7 local days that pass the user's filters. */
export function weeklyEvents(events: EconomicEvent[], settings: BotSettings, now: Date): EconomicEvent[] {
  const today = localDay(now, settings.timeZone)
  const end = new Date(`${today}T12:00:00Z`)
  end.setUTCDate(end.getUTCDate() + 7)
  const endDay = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timeZone }).format(end)
  const week: EconomicEvent[] = []
  for (const event of events) {
    if (!matchesSettings(event, settings)) continue
    if (Number.isNaN(new Date(event.date).getTime())) continue
    const day = localDay(new Date(event.date), settings.timeZone)
    if (day < today || day >= endDay) continue
    week.push(event)
  }
  return week.sort((a, b) => a.date.localeCompare(b.date))
}

/** Events for the user's local day that pass their filters. */
export function digestEvents(events: EconomicEvent[], settings: BotSettings, now: Date): EconomicEvent[] {
  const day = localDay(now, settings.timeZone)
  return events
    .filter(event => matchesSettings(event, settings) && localDay(new Date(event.date), settings.timeZone) === day)
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Weekday names, indexed like `weeklyDay` (0 = Sunday). */
export const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** Parse a weekday name (sun) or number (0-6). */
export function parseWeekday(value: string): number | undefined {
  if ((WEEKDAY_NAMES as readonly string[]).includes(value)) return (WEEKDAY_NAMES as readonly string[]).indexOf(value)
  const day = Number(value)
  if (Number.isInteger(day) && day >= 0 && day <= 6) return day
  return undefined
}

export const IMPACT_CHOICES: Impact[] = ['high', 'medium', 'low']
export const LEAD_CHOICES = [5, 15, 30, 60]
