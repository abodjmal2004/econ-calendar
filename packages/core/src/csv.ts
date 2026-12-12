import { formatTime } from './format.js'
import type { EconomicEvent } from './types.js'

function csvField(value: string | null): string {
  if (value === null) return ''
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function toCsv(events: EconomicEvent[], timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const lines = ['date,time,timezone,currency,impact,title,forecast,previous,actual']
  for (const event of events) {
    const instant = new Date(event.date)
    lines.push([
      day.format(instant), formatTime(instant, { timeZone }), timeZone, event.currency, event.impact,
      event.title, event.forecast, event.previous, event.actual
    ].map(csvField).join(','))
  }
  return lines.join('\r\n') + '\r\n'
}
