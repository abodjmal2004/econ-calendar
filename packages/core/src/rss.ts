import type { EconomicEvent } from './types.js'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Format a Date as an RFC 822 timestamp, e.g. Mon, 07 Dec 2026 21:30:00 GMT. */
export function toRssDate(date: Date): string {
  return `${DAYS[date.getUTCDay()]}, ${pad(date.getUTCDate())} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} GMT`
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

export interface RssOptions {
  /** Feed title. Defaults to "Economic calendar". */
  title?: string
  /** Feed link. Defaults to the project homepage. */
  link?: string
  /** Feed description. */
  description?: string
  /** Language code, e.g. en-us. Defaults to "en-us". */
  language?: string
  /** Cache TTL in minutes. */
  ttl?: number
  /** Timestamp used for lastBuildDate/pubDate. Defaults to now. */
  now?: Date
}

/** Render events as an RSS 2.0 feed (RFC 822 dates, stable GUIDs from event ids). */
export function toRss(events: EconomicEvent[], options: RssOptions = {}): string {
  const now = options.now ?? new Date()
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    `    <title>${escapeXml(options.title ?? 'Economic calendar')}</title>`,
    `    <link>${escapeXml(options.link ?? 'https://github.com/abodjmal2004/econ-calendar')}</link>`,
    `    <description>${escapeXml(options.description ?? 'Economic calendar events from ForexFactory')}</description>`,
    `    <language>${escapeXml(options.language ?? 'en-us')}</language>`,
    `    <lastBuildDate>${toRssDate(now)}</lastBuildDate>`,
    `    <pubDate>${toRssDate(now)}</pubDate>`
  ]
  if (options.ttl && Number.isFinite(options.ttl) && options.ttl > 0) {
    lines.push(`    <ttl>${Math.floor(options.ttl)}</ttl>`)
  }

  for (const event of events) {
    const start = new Date(event.date)
    const details = [
      `Impact: ${event.impact}`,
      event.forecast ? `Forecast: ${event.forecast}` : null,
      event.previous ? `Previous: ${event.previous}` : null,
      event.actual ? `Actual: ${event.actual}` : null,
      event.url ? `Source: ${event.url}` : null
    ]
      .filter(Boolean)
      .join(' | ')
    lines.push(
      '    <item>',
      `      <title>${escapeXml(`[${event.impact.toUpperCase()}] ${event.currency} ${event.title}`)}</title>`,
      `      <link>${escapeXml(event.url ?? 'https://www.forexfactory.com/')}</link>`,
      `      <guid isPermaLink="false">${escapeXml(event.id)}</guid>`,
      `      <pubDate>${toRssDate(start)}</pubDate>`,
      `      <description>${escapeXml(details)}</description>`,
      `      <category>${escapeXml(event.currency)}</category>`,
      '    </item>'
    )
  }

  lines.push('  </channel>', '</rss>')
  return `${lines.join('\n')}\n`
}
