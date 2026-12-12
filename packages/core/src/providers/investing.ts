import { CURRENCY_COUNTRIES } from '../countries.js'
import { fetchText, type FetchTextOptions } from '../http.js'
import { cleanText, currencyCode, makeEventId, parseImpact, toUtcIso, zonedTimeToUtc } from '../normalize.js'
import type { CalendarProvider, EconomicEvent, Impact, ProviderContext } from '../types.js'

export const INVESTING_SOURCE = 'investing'

/** Alias for {@link INVESTING_SOURCE}. */
export const INVESTING_COM_SOURCE = INVESTING_SOURCE

/** The Investing.com economic calendar page whose table rows this provider reads. */
export const INVESTING_CALENDAR_PAGE = 'https://www.investing.com/economic-calendar'

/** Alias for {@link INVESTING_CALENDAR_PAGE}. */
export const INVESTING_ECONOMIC_CALENDAR_URL = INVESTING_CALENDAR_PAGE

/**
 * Timezone the wall-clock times in a snapshot are interpreted in by default.
 * Investing.com renders the calendar in the visitor's timezone, so pass the
 * timezone your snapshot was rendered in when it was not America/New_York.
 */
export const INVESTING_DEFAULT_TIME_ZONE = 'America/New_York'

export interface InvestingHtmlOptions {
  /** Timezone of the wall-clock times in the HTML. Defaults to America/New_York. */
  timeZone?: string
  /** Source label stored on each event. Defaults to `investing`. */
  source?: string
  /** Base used to resolve relative event links. Defaults to the calendar page. */
  baseUrl?: string
}

export interface InvestingOptions extends InvestingHtmlOptions {
  /** Calendar page URL to fetch, e.g. a proxy or mirror. Alias: `feedUrl`. */
  url?: string
  /** Alias for `url`. */
  feedUrl?: string
  /** User-supplied HTML snapshot. When set, no network request is made. Alias: `html`. */
  snapshot?: string
  /** Alias for `snapshot`. */
  html?: string
  /** Load the HTML yourself (file, browser snapshot, scraping proxy, ...). */
  loadHtml?: () => string | Promise<string>
  /** On-disk cache shared between runs. */
  cache?: { dir?: string; ttlMs?: number; disabled?: boolean }
}

export type InvestingProviderOptions = InvestingOptions
export type InvestingComOptions = InvestingOptions

// Investing.com country names that do not match the currency's own name.
const COUNTRY_CURRENCIES: Record<string, string> = {}
for (const [currency, country] of Object.entries(CURRENCY_COUNTRIES)) {
  if (!(country in COUNTRY_CURRENCIES)) COUNTRY_CURRENCIES[country] = currency
}
Object.assign(COUNTRY_CURRENCIES, {
  'Euro Zone': 'EUR',
  'Euro Area': 'EUR',
  EU: 'EUR',
  'United States': 'USD',
  US: 'USD',
  USA: 'USD',
  'United Kingdom': 'GBP',
  UK: 'GBP',
  'Great Britain': 'GBP'
})

const VALUE_PLACEHOLDERS = new Set(['-', '--', '---', 'n/a', 'na', 'not disclosed', 'pending'])

function cellHtml(row: string, token: string): string | null {
  // Token must stand alone: `bold` should not match `font-bold`, `act` not `actual`.
  const match = new RegExp(`<td\\b[^>]*class="[^"]*(?<![-\\w])${token}(?![-\\w])[^"]*"[^>]*>([\\s\\S]*?)</td>`, 'i').exec(row)
  return match?.[1] ?? null
}

function cellHtmlById(row: string, needle: string): string | null {
  const match = new RegExp(`<td\\b[^>]*id="[^"]*${needle}[^"]*"[^>]*>([\\s\\S]*?)</td>`, 'i').exec(row)
  return match?.[1] ?? null
}

/** Actual/forecast/previous cell text, with Investing.com placeholders mapped to null. */
function valueCell(row: string, classTokens: string[], idNeedle: string): string | null {
  let html: string | null = null
  for (const token of classTokens) {
    html = cellHtml(row, token)
    if (html !== null) break
  }
  if (html === null) html = cellHtmlById(row, idNeedle)
  if (html === null && idNeedle === 'actual') html = cellHtml(row, 'bold')
  const text = cleanText(html)
  if (text === null || VALUE_PLACEHOLDERS.has(text.toLowerCase())) return null
  return text
}

function impactFromBulls(text: string): Impact {
  const full = (text.match(/grayFullBullishIcon/g) ?? []).length
  if (full >= 3) return 'high'
  if (full === 2) return 'medium'
  if (full === 1) return 'low'
  return 'unknown'
}

