import { flagFor, iconFor } from './countries.js'
import { groupByDay } from './calendar.js'
import type { EconomicEvent, Impact } from './types.js'

export interface FormatOptions {
  /** IANA timezone used for the clock times. Defaults to the machine timezone. */
  timeZone?: string
  /** Show the forecast/previous columns. */
  showValues?: boolean
  /** 24h clock (default) or 12h with am/pm. */
  hour12?: boolean
}

export function formatTime(date: string | Date, options: FormatOptions = {}): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: options.timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: options.hour12 ?? false
  }).format(new Date(date))
}

export function formatDayLabel(date: string | Date, options: FormatOptions = {}): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: options.timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  }).format(new Date(date))
}

/** One line per event, Telegram-friendly. */
export function formatEvent(event: EconomicEvent, options: FormatOptions = {}): string {
  const time = formatTime(event.date, options)
  const flag = flagFor(event.currency)
  const values =
    options.showValues === false
      ? ''
      : [event.forecast ? `f:${event.forecast}` : '', event.actual ? `a:${event.actual}` : '', event.previous ? `p:${event.previous}` : '']
          .filter(Boolean)
          .join('  ')
  const suffix = values ? `\n    ${values}` : ''
  return `${time} ${iconFor(event.impact)} ${flag} ${event.currency} — ${event.title}${suffix}`
}

/** Grouped by local day with a header per day. */
export function formatEvents(events: EconomicEvent[], options: FormatOptions = {}): string {
  if (events.length === 0) return 'No events found.'
  const groups = groupByDay(events, options.timeZone)
  const blocks: string[] = []
  for (const [day, list] of groups) {
    blocks.push(`${formatDayLabel(`${day}T12:00:00Z`, options)}`)
    for (const event of list) blocks.push(formatEvent(event, options))
  }
  return blocks.join('\n')
}

const IMPACT_LABEL: Record<Impact, string> = {
  high: 'High impact',
  medium: 'Medium impact',
  low: 'Low impact',
  holiday: 'Holiday',
  unknown: 'Unrated'
}

/** Countdown such as `in 12m` or `in 3h 05m`. */
export function formatCountdown(target: Date | string, now = new Date()): string {
  const diff = new Date(target).getTime() - now.getTime()
  if (diff <= 0) return 'now'
  const totalMinutes = Math.round(diff / 60_000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `in ${minutes}m`
  return `in ${hours}h ${String(minutes).padStart(2, '0')}m`
}

/** Compact reminder text used by the bot before an event. */
export function formatReminder(event: EconomicEvent, minutesBefore: number, options: FormatOptions = {}): string {
  const when = formatTime(event.date, options)
  const values = [
    event.forecast ? `Forecast: ${event.forecast}` : null,
    event.previous ? `Previous: ${event.previous}` : null
  ]
    .filter(Boolean)
    .join(' · ')
  const lines = [
    `${iconFor(event.impact)} ${IMPACT_LABEL[event.impact]} in ${minutesBefore} min`,
    `${flagFor(event.currency)} ${event.currency} · ${event.title}`,
    `Time: ${when}${options.timeZone ? ` (${options.timeZone})` : ''}`
  ]
  if (values) lines.push(values)
  return lines.join('\n')
}
