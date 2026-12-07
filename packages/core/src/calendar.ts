import { countryName } from './normalize.js'
import { ForexFactoryProvider } from './providers/forexfactory.js'
import type { EconCalendarOptions, EconomicEvent, EventQuery } from './types.js'

function toTime(value: Date | string | undefined, fallback: number): number {
  if (value === undefined) return fallback
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(time) ? fallback : time
}

/** Start of the local day for `date` (in the given IANA timezone). */
export function startOfDay(date: Date, timeZone?: string): Date {
  if (!timeZone) {
    const copy = new Date(date)
    copy.setHours(0, 0, 0, 0)
    return copy
  }
  const parts: Record<string, string> = {}
  for (const part of new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  const guess = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`)
  const offset = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(date)
    .find(part => part.type === 'timeZoneName')?.value
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(offset ?? '')
  if (!match) return guess
  const sign = match[1] === '-' ? -1 : 1
  const minutes = sign * (Number(match[2]) * 60 + Number(match[3]))
  return new Date(guess.getTime() - minutes * 60_000)
}

export function filterEvents(events: EconomicEvent[], query: EventQuery = {}): EconomicEvent[] {
  const from = query.from === undefined ? -Infinity : toTime(query.from, -Infinity)
  const to = query.to === undefined ? Infinity : toTime(query.to, Infinity)
  const impacts = query.impact && query.impact.length > 0 ? new Set(query.impact) : null
  const currencies = query.currencies && query.currencies.length > 0 ? new Set(query.currencies.map(code => code.toUpperCase())) : null
  const search = query.search?.toLowerCase().trim()

  return events.filter(event => {
    const time = new Date(event.date).getTime()
    if (time < from || time >= to) return false
    if (impacts && !impacts.has(event.impact)) return false
    if (currencies && !currencies.has(event.currency)) return false
    if (search && !event.title.toLowerCase().includes(search)) return false
    return true
  })
}

export function groupByDay(events: EconomicEvent[], timeZone?: string): Map<string, EconomicEvent[]> {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const groups = new Map<string, EconomicEvent[]>()
  for (const event of events) {
    const key = formatter.format(new Date(event.date))
    const list = groups.get(key) ?? []
    list.push(event)
    groups.set(key, list)
  }
  return groups
}

/**
 * High level client: fetch once, filter many times.
 *
 * ```ts
 * const calendar = new EconCalendar()
 * const high = await calendar.events({ impact: ['high'], currencies: ['USD'] })
 * ```
 */
export class EconCalendar {
  private provider
  private cache: { at: number; events: EconomicEvent[] } | null = null
  private options: EconCalendarOptions

  constructor(options: EconCalendarOptions = {}) {
    this.options = options
    this.provider =
      options.provider ??
      new ForexFactoryProvider({ cache: { dir: options.dir, ttlMs: options.ttlMs, disabled: options.disabled } })
  }

  /** Drop the in-memory cache so the next call refetches. */
  invalidate(): void {
    this.cache = null
  }

  /** All events from the provider, cached in memory for `ttlMs` (default 10 minutes). */
  async all(force = false): Promise<EconomicEvent[]> {
    const ttl = this.options.ttlMs ?? 10 * 60_000
    if (!force && this.cache && Date.now() - this.cache.at < ttl) return this.cache.events
    const events = await this.provider.fetchEvents({
      timeoutMs: this.options.timeoutMs,
      userAgent: this.options.userAgent,
      fetch: this.options.fetch
    })
    const normalized = events.map(event => ({
      ...event,
      country: event.country || countryName(event.currency)
    }))
    this.cache = { at: Date.now(), events: normalized }
    return normalized
  }

  async events(query: EventQuery = {}): Promise<EconomicEvent[]> {
    return filterEvents(await this.all(), query)
  }

  /** Events for the local day of `now`. */
  async today(now = new Date(), timeZone?: string): Promise<EconomicEvent[]> {
    const start = startOfDay(now, timeZone)
    const end = new Date(start.getTime() + 24 * 60 * 60_000)
    return this.events({ from: start, to: end })
  }

  /** The next events after `now`, sorted ascending. */
  async next(limit = 5, now = new Date()): Promise<EconomicEvent[]> {
    return (await this.events({ from: now })).slice(0, limit)
  }

  /** Next `count` days of events. */
  async upcoming(days = 7, now = new Date()): Promise<EconomicEvent[]> {
    return this.events({ from: now, to: new Date(now.getTime() + days * 24 * 60 * 60_000) })
  }
}
