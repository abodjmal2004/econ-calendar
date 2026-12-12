import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EconCalendar, EconomicEvent } from 'econ-calendar'
import { digestDue, dueReminders, localDay, matchesSettings } from '../src/scheduler.js'
import { UserStore, defaultSettings } from '../src/store.js'
import { runTick } from '../src/index.js'
import { digestText, impactKeyboard, leadKeyboard, reminderText, settingsKeyboard } from '../src/bot.js'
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

  it('builds keyboards with the expected callbacks', () => {
    const settings = defaultSettings(1, 'UTC', 15)
    const flat = (keyboard: { inline_keyboard: unknown[][] }) =>
      (keyboard.inline_keyboard.flat() as { callback_data?: string }[]).map(button => button.callback_data)
    expect(flat(settingsKeyboard(settings))).toContain('s:alerts')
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
})
