import { describe, expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import type { EconomicEvent } from 'econ-calendar'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { EconCalendar } from 'econ-calendar'
import { localDay, localWeekday, parseWeekday, weeklyDue, weeklyEvents } from '../src/scheduler.js'
import { defaultSettings } from '../src/store.js'
import { runTick } from '../src/index.js'
import type { BotLike } from '../src/bot.js'
import type { BotConfig } from '../src/config.js'
import { UserStore } from '../src/store.js'
import { settingsKeyboard, weeklyKeyboard } from '../src/ui.js'
import { weeklyText } from '../src/bot.js'

const NOW = new Date('2026-12-06T18:01:00Z') // Sunday 18:01 UTC

function event(overrides: Partial<EconomicEvent> = {}): EconomicEvent {
  return {
    id: 'e1',
    title: 'CPI m/m',
    currency: 'USD',
    country: 'United States',
    date: new Date(NOW.getTime() + 60_000).toISOString(),
    impact: 'high',
    forecast: '0.3%',
    previous: '0.2%',
    actual: null,
    source: 'forexfactory',
    url: null,
    ...overrides
  }
}

function settings(overrides: Record<string, unknown> = {}): ReturnType<typeof defaultSettings> {
  return { ...defaultSettings(1, 'UTC', 15), weeklyEnabled: true, weeklyDay: 0, weeklyHour: 18, ...overrides }
}

describe('weekly settings', () => {
  it('defaults weeklyEnabled to off, day to Sunday and hour to 18', () => {
    const created = defaultSettings(1, 'UTC', 15)
    expect(created.weeklyEnabled).toBe(false)
    expect(created.weeklyDay).toBe(0)
    expect(created.weeklyHour).toBe(18)
  })
})

describe('parseWeekday and localWeekday', () => {
  it('parses names and numbers', () => {
    expect(parseWeekday('sun')).toBe(0)
    expect(parseWeekday('sat')).toBe(6)
    expect(parseWeekday('3')).toBe(3)
    expect(parseWeekday('nope')).toBeUndefined()
  })

  it('computes the local weekday index', () => {
    expect(localWeekday(NOW, 'UTC')).toBe(0)
    expect(localWeekday(new Date('2026-12-07T18:01:00Z'), 'UTC')).toBe(1)
  })
})

describe('weeklyDue', () => {
  it('is due on the configured weekday inside the hour window', () => {
    expect(weeklyDue(settings(), NOW, undefined)).toBe(true)
  })

  it('does not fire twice for the same local day', () => {
    expect(weeklyDue(settings(), NOW, localDay(NOW, 'UTC'))).toBe(false)
  })

  it('requires the configured weekday and hour', () => {
    expect(weeklyDue(settings({ weeklyDay: 1 }), NOW, undefined)).toBe(false)
    expect(weeklyDue(settings({ weeklyHour: 19 }), NOW, undefined)).toBe(false)
  })

  it('respects the enabled switch and mute', () => {
    expect(weeklyDue({ ...settings(), weeklyEnabled: false }, NOW, undefined)).toBe(false)
    expect(weeklyDue(settings({ mutedUntil: NOW.getTime() + 60_000 }), NOW, undefined)).toBe(false)
  })
})

describe('weeklyEvents', () => {
  const now = new Date('2026-12-06T10:00:00Z')
  const list: EconomicEvent[] = [
    event({ id: 'a', date: new Date(now.getTime() + 60_000).toISOString() }),
    event({ id: 'b', impact: 'low', date: new Date(now.getTime() + 120_000).toISOString() }),
    event({ id: 'c', currency: 'EUR', date: new Date(now.getTime() + 180_000).toISOString() }),
    event({ id: 'd', date: new Date(now.getTime() + 8 * 24 * 60 * 60_000).toISOString() })
  ]
  const filtered = settings({ impacts: ['high'], currencies: ['USD'] })

  it('keeps only the next 7 days that pass the filters', () => {
    const events = weeklyEvents(list, filtered, now)
    expect(events.map(item => item.id)).toEqual(['a'])
  })
})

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

describe('runTick weekly', () => {
  async function setupStore() {
    const dir = await mkdtemp(join(tmpdir(), 'econ-weekly-'))
    const store = new UserStore(join(dir, 'store.json'))
    await store.load()
    return store
  }

  it('sends the weekly report once and records the day', async () => {
    const store = await setupStore()
    store.ensure(9, 'UTC', 15)
    await store.update(9, { weeklyEnabled: true, weeklyDay: 0, weeklyHour: 18 })
    const sent: string[] = []
    const calendar = { all: async () => [event()] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => { sent.push(text) } } } as unknown as BotLike
    const now = new Date('2026-12-06T18:01:00Z')

    const first = await runTick({ bot, store, calendar, config, now })
    expect(first.weeklys).toBe(1)
    expect(sent[0]).toContain('CPI m/m')

    const second = await runTick({ bot, store, calendar, config, now })
    expect(second.weeklys).toBe(0)
    expect(sent).toHaveLength(1)
  })

  it('skips the weekly report while muted', async () => {
    const store = await setupStore()
    store.ensure(9, 'UTC', 15)
    await store.update(9, { weeklyEnabled: true, weeklyDay: 0, weeklyHour: 18, mutedUntil: Date.now() + 60_000 })
    const sent: string[] = []
    const calendar = { all: async () => [event()] } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => { sent.push(text) } } } as unknown as BotLike
    const result = await runTick({ bot, store, calendar, config, now: new Date('2026-12-06T18:01:00Z') })
    expect(result.weeklys).toBe(0)
    expect(sent).toHaveLength(0)
  })

  it('respects the impact and currency filters in the weekly list', async () => {
    const store = await setupStore()
    store.ensure(9, 'UTC', 15)
    await store.update(9, { weeklyEnabled: true, weeklyDay: 0, weeklyHour: 18, impacts: ['high'], currencies: ['USD'] })
    const filtered: EconomicEvent[] = [event({ id: 'low', impact: 'low' })]
    const sent: string[] = []
    const calendar = { all: async () => filtered } as unknown as EconCalendar
    const bot = { api: { sendMessage: async (_chat: number, text: string) => { sent.push(text) } } } as unknown as BotLike
    const result = await runTick({ bot, store, calendar, config, now: new Date('2026-12-06T18:01:00Z') })
    expect(result.weeklys).toBe(1)
    expect(sent[0]).not.toContain('CPI m/m')
  })
})

describe('weekly UI', () => {
  const s = defaultSettings(5, 'UTC', 15)
  const flat = (keyboard: { inline_keyboard: unknown[][] }) =>
    (keyboard.inline_keyboard.flat() as { callback_data?: string }[]).map(button => button.callback_data)

  it('settings keyboard has a weekly row', () => {
    expect(flat(settingsKeyboard(s))).toContain('s:weekly')
  })

  it('weekly keyboard offers the days and an off action', () => {
    const callbacks = flat(weeklyKeyboard(s))
    expect(callbacks).toContain('s:weekly:0')
    expect(callbacks).toContain('s:weekly:6')
    expect(callbacks).toContain('s:weekly:off')
  })

  it('weeklyText renders the grouped list with the weekly title', () => {
    const text = weeklyText([event()], s, NOW)
    expect(text).toContain('Weekly overview')
    expect(text).toContain('CPI m/m')
  })
})
