import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EconCalendar, EconomicEvent } from 'econ-calendar'
import { digestDue, dueReminders, dueResults, localDay, matchesSettings, numericValue, resultKey, surpriseFor } from '../src/scheduler.js'
import { UserStore, defaultSettings } from '../src/store.js'
import { runTick } from '../src/index.js'
import { digestText, impactKeyboard, leadKeyboard, reminderText, resultText, settingsKeyboard } from '../src/bot.js'
import type { BotLike } from '../src/bot.js'
import type { BotConfig } from '../src/config.js'

const NOW = new Date('2026-12-07T10:00:00Z')

function event(overrides: Partial<EconomicEvent> = {}): EconomicEvent {
  return {
    id: 'evt1',
    title: 'CPI m/m',
    currency: 'USD',
    country: 'United States',
    date: new Date(NOW.getTime() + 15 * 60_000).toISOString(),
    impact: 'high',
    forecast: '0.3%',
    previous: '0.2%',
    actual: null,
    source: 'forexfactory',
    url: null,
    ...overrides
  }
}

const config: BotConfig = {
  token: '123:abc',
  defaultTimeZone: 'UTC',
  dataDir: '',
  tickMs: 30_000,
  alertWindowMs: 90_000,
  allowedUsers: [],
  defaultLeadMinutes: 15,
  adminIds: [],
  defaultLanguage: 'en',
  logLevel: 'error'
}

describe('dueReminders', () => {
  const settings = { ...defaultSettings(1, 'UTC', 15) }

  it('fires when the lead time is reached', () => {
    const due = dueReminders([event()], settings, NOW, () => false)
    expect(due).toHaveLength(1)
    expect(due[0]?.lead).toBe(15)
    expect(due[0]?.key).toBe('evt1:15')
  })

  it('does not fire twice', () => {
    expect(dueReminders([event()], settings, NOW, key => key === 'evt1:15')).toEqual([])
  })

  it('respects the alert window', () => {
    const late = new Date(NOW.getTime() + 5 * 60_000)
    expect(dueReminders([event()], settings, late, () => false)).toEqual([])
  })

  it('honours filters, the master switch and mute', () => {
    expect(dueReminders([event({ impact: 'low' })], settings, NOW, () => false)).toEqual([])
    expect(dueReminders([event()], { ...settings, alertsEnabled: false }, NOW, () => false)).toEqual([])
    expect(dueReminders([event()], { ...settings, mutedUntil: NOW.getTime() + 60_000 }, NOW, () => false)).toEqual([])
    expect(dueReminders([event()], { ...settings, currencies: ['EUR'] }, NOW, () => false)).toEqual([])
    expect(dueReminders([event()], { ...settings, currencies: ['USD'] }, NOW, () => false)).toHaveLength(1)
  })

  it('matches only configured impacts', () => {
    expect(matchesSettings(event({ impact: 'medium' }), settings)).toBe(false)
    expect(matchesSettings(event(), settings)).toBe(true)
  })
})

describe('dueResults', () => {
  const settings = { ...defaultSettings(1, 'UTC', 15), resultsEnabled: true }
  const released = (overrides: Partial<EconomicEvent> = {}) =>
    event({ date: new Date(NOW.getTime() - 5 * 60_000).toISOString(), actual: '0.5%', ...overrides })

  it('fires for a past event with an actual value and reports the surprise', () => {
    const due = dueResults([released()], settings, NOW, () => false)
    expect(due).toHaveLength(1)
    expect(due[0]?.key).toBe('evt1:result')
    expect(resultKey(released())).toBe('evt1:result')
    expect(due[0]?.surprise).toBeCloseTo(0.2)
  })

  it('ignores future events, events without an actual value and old events', () => {
    expect(dueResults([event({ actual: '0.5%' })], settings, NOW, () => false)).toEqual([])
    expect(dueResults([released({ actual: null })], settings, NOW, () => false)).toEqual([])
    expect(dueResults([released({ actual: '  ' })], settings, NOW, () => false)).toEqual([])
    const twoHoursAgo = released({ date: new Date(NOW.getTime() - 2 * 60 * 60_000).toISOString() })
    expect(dueResults([twoHoursAgo], settings, NOW, () => false, 60 * 60_000)).toEqual([])
    expect(dueResults([twoHoursAgo], settings, NOW, () => false)).toHaveLength(1)
  })

  it('is off by default and does not fire twice', () => {
    expect(defaultSettings(1, 'UTC', 15).resultsEnabled).toBe(false)
    expect(dueResults([released()], { ...settings, resultsEnabled: false }, NOW, () => false)).toEqual([])
    expect(dueResults([released()], settings, NOW, key => key === 'evt1:result')).toEqual([])
  })

  it('honours filters and mute, and keeps a null surprise for non-numeric forecasts', () => {
    expect(dueResults([released({ impact: 'low' })], settings, NOW, () => false)).toEqual([])
    expect(dueResults([released()], { ...settings, currencies: ['EUR'] }, NOW, () => false)).toEqual([])
    expect(dueResults([released()], { ...settings, mutedUntil: NOW.getTime() + 60_000 }, NOW, () => false)).toEqual([])
    const due = dueResults([released({ forecast: 'N/A' })], settings, NOW, () => false)
    expect(due).toHaveLength(1)
    expect(due[0]?.surprise).toBeNull()
  })

  it('parses numeric values with percent and K/M suffixes', () => {
    expect(numericValue('0.3%')).toBe(0.3)
    expect(numericValue('180K')).toBe(180_000)
    expect(numericValue('-1.5')).toBe(-1.5)
    expect(numericValue('1,234.5')).toBe(1234.5)
    expect(numericValue('N/A')).toBeNull()
    expect(numericValue(null)).toBeNull()
    expect(surpriseFor(released({ actual: '210K', forecast: '180K' }))).toBe(30_000)
  })
})

