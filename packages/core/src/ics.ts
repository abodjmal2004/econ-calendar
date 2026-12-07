import type { EconomicEvent } from './types.js'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function toIcsDate(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** Fold long lines at 74 characters as required by RFC 5545. */
function fold(line: string): string {
  if (line.length <= 74) return line
  const parts: string[] = []
  let rest = line
  parts.push(rest.slice(0, 74))
  rest = rest.slice(74)
  while (rest.length > 0) {
    parts.push(` ${rest.slice(0, 73)}`)
    rest = rest.slice(73)
  }
  return parts.join('\r\n')
}

export interface IcsOptions {
  calendarName?: string
  /** How long each event lasts. Defaults to 15 minutes. */
  durationMinutes?: number
  now?: Date
}

/** Render events as an RFC 5545 calendar file (importable by Google/Apple/Outlook). */
export function toIcs(events: EconomicEvent[], options: IcsOptions = {}): string {
  const duration = (options.durationMinutes ?? 15) * 60_000
  const stamp = toIcsDate(options.now ?? new Date())
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//econ-calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(options.calendarName ?? 'Economic calendar')}`
  ]

  for (const event of events) {
    const start = new Date(event.date)
    const details = [
      `Impact: ${event.impact}`,
      event.forecast ? `Forecast: ${event.forecast}` : null,
      event.previous ? `Previous: ${event.previous}` : null,
      event.actual ? `Actual: ${event.actual}` : null,
      event.url
    ]
      .filter(Boolean)
      .join('\\n')
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.id}@econ-calendar`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toIcsDate(start)}`,
      `DTEND:${toIcsDate(new Date(start.getTime() + duration))}`,
      `SUMMARY:${escapeText(`[${event.impact.toUpperCase()}] ${event.currency} ${event.title}`)}`,
      `DESCRIPTION:${escapeText(details)}`,
      `CATEGORIES:${escapeText(event.currency)}`,
      'END:VEVENT'
    )
  }

  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
