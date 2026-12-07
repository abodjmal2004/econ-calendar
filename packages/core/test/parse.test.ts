import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parseForexFactoryHtml, parseForexFactoryJson } from '../src/providers/forexfactory.js'
import { parseImpact, zonedTimeToUtc, makeEventId } from '../src/normalize.js'

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')

describe('parseForexFactoryJson', () => {
  const feed = JSON.parse(readFileSync(join(fixtures, 'ff-week.json'), 'utf8'))

  it('normalizes every event', () => {
    const events = parseForexFactoryJson(feed)
    expect(events.length).toBe(feed.length)
    for (const event of events) {
      expect(event.date).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
      expect(event.currency).toMatch(/^[A-Z]{3}$/)
      expect(event.id).toHaveLength(12)
      expect(['high', 'medium', 'low', 'holiday', 'unknown']).toContain(event.impact)
    }
  })

  it('sorts events chronologically and keeps the timezone offset', () => {
    const events = parseForexFactoryJson(feed)
    const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date))
    expect(events).toEqual(sorted)
    const bailey = events.find(event => event.title.includes('Bailey'))
    expect(bailey?.date).toBe('2026-12-07T09:15:00.000Z')
  })

  it('skips malformed rows instead of throwing', () => {
    const events = parseForexFactoryJson([
      { title: 'OK', country: 'USD', date: '2026-12-07T13:30:00-05:00', impact: 'High' },
      { title: 'Bad date', country: 'EUR', date: 'not a date' },
      { country: 'GBP', date: '2026-12-07T13:30:00Z' },
      null
    ])
    expect(events).toHaveLength(1)
    expect(events[0]?.title).toBe('OK')
  })

  it('rejects a non-array payload', () => {
    expect(() => parseForexFactoryJson({})).toThrow(/array/)
  })
})

describe('parseForexFactoryHtml', () => {
  const html = readFileSync(join(fixtures, 'ff.html'), 'utf8')

  it('extracts rows with impact, values and UTC times', () => {
    const events = parseForexFactoryHtml(html)
    expect(events).toHaveLength(4)
    const cpi = events.find(event => event.title === 'CPI m/m')
    expect(cpi).toMatchObject({ currency: 'USD', impact: 'high', forecast: '0.3%', previous: '0.2%', actual: '0.4%' })
    // 16:30 New York (EST) is 21:30 UTC
    expect(cpi?.date).toBe('2026-12-07T21:30:00.000Z')
    expect(events.find(event => event.title.includes('Bailey'))?.impact).toBe('medium')
    expect(events.find(event => event.title.includes('Crude'))?.impact).toBe('low')
  })

  it('returns nothing for a page without calendar rows', () => {
    expect(parseForexFactoryHtml('<html><body>nope</body></html>')).toEqual([])
  })
})

describe('normalize', () => {
  it('maps impact strings', () => {
    expect(parseImpact('High')).toBe('high')
    expect(parseImpact('medium')).toBe('medium')
    expect(parseImpact('Holiday')).toBe('holiday')
    expect(parseImpact('')).toBe('unknown')
  })

  it('converts zoned wall-clock time with DST awareness', () => {
    expect(zonedTimeToUtc(2026, 7, 1, 12, 0, 0, 'America/New_York').toISOString()).toBe('2026-07-01T16:00:00.000Z')
    expect(zonedTimeToUtc(2026, 12, 7, 12, 0, 0, 'America/New_York').toISOString()).toBe('2026-12-07T17:00:00.000Z')
  })

  it('builds stable ids', () => {
    const a = makeEventId('ff', 'USD', 'CPI', '2026-12-07T21:30:00.000Z')
    expect(a).toBe(makeEventId('ff', 'USD', 'CPI', '2026-12-07T21:30:00.000Z'))
    expect(a).not.toBe(makeEventId('ff', 'USD', 'CPI', '2026-12-08T21:30:00.000Z'))
  })
})