describe('digest', () => {
  it('is due once per local day inside the window', () => {
    const settings = { ...defaultSettings(1, 'Asia/Amman', 15), digestEnabled: true, digestHour: 8 }
    const at = new Date('2026-12-07T05:01:00Z') // 08:01 in Amman
    expect(digestDue(settings, at, undefined)).toBe(true)
    expect(digestDue(settings, at, localDay(at, 'Asia/Amman'))).toBe(false)
    expect(digestDue({ ...settings, digestEnabled: false }, at, undefined)).toBe(false)
    expect(digestDue(settings, new Date('2026-12-07T05:20:00Z'), undefined)).toBe(false)
  })

  it('renders a digest with events for the local day', () => {
    const settings = { ...defaultSettings(1, 'UTC', 15), impacts: ['high' as const] }
    const text = digestText([event()], settings, NOW)
    expect(text).toContain('CPI m/m')
    expect(text).toContain('2026-12-07')
  })
})

describe('messages', () => {
  it('formats reminders with forecast and time', () => {
    const settings = defaultSettings(1, 'Asia/Amman', 15)
    const text = reminderText(event(), 15, settings)
    expect(text).toContain('USD')
    expect(text).toContain('15 minutes')
    expect(text).toContain('Forecast: 0.3%')
    expect(text).toContain('Asia/Amman')
  })

  it('formats a result with actual, forecast and surprise', () => {
    const settings = defaultSettings(1, 'Asia/Amman', 15)
    const text = resultText(event({ actual: '0.5%' }), settings)
    expect(text).toContain('Result')
    expect(text).toContain('USD')
    expect(text).toContain('CPI m/m')
    expect(text).toContain('Actual: <code>0.5%</code>')
    expect(text).toContain('Forecast: <code>0.3%</code>')
    expect(text).toContain('Surprise: <code>+0.2%</code>')

    const kilo = resultText(event({ actual: '210K', forecast: '180K' }), settings)
    expect(kilo).toContain('Surprise: <code>+30K</code>')

    const noForecast = resultText(event({ actual: '0.5%', forecast: null }), settings)
    expect(noForecast).toContain('Actual: <code>0.5%</code>')
    expect(noForecast).not.toContain('Surprise')
  })

  it('builds keyboards with the expected callbacks', () => {
    const settings = defaultSettings(1, 'UTC', 15)
    const flat = (keyboard: { inline_keyboard: unknown[][] }) =>
      (keyboard.inline_keyboard.flat() as { callback_data?: string }[]).map(button => button.callback_data)
    expect(flat(settingsKeyboard(settings))).toContain('s:alerts')
    expect(flat(settingsKeyboard(settings))).toContain('s:results')
    expect(flat(impactKeyboard(settings))).toContain('s:impact:high')
    expect(flat(leadKeyboard(settings))).toContain('s:lead:15')
  })
})

describe('UserStore', () => {
  let dir = ''
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'econ-bot-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('creates, updates and persists settings', async () => {
    const file = join(dir, 'store.json')
    const store = new UserStore(file)
    await store.load()
    const created = store.ensure(42, 'Asia/Amman', 15)
    expect(created.language).toBe('en')
    expect(created.resultsEnabled).toBe(false)
    await store.update(42, { language: 'ar', alertLeadMinutes: [5, 15] })
    await store.markSent(['evt1:5'], Date.now())

    const reloaded = new UserStore(file)
    await reloaded.load()
    expect(reloaded.get(42)?.language).toBe('ar')
    expect(reloaded.get(42)?.alertLeadMinutes).toEqual([5, 15])
    expect(reloaded.wasSent('evt1:5')).toBe(true)
    expect(JSON.parse(await readFile(file, 'utf8')).version).toBe(1)
  })

  it('prunes old reminder keys', async () => {
    const store = new UserStore(join(dir, 'store.json'))
    await store.load()
    await store.markSent(['old'], Date.now() - 4 * 86_400_000)
    await store.markSent(['fresh'])
    expect(store.prune()).toBe(1)
    expect(store.wasSent('fresh')).toBe(true)
    expect(store.wasSent('old')).toBe(false)
  })
})

