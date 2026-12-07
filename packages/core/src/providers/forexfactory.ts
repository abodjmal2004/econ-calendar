import { fetchText, type FetchTextOptions } from '../http.js'
import { cleanText, currencyCode, makeEventId, parseImpact, toUtcIso, zonedTimeToUtc } from '../normalize.js'
import type { CalendarProvider, EconomicEvent, ProviderContext } from '../types.js'

export const FOREXFACTORY_SOURCE = 'forexfactory'

/**
 * Public weekly feed that powers ForexFactory's own embeddable calendar.
 * It returns one week of events with forecast/previous values.
 */
export const FF_WEEKLY_FEED = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'

/** Calendar page, used as an HTML fallback (often behind Cloudflare). */
export const FF_CALENDAR_PAGE = 'https://www.forexfactory.com/calendar?day=thisweek'

interface RawFeedEvent {
  title?: unknown
  country?: unknown
  date?: unknown
  impact?: unknown
  forecast?: unknown
  previous?: unknown
  actual?: unknown
  url?: unknown
}

export interface ForexFactoryOptions {
  /** Override the feed URL, e.g. to use a proxy or a saved snapshot. */
  feedUrl?: string
  /** Also fetch the calendar page and merge HTML results. */
  useHtmlFallback?: boolean
  /** Timezone ForexFactory uses for the wall-clock times in its HTML. */
  htmlTimeZone?: string
  /** On-disk cache shared between runs. */
  cache?: { dir?: string; ttlMs?: number; disabled?: boolean }
}

function weekVersion(now = new Date()): number {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const monday = new Date(day)
  monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return Math.floor(monday.getTime() / 1000)
}

/** Parse the weekly JSON feed into normalized events. */
export function parseForexFactoryJson(input: unknown, source = FOREXFACTORY_SOURCE): EconomicEvent[] {
  if (!Array.isArray(input)) throw new Error('ForexFactory feed did not return an array')
  const events: EconomicEvent[] = []
  for (const raw of input as RawFeedEvent[]) {
    if (!raw || typeof raw !== 'object') continue
    const title = cleanText(typeof raw.title === 'string' ? raw.title : null)
    const currency = currencyCode(raw.country)
    if (!title || currency === 'XXX') continue
    let date: string
    try {
      date = toUtcIso(String(raw.date))
    } catch {
      continue
    }
    events.push({
      id: makeEventId(source, currency, title, date),
      title,
      currency,
      country: '',
      date,
      impact: parseImpact(raw.impact),
      forecast: cleanText(typeof raw.forecast === 'string' ? raw.forecast : null),
      previous: cleanText(typeof raw.previous === 'string' ? raw.previous : null),
      actual: cleanText(typeof raw.actual === 'string' ? raw.actual : null),
      source,
      url: typeof raw.url === 'string' ? raw.url : null
    })
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}

const IMPACT_CLASSES: Record<string, string> = {
  'ff-impact-red': 'high',
  'ff-impact-ora': 'medium',
  'ff-impact-yel': 'low',
  'ff-impact-gry': 'low',
  'ff-impact-blu': 'holiday'
}

function decode(value: string): string {
  return (
    cleanText(value) ??
    ''
  )
}

function cell(row: string, name: string): string | null {
  const match = new RegExp(`<td[^>]*calendar__${name}[^>]*>([\\s\\S]*?)</td>`, 'i').exec(row)
  return match ? decode(match[1] ?? '') || null : null
}

/**
 * Parse the classic `calendar__row` table markup.
 * Works for saved pages, proxies and any mirror that keeps the same classes.
 */
export function parseForexFactoryHtml(html: string, options: { timeZone?: string; source?: string } = {}): EconomicEvent[] {
  const source = options.source ?? `${FOREXFACTORY_SOURCE}-html`
  const timeZone = options.timeZone ?? 'America/New_York'
  const events: EconomicEvent[] = []

  for (const match of html.matchAll(/<tr\b[^>]*class="[^"]*calendar__row[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = match[0]
    const currency = currencyCode(cell(row, 'currency'))
    const title = cleanText(/calendar__event-title[^>]*>([\s\S]*?)<\/(?:span|a|td)>/i.exec(row)?.[1] ?? cell(row, 'event'))
    if (!title || currency === 'XXX') continue

    const stamp = /data-event-datetime="([^"]+)"/i.exec(row)?.[1] ?? ''
    const stampMatch = /^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(stamp.trim())
    if (!stampMatch) continue
    const [, y, mo, d, h, mi, s] = stampMatch
    const date = zonedTimeToUtc(Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s), timeZone).toISOString()

    const impactClass = Object.keys(IMPACT_CLASSES).find(name => row.includes(`icon--${name}`))
    events.push({
      id: makeEventId(source, currency, title, date),
      title,
      currency,
      country: '',
      date,
      impact: impactClass ? parseImpact(IMPACT_CLASSES[impactClass]) : 'unknown',
      forecast: cell(row, 'forecast'),
      previous: cell(row, 'previous'),
      actual: cell(row, 'actual'),
      source,
      url: null
    })
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}

function mergeEvents(primary: EconomicEvent[], secondary: EconomicEvent[]): EconomicEvent[] {
  const seen = new Set(primary.map(event => `${event.currency}|${event.title}|${event.date}`))
  const merged = [...primary]
  for (const event of secondary) {
    const key = `${event.currency}|${event.title}|${event.date}`
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(event)
  }
  return merged.sort((a, b) => a.date.localeCompare(b.date))
}

export class ForexFactoryProvider implements CalendarProvider {
  readonly name = FOREXFACTORY_SOURCE

  constructor(private options: ForexFactoryOptions = {}) {}

  async fetchEvents(context: ProviderContext = {}): Promise<EconomicEvent[]> {
    const fetchOptions: FetchTextOptions = {
      timeoutMs: context.timeoutMs,
      userAgent: context.userAgent,
      fetch: context.fetch,
      cache: this.options.cache ?? { ttlMs: 10 * 60_000 }
    }
    const feedUrl = this.options.feedUrl ?? `${FF_WEEKLY_FEED}?version=${weekVersion()}`
    const events = parseForexFactoryJson(JSON.parse((await fetchText(feedUrl, fetchOptions)).text))

    if (!this.options.useHtmlFallback) return events

    try {
      const html = await fetchText(this.options.feedUrl ?? FF_CALENDAR_PAGE, fetchOptions)
      return mergeEvents(events, parseForexFactoryHtml(html.text, { timeZone: this.options.htmlTimeZone }))
    } catch {
      return events
    }
  }
}