function parseRowImpact(row: string, title: string): Impact {
  if (/holiday/i.test(title)) return 'holiday'
  const sentiment = cellHtml(row, 'sentiment') ?? cellHtml(row, 'volatility') ?? row
  const volatility = /title="([^"]*volatility[^"]*)"/i.exec(row)?.[1]
  if (volatility) {
    // Investing.com says "Moderate Volatility Expected" where the library says medium.
    if (/^moderate/i.test(volatility.trim())) return 'medium'
    const fromTitle = parseImpact(volatility)
    if (fromTitle !== 'unknown') return fromTitle
  }
  const marked = /data-(?:impact|importance)="([^"]+)"/i.exec(row)?.[1]
  if (marked) {
    const numeric = Number(marked)
    if (numeric === 3) return 'high'
    if (numeric === 2) return 'medium'
    if (numeric === 1) return 'low'
    const fromMark = parseImpact(marked)
    if (fromMark !== 'unknown') return fromMark
  }
  return impactFromBulls(sentiment)
}

interface HeaderDate {
  year: number
  month: number
  day: number
}

const MONTHS: Record<string, number> = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12
}

/** Date written in a `theDay` header row, e.g. "Monday, December 7, 2026". */
function parseHeaderDate(row: string): HeaderDate | null {
  const text = cleanText(row) ?? ''
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text)
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) }
  const named = /([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(text)
  const month = named?.[1] ? MONTHS[named[1].toLowerCase()] : undefined
  if (named && month) return { year: Number(named[3]), month, day: Number(named[2]) }
  return null
}

function validParts(year: number, month: number, day: number, hour: number, minute: number, second: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 && second >= 0 && second <= 59
}

/**
 * Event instant as a UTC ISO string. `data-event-datetime` wins: its
 * `YYYY/MM/DD HH:mm:ss` wall-clock form is read in `timeZone`, while an ISO
 * value with an offset is taken as-is. Without it, the time cell is combined
 * with the preceding date header row.
 */
function parseRowDate(row: string, header: HeaderDate | null, timeZone: string): string | null {
  const stamp = /data-event-datetime="([^"]+)"/i.exec(row)?.[1]?.trim()
  if (stamp) {
    const wall = /^(\d{4})[\/\-](\d{2})[\/\-](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(stamp)
    if (wall) {
      const [year, month, day, hour, minute, second] = [wall[1], wall[2], wall[3], wall[4] ?? '0', wall[5] ?? '0', wall[6] ?? '0'].map(Number)
      if (year !== undefined && month !== undefined && day !== undefined && hour !== undefined && minute !== undefined && second !== undefined && validParts(year, month, day, hour, minute, second)) {
        return zonedTimeToUtc(year, month, day, hour, minute, second, timeZone).toISOString()
      }
      return null
    }
    try {
      return toUtcIso(stamp)
    } catch {
      return null
    }
  }
  const epoch = /data-(?:event-)?timestamp="(\d+)"/i.exec(row)?.[1]
  if (epoch) {
    const numeric = Number(epoch)
    try {
      return toUtcIso(numeric < 1e12 ? numeric * 1000 : numeric)
    } catch {
      return null
    }
  }
  if (!header) return null
  const timeText = cleanText(cellHtml(row, 'time') ?? cellHtml(row, 'js-time'))
  if (timeText === null || /all day|tentative/i.test(timeText)) {
    return zonedTimeToUtc(header.year, header.month, header.day, 0, 0, 0, timeZone).toISOString()
  }
  const twelveHour = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])$/.exec(timeText)
  if (twelveHour) {
    let hour = Number(twelveHour[1])
    const minute = Number(twelveHour[2])
    if (twelveHour[3]?.toLowerCase() === 'pm' && hour < 12) hour += 12
    if (twelveHour[3]?.toLowerCase() === 'am' && hour === 12) hour = 0
    if (validParts(header.year, header.month, header.day, hour, minute, 0)) {
      return zonedTimeToUtc(header.year, header.month, header.day, hour, minute, 0, timeZone).toISOString()
    }
    return null
  }
  const twentyFourHour = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeText)
  if (twentyFourHour) {
    const [hour, minute, second] = [twentyFourHour[1], twentyFourHour[2], twentyFourHour[3]].map(value => Number(value ?? 0))
    if (hour !== undefined && minute !== undefined && second !== undefined && validParts(header.year, header.month, header.day, hour, minute, second)) {
      return zonedTimeToUtc(header.year, header.month, header.day, hour, minute, second, timeZone).toISOString()
    }
  }
  return null
}

