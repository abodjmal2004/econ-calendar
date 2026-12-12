import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { EconCalendar } from '../src/calendar.js'
import { configToArgs, loadConfig, parseArgs, run } from '../src/cli.js'
import type { Config } from '../src/cli.js'
import type { EconomicEvent } from '../src/types.js'

afterEach(() => vi.restoreAllMocks())

async function tempDirs(): Promise<{ home: string; cwd: string; clean: () => Promise<void> }> {
  const home = await mkdtemp(join(tmpdir(), 'econ-home-'))
  const cwd = await mkdtemp(join(tmpdir(), 'econ-cwd-'))
  return { home, cwd, clean: () => Promise.all([rm(home, { recursive: true, force: true }), rm(cwd, { recursive: true, force: true })]).then(() => undefined) }
}

it('merges home and current directory config, with the current directory winning', async () => {
  const { home, cwd, clean } = await tempDirs()
  try {
    await writeFile(join(home, 'econ-calendar.config.json'), JSON.stringify({ tz: 'Europe/London', impact: ['high'], currency: ['USD'], limit: 5 }))
    await writeFile(join(cwd, '.econ-calendarrc'), JSON.stringify({ tz: 'Asia/Amman', currency: ['EUR'] }))
    await expect(loadConfig({ cwd, home })).resolves.toEqual({
      tz: 'Asia/Amman',
      impact: ['high'],
      currency: ['EUR'],
      limit: 5
    })
  } finally {
    await clean()
  }
})

it('prefers econ-calendar.config.json over .econ-calendarrc in the same directory', async () => {
  const { home, cwd, clean } = await tempDirs()
  try {
    await writeFile(join(cwd, 'econ-calendar.config.json'), JSON.stringify({ tz: 'Europe/London' }))
    await writeFile(join(cwd, '.econ-calendarrc'), JSON.stringify({ tz: 'Asia/Amman' }))
    await expect(loadConfig({ cwd, home })).resolves.toEqual({ tz: 'Europe/London' })
  } finally {
    await clean()
  }
})

it('lets CLI flags override config values', async () => {
  const config: Config = { tz: 'Asia/Amman', impact: ['high'], currency: ['USD'], search: 'CPI', limit: 3 }
  const parsed = parseArgs([
    ...configToArgs(config),
    '--tz', 'Europe/London',
    '--impact', 'low',
    '--currency', 'GBP',
    '--search', 'GDP',
    '--limit', '7'
  ])
  expect(parsed.tz).toBe('Europe/London')
  expect(parsed.impact).toEqual(['low'])
  expect(parsed.currency).toEqual(['GBP'])
  expect(parsed.search).toBe('GDP')
  expect(parsed.limit).toBe(7)
})

it('uses config files in run and applies CLI overrides', async () => {
  const { home, cwd, clean } = await tempDirs()
  const event = (id: string, impact: EconomicEvent['impact'], currency: string): EconomicEvent => ({
    id,
    date: '2030-01-02T01:15:00Z',
    title: id,
    currency,
    country: currency === 'USD' ? 'United States' : 'Euro area',
    impact,
    forecast: null,
    previous: null,
    actual: null,
    source: 'fixture',
    url: null
  })
  vi.spyOn(EconCalendar.prototype, 'all').mockResolvedValue([
    event('high-usd', 'high', 'USD'),
    event('low-eur', 'low', 'EUR')
  ])
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2030-01-01T12:00:00Z'))
    await writeFile(join(home, 'econ-calendar.config.json'), JSON.stringify({ impact: ['high'], tz: 'Europe/London' }))
    await writeFile(join(cwd, '.econ-calendarrc'), JSON.stringify({ currency: ['USD'], tz: 'Asia/Amman' }))

    const out = vi.fn(() => true)
    const err = vi.fn(() => true)

    expect(await run(['next', '5', '--json'], { out, err }, { cwd, home })).toBe(0)
    expect(JSON.parse(out.mock.calls.flat().join('')).map((item: EconomicEvent) => item.id)).toEqual(['high-usd'])

    out.mockClear()
    expect(await run(['next', '5', '--json', '--impact', 'low', '--currency', 'EUR'], { out, err }, { cwd, home })).toBe(0)
    expect(JSON.parse(out.mock.calls.flat().join('')).map((item: EconomicEvent) => item.id)).toEqual(['low-eur'])
    expect(err).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
    await clean()
  }
})
