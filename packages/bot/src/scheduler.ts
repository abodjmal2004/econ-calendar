import type { EconomicEvent, Impact } from 'econ-calendar'
import type { UserSettings } from './store.js'

export interface DueReminder {
  event: EconomicEvent
  lead: number
  key: string
}

/** Does an event pass the user's impact and currency filters? */
export function matchesSettings(event: EconomicEvent, settings: UserSettings): boolean {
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
  settings: UserSettings,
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
export function digestDue(settings: UserSettings, now: Date, lastDigestDay: string | undefined, windowMs = 5 * 60_000): boolean {
  if (!settings.digestEnabled) return false
  if (settings.mutedUntil && settings.mutedUntil > now.getTime()) return false
  const day = localDay(now, settings.timeZone)
  if (lastDigestDay === day) return false
  const { hour, minute } = localHourMinute(now, settings.timeZone)
  if (hour !== settings.digestHour) return false
  return minute * 60_000 < windowMs
}

/** Events for the user's local day that pass their filters. */
export function digestEvents(events: EconomicEvent[], settings: UserSettings, now: Date): EconomicEvent[] {
  const day = localDay(now, settings.timeZone)
  return events
    .filter(event => matchesSettings(event, settings) && localDay(new Date(event.date), settings.timeZone) === day)
    .sort((a, b) => a.date.localeCompare(b.date))
}

export const IMPACT_CHOICES: Impact[] = ['high', 'medium', 'low']
export const LEAD_CHOICES = [5, 15, 30, 60]
