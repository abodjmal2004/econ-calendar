import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseForexFactoryJson } from '../src/providers/forexfactory.js'
import { toRss, toRssDate } from '../src/rss.js'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const events = parseForexFactoryJson(JSON.parse(readFileSync(join(fixtures, 'ff-week.json'), 'utf8')))

const RFC822 = /^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/

describe('toRssDate', () => {
  it('formats an RFC 822 timestamp in UTC', () => {
    const date = new Date('2026-12-07T21:30:00.000Z')
    expect(toRssDate(date)).toBe('Mon, 07 Dec 2026 21:30:00 GMT')
    expect(toRssDate(new Date('2026-01-01T00:00:00.000Z'))).toBe('Thu, 01 Jan 2026 00:00:00 GMT')
  })
})

describe('toRss', () => {
  const xml = toRss(events)

  it('wraps events in a valid RSS 2.0 channel', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true)
    expect(xml).toContain('<rss version="2.0">')
    expect(xml).toContain('<channel>')
    expect(xml.endsWith('  </channel>\n</rss>\n')).toBe(true)
    expect(xml.match(/<item>/g)).toHaveLength(events.length)
    expect(xml.match(/<\/item>/g)).toHaveLength(events.length)
  })

  it('escapes XML in titles and descriptions', () => {
    const dirty = [
      {
        id: 'dirty1',
        title: 'CPI &amp; "GDP" <test>',
        currency: 'USD',
        country: 'United States',
        date: '2026-12-07T21:30:00.000Z',
        impact: 'high' as const,
        forecast: '0.3%',
        previous: '0.2%',
        actual: null,
        source: 'forexfactory',
        url: null
      }
    ]
    const out = toRss(dirty)
    expect(out).toContain('&amp;amp;')
    expect(out).toContain('&quot;')
    expect(out).toContain('&lt;')
    expect(out).toContain('&gt;')
  })

  it('uses stable GUIDs from event ids', () => {
    for (const event of events) {
      expect(xml).toContain(`<guid isPermaLink="false">${event.id}</guid>`)
    }
  })

  it('formats every pubDate as RFC 822', () => {
    const dates = [...xml.matchAll(/<pubDate>(.*?)<\/pubDate>/g)].map(match => match[1])
    // one channel pubDate plus one per item
    expect(dates).toHaveLength(events.length + 1)
    for (const date of dates) {
      expect(date).toMatch(RFC822)
    }
  })

  it('includes impact, currency and title in each item', () => {
    for (const event of events) {
      expect(xml).toContain(`<title>[${event.impact.toUpperCase()}] ${event.currency} ${event.title}</title>`)
      expect(xml).toContain(`<category>${event.currency}</category>`)
      expect(xml).toContain(`<pubDate>${toRssDate(new Date(event.date))}</pubDate>`)
    }
  })

  it('supports options: title, link, language and ttl', () => {
    const out = toRss(events.slice(0, 2), {
      title: 'My Feed',
      link: 'https://example.com',
      language: 'fr-fr',
      ttl: 60
    })
    expect(out).toContain('<title>My Feed</title>')
    expect(out).toContain('<link>https://example.com</link>')
    expect(out).toContain('<language>fr-fr</language>')
    expect(out).toContain('<ttl>60</ttl>')
  })

  it('produces stable output across runs', () => {
    expect(toRss(events)).toBe(xml)
  })
})