function parseCountryAndCurrency(row: string): { country: string; currency: string } {
  const flagCell = cellHtml(row, 'flagCur')
  const country =
    cleanText(/<span\b[^>]*title="([^"]+)"[^>]*>/i.exec(flagCell ?? '')?.[1] ?? null) ??
    cleanText(/data-country(?:-name)?="([^"]+)"/i.exec(row)?.[1] ?? null) ??
    ''
  const marked = /data-(?:real-value|currency)="([A-Za-z]{3})"/i.exec(row)?.[1]
  if (marked) return { country, currency: currencyCode(marked) }
  const visible = cleanText(flagCell)?.match(/\b[A-Z]{3}\b/)?.[0]
  if (visible) return { country, currency: currencyCode(visible) }
  const derived = COUNTRY_CURRENCIES[country]
  return { country, currency: derived ? currencyCode(derived) : 'XXX' }
}

function resolveUrl(href: string | undefined, baseUrl: string): string | null {
  if (!href) return null
  try {
    return new URL(href, baseUrl).href
  } catch {
    return /^https?:\/\//i.test(href) ? href : null
  }
}

/**
 * Parse the classic Investing.com calendar table (`tr.js-event-item` rows in
 * `table#economicCalendarData`) from a saved page, a proxy response, or any
 * mirror that keeps the same classes. Rows that cannot be understood are
 * skipped instead of throwing. `forecast`, `previous` and `actual` keep
 * Investing.com's formatting; its displayed previous figure is the revised
 * one when a figure was revised. Results are sorted by UTC time.
 */
export function parseInvestingHtml(html: string, options: InvestingHtmlOptions = {}): EconomicEvent[] {
  const source = options.source ?? INVESTING_SOURCE
  const timeZone = options.timeZone ?? INVESTING_DEFAULT_TIME_ZONE
  const baseUrl = options.baseUrl ?? INVESTING_CALENDAR_PAGE
  const events: EconomicEvent[] = []
  let header: HeaderDate | null = null

  for (const match of html.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)) {
    const [, attrs = '', inner = ''] = match
    const row = match[0] ?? ''
    const isEventRow = /js-event-item|data-event-datetime\s*=/.test(attrs)
    if (!isEventRow) {
      if (/\b(?:theDay|tableHeader)\b/.test(attrs)) {
        header = parseHeaderDate(inner) ?? header
      }
      continue
    }

    const eventCell = cellHtml(inner, 'event')
    const anchor = /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i.exec(eventCell ?? '')
    const title = cleanText(anchor?.[2] ?? eventCell)
    const { country, currency } = parseCountryAndCurrency(inner)
    if (!title || currency === 'XXX') continue
    const date = parseRowDate(row, header, timeZone)
    if (!date) continue

    events.push({
      id: makeEventId(source, currency, title, date),
      title,
      currency,
      country,
      date,
      impact: parseRowImpact(inner, title),
      forecast: valueCell(inner, ['fore', 'forecast'], 'forecast'),
      previous: valueCell(inner, ['prev', 'previous'], 'previous'),
      actual: valueCell(inner, ['act', 'actual'], 'actual'),
      source,
      url: resolveUrl(anchor?.[1], baseUrl)
    })
  }
  return events.sort((a, b) => a.date.localeCompare(b.date))
}

/** Alias for {@link parseInvestingHtml}. */
export const parseInvestingComHtml = parseInvestingHtml

/**
 * Investing.com calendar provider.
 *
 * Investing.com has no public API for this calendar and fronts the page with
 * Cloudflare, so a plain fetch often gets a 403 or a JavaScript challenge.
 * Prefer a saved snapshot (`snapshot` / `parseInvestingHtml`) or your own
 * proxy (`url`), and keep the cache on. See the README "Data source" section.
 */
export class InvestingProvider implements CalendarProvider {
  readonly name = INVESTING_SOURCE

  constructor(private options: InvestingOptions = {}) {}

  async fetchEvents(context: ProviderContext = {}): Promise<EconomicEvent[]> {
    const parseOptions: InvestingHtmlOptions = { timeZone: this.options.timeZone, source: this.options.source, baseUrl: this.options.baseUrl }
    const snapshot = this.options.snapshot ?? this.options.html
    if (snapshot !== undefined) return parseInvestingHtml(snapshot, parseOptions)
    if (this.options.loadHtml) return parseInvestingHtml(await this.options.loadHtml(), parseOptions)

    const url = this.options.url ?? this.options.feedUrl ?? INVESTING_CALENDAR_PAGE
    const fetchOptions: FetchTextOptions = {
      timeoutMs: context.timeoutMs,
      userAgent: context.userAgent,
      fetch: context.fetch,
      cache: this.options.cache ?? { ttlMs: 10 * 60_000 }
    }
    const { text } = await fetchText(url, fetchOptions)
    return parseInvestingHtml(text, parseOptions)
  }
}

/** Alias for {@link InvestingProvider}. */
export const InvestingComProvider = InvestingProvider
