import { createHash } from 'node:crypto'
import { countryFor } from './countries.js'
import type { Impact } from './types.js'

export function parseImpact(raw: unknown): Impact {
  const value = String(raw ?? '').toLowerCase().trim()
  if (value.startsWith('high') || value === 'red') return 'high'
  if (value.startsWith('med') || value === 'orange' || value === 'ora') return 'medium'
  if (value.startsWith('low') || value === 'yellow' || value === 'yel') return 'low'
  if (value.startsWith('holiday') || value.startsWith('bank')) return 'holiday'
  return 'unknown'
}

export function impactWeight(impact: Impact): number {
  return { high: 3, medium: 2, low: 1, holiday: 1, unknown: 0 }[impact]
}

export function makeEventId(source: string, currency: string, title: string, isoDate: string): string {
  return createHash('sha1').update(`${source}|${currency}|${title}|${isoDate}`).digest('hex').slice(0, 12)
}

export function cleanText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const text = value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 0 ? text : null
}

export function toUtcIso(value: Date | string | number): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${String(value)}`)
  return date.toISOString()
}

export function currencyCode(raw: unknown): string {
  const value = String(raw ?? '').trim().toUpperCase()
  return /^[A-Z]{3}$/.test(value) ? value : 'XXX'
}

export function countryName(currency: string): string {
  return countryFor(currency)
}

/** Offset of `timeZone` at the given instant, in milliseconds. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
  const parts: Record<string, number> = {}
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  const asUtc = Date.UTC(
    parts.year ?? 1970,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour === 24 ? 0 : parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0
  )
  return asUtc - instant.getTime()
}

/**
 * Convert a wall-clock time in `timeZone` to a UTC Date.
 * Handles DST by iterating on the offset until it is stable.
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): Date {
  const naive = Date.UTC(year, month - 1, day, hour, minute, second)
  let offset = zoneOffsetMs(new Date(naive), timeZone)
  let result = new Date(naive - offset)
  for (let i = 0; i < 2; i += 1) {
    const nextOffset = zoneOffsetMs(result, timeZone)
    if (nextOffset === offset) break
    offset = nextOffset
    result = new Date(naive - offset)
  }
  return result
}
