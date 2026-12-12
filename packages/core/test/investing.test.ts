import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { EconCalendar } from '../src/calendar.js'
import { InvestingProvider, parseInvestingHtml } from '../src/providers/investing.js'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const html = readFileSync(join(fixtures, 'investing.html'), 'utf8')

describe('parseInvestingHtml', () => {
  it('normalizes rows into UTC events and skips malformed ones', () => {
    const events = parseInvestingHtml(html)
    // The fixture has 8 event rows: 1 bad datetime, 1 without a currency.
    expect(events).toHaveLength(6)
    for (const event of events) {
      expect(event.date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
      expect(event.currency).toMatch(/^[A-Z]{3}$/)
      expect(event.id).toHaveLength(12)
      expect(event.source).toBe('investing')
    }
    expect(events.map(event => event.title)).toEqual([
      'Italian Bank Holiday',
      'German Final Manufacturing PMI',
      'BOE Gov Bailey Speaks',
      'Nonfarm Payrolls',
      'Fed Chair Powell Speaks',
      'CPI m/m'
    ])
    expect(events).toEqual([...events].sort((a, b) => a.date.localeCompare(b.date)))
  })

  it('reads actual, forecast and previous values and resolves event links', () => {
    const events = parseInvestingHtml(html)
    const cpi = events.find(event => event.title === 'CPI m/m')
    expect(cpi).toMatchObject({
      currency: 'USD',
      country: 'United States',
      impact: 'high',
      forecast: '0.3%',
      previous: '0.2%',
      actual: '0.4%',
      url: 'https://www.investing.com/economic-indicators/core-cpi-m-m-56'
    })
    // 16:30 New York (EST) is 21:30 UTC
    expect(cpi?.date).toBe('2026-12-07T21:30:00.000Z')

    const nfp = events.find(event => event.title === 'Nonfarm Payrolls')
    expect(nfp).toMatchObject({ actual: '180K', forecast: '165K', impact: 'high' })
    // The displayed previous figure is the revised one (177K, originally 175K).
    expect(nfp?.previous).toBe('177K')
  })

  it('maps bulls and volatility titles to impact levels', () => {
    const events = parseInvestingHtml(html)
    expect(events.find(event => event.title === 'German Final Manufacturing PMI')?.impact).toBe('low')
    // No filled bulls, but the sentiment cell says "Moderate Volatility Expected".
    expect(events.find(event => event.title === 'BOE Gov Bailey Speaks')?.impact).toBe('medium')
    expect(events.find(event => event.title === 'Fed Chair Powell Speaks')?.impact).toBe('high')
    const holiday = events.find(event => event.title === 'Italian Bank Holiday')
    expect(holiday?.impact).toBe('holiday')
    // "-" placeholders become null, never the string "-".
    expect(holiday).toMatchObject({ actual: null, forecast: null, previous: null })
  })

  it('derives the currency from the country when the row shows none', () => {
    const bailey = parseInvestingHtml(html).find(event => event.title === 'BOE Gov Bailey Speaks')
    expect(bailey).toMatchObject({ currency: 'GBP', country: 'United Kingdom' })
  })

  it('falls back to the date header row and time cell without data-event-datetime', () => {
    const powell = parseInvestingHtml(html).find(event => event.title === 'Fed Chair Powell Speaks')
    // Header says Monday, December 7, 2026 and the time cell says 10:00AM (EST).
    expect(powell?.date).toBe('2026-12-07T15:00:00.000Z')
  })

  it('interprets wall-clock times in the configured timezone', () => {
    const events = parseInvestingHtml(html, { timeZone: 'UTC' })
    expect(events.find(event => event.title === 'CPI m/m')?.date).toBe('2026-12-07T16:30:00.000Z')
    expect(events.find(event => event.title === 'Italian Bank Holiday')?.date).toBe('2026-12-07T00:00:00.000Z')
  })

  it('returns nothing for a page without calendar rows', () => {
    expect(parseInvestingHtml('<html><body>nope</body></html>')).toEqual([])
  })
})

describe('InvestingProvider', () => {
  it('parses a user-supplied snapshot without any network request', async () => {
    const provider = new InvestingProvider({ snapshot: html })
    expect(provider.name).toBe('investing')
    const failingFetch = vi.fn(async () => {
      throw new Error('must not fetch')
    })
    const events = await provider.fetchEvents({ fetch: failingFetch as unknown as typeof fetch })
    expect(failingFetch).not.toHaveBeenCalled()
    expect(events).toHaveLength(6)
    expect(events.find(event => event.title === 'CPI m/m')?.actual).toBe('0.4%')
  })

  it('fetches through a proxy URL when no snapshot is given', async () => {
    const seen: string[] = []
    const fakeFetch = vi.fn(async (url: string | URL | Request) => {
      seen.push(String(url))
      return new Response(html, { status: 200 })
    })
    const provider = new InvestingProvider({ url: 'https://proxy.example.test/economic-calendar', cache: { disabled: true } })
    const events = await provider.fetchEvents({ fetch: fakeFetch as unknown as typeof fetch })
    expect(seen).toEqual(['https://proxy.example.test/economic-calendar'])
    expect(events).toHaveLength(6)
  })

  it('plugs into EconCalendar like any other provider', async () => {
    const calendar = new EconCalendar({ provider: new InvestingProvider({ snapshot: html }) })
    const high = await calendar.events({ impact: ['high'] })
    expect(high.map(event => event.title)).toEqual(['Nonfarm Payrolls', 'Fed Chair Powell Speaks', 'CPI m/m'])
    expect(high[0]).toMatchObject({ currency: 'USD', country: 'United States', source: 'investing' })
  })
})