describe('runTick', () => {
  it('sends each reminder once and records it', async () => {
    const store = new UserStore(join(await mkdtemp(join(tmpdir(), 'econ-tick-')), 'store.json'))
    await store.load()
    store.ensure(7, 'UTC', 15)
    const sent: string[] = []
    const calendar = { all: async () => [event()] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => sent.push(text) } } as unknown as BotLike

    const first = await runTick({ bot, store, calendar, config, now: NOW })
    expect(first.reminders).toBe(1)
    expect(sent).toHaveLength(1)

    const second = await runTick({ bot, store, calendar, config, now: NOW })
    expect(second.reminders).toBe(0)
    expect(sent).toHaveLength(1)
  })

  it('records the last channel alert and stays silent while the channel is paused', async () => {
    const store = new UserStore(join(await mkdtemp(join(tmpdir(), 'econ-tick-')), 'store.json'))
    await store.load()
    await store.ensureChannel(-1001, 42, 'Gold Signals', 'channel', { timeZone: 'UTC', leadMinutes: 15 })
    const sentTo: number[] = []
    const calendar = { all: async () => [event()] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (chat: number) => { sentTo.push(chat) } } } as unknown as BotLike

    await store.setChannelPaused(-1001, true)
    const pausedTick = await runTick({ bot, store, calendar, config, now: NOW })
    expect(pausedTick.reminders).toBe(0)
    expect(sentTo).toEqual([])
    expect(store.channel(-1001)?.lastAlertAt).toBeNull()
    expect(store.channels()).toHaveLength(1)

    await store.setChannelPaused(-1001, false)
    const tick = await runTick({ bot, store, calendar, config, now: NOW })
    expect(tick.reminders).toBe(1)
    expect(sentTo).toEqual([-1001])
    expect(store.channel(-1001)?.lastAlertAt).toBe(NOW.toISOString())
  })

  it('sends the digest to users who enabled it', async () => {
    const store = new UserStore(join(await mkdtemp(join(tmpdir(), 'econ-digest-')), 'store.json'))
    await store.load()
    store.ensure(8, 'UTC', 15)
    await store.update(8, { digestEnabled: true, digestHour: 10 })
    const sent: string[] = []
    const calendar = { all: async () => [event()] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => sent.push(text) } } as unknown as BotLike

    const result = await runTick({ bot, store, calendar, config, now: new Date('2026-12-07T10:01:00Z') })
    expect(result.digests).toBe(1)
    expect(sent[0]).toContain('CPI')
  })

  it('sends each result once to users who enabled it', async () => {
    const store = new UserStore(join(await mkdtemp(join(tmpdir(), 'econ-results-')), 'store.json'))
    await store.load()
    store.ensure(9, 'UTC', 15)
    await store.update(9, { resultsEnabled: true })
    const sent: string[] = []
    const released = event({ date: new Date(NOW.getTime() - 5 * 60_000).toISOString(), actual: '0.5%' })
    const calendar = { all: async () => [released] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => sent.push(text) } } as unknown as BotLike

    const first = await runTick({ bot, store, calendar, config, now: NOW })
    expect(first.results).toBe(1)
    expect(sent).toHaveLength(1)
    expect(sent[0]).toContain('Actual: <code>0.5%</code>')
    expect(sent[0]).toContain('Surprise: <code>+0.2%</code>')
    expect(store.wasSent('evt1:result')).toBe(true)

    const second = await runTick({ bot, store, calendar, config, now: NOW })
    expect(second.results).toBe(0)
    expect(sent).toHaveLength(1)
  })

  it('does not send results by default', async () => {
    const store = new UserStore(join(await mkdtemp(join(tmpdir(), 'econ-results-off-')), 'store.json'))
    await store.load()
    store.ensure(10, 'UTC', 15)
    const sent: string[] = []
    const released = event({ date: new Date(NOW.getTime() - 5 * 60_000).toISOString(), actual: '0.5%' })
    const calendar = { all: async () => [released] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => sent.push(text) } } as unknown as BotLike

    const result = await runTick({ bot, store, calendar, config, now: NOW })
    expect(result.results).toBe(0)
    expect(sent).toHaveLength(0)
  })
})
