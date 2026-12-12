import { parse } from 'csv-parse/sync'
import { afterEach, expect, it, vi } from 'vitest'
import { EconCalendar } from '../src/calendar.js'
import { parseArgs, run } from '../src/cli.js'
import type { EconomicEvent } from '../src/types.js'

afterEach(() => vi.restoreAllMocks())

it('exports the selected events as readable CSV in the display timezone', async () => {
  const event: EconomicEvent = {
    id: 'fixture', date: '2030-01-02T01:15:00Z', title: 'Output, "revised"\nestimate',
    currency: 'USD', country: 'United States', impact: 'high',
    forecast: '1.5%', previous: null, actual: '0', source: 'fixture', url: null
  }
  vi.spyOn(EconCalendar.prototype, 'all').mockResolvedValue([event])
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2030-01-01T12:00:00Z'))
    const out = vi.fn(() => true)
    const err = vi.fn(() => true)
    const args = ['next', '1', '--format', 'csv', '--tz', 'America/New_York']
    expect(await run(args, { out, err })).toBe(0)
    const csv = out.mock.calls.flat().join('')
    expect(parse(csv)).toEqual([
      ['date', 'time', 'timezone', 'currency', 'impact', 'title', 'forecast', 'previous', 'actual'],
      ['2030-01-01', '20:15', 'America/New_York', 'USD', 'high', event.title, '1.5%', '', '0']
    ])
    out.mockClear()
    expect(await run([...args, '--currency', 'EUR'], { out, err })).toBe(0)
    expect(parse(out.mock.calls.flat().join(''))).toHaveLength(1)
    expect(err).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('rejects unsupported and conflicting output formats', () => {
  expect(() => parseArgs(['--format', 'xml'])).toThrow('--format expects csv')
  expect(() => parseArgs(['week', '--json', '--format', 'csv'])).toThrow('output mode')
})
