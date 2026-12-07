import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { EconomicEvent } from 'econ-calendar'
import { currencyName, formatAlertGroup, groupDue } from '../src/alerts.js'
import type { DueReminder } from '../src/scheduler.js'
import { UserStore, defaultSettings } from '../src/store.js'

const dirs: string[] = []
afterEach(async () => {
  for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true })
})

function event(patch: Partial<EconomicEvent> = {}): EconomicEvent {
  return {
    id: 'evt-1',
    title: 'Nonfarm Payrolls',
    currency: 'USD',
    impact: 'high',
    date: '2026-12-07T13:30:00.000Z',
    forecast: '180K',
    previous: '150K',
    ...patch
  } as EconomicEvent
}

function due(id: string, lead: number, patch: Partial<EconomicEvent> = {}): DueReminder {
  return { key: `${id}:${lead}`, lead, event: event({ id, ...patch }) }
}

describe('alerts', () => {
  it('groups events by currency and lead time', () => {
    const groups = groupDue([
      due('a', 5),
      due('b', 5, { title: 'Unemployment Rate' }),
      due('c', 5, { currency: 'EUR' }),
      due('d', 15)
    ])
    expect(groups).toHaveLength(3)
    expect(groups[0]!.events).toHaveLength(2)
  })

  it('formats an Arabic grouped alert with time and values', () => {
    const settings = defaultSettings(1, 'Asia/Amman', 5, 'ar')
    const text = formatAlertGroup({ currency: 'USD', lead: 5, events: [event(), event({ id: 'b', title: 'Unemployment Rate' })] }, settings)
    expect(text).toContain('#تنبيه')
    expect(text).toContain('الدولار الأمريكي')
    expect(text).toContain('بعد 5 دقائق')
    expect(text).toContain('Nonfarm Payrolls')
    expect(text).toContain('Unemployment Rate')
    expect(text).toContain('16:30')
    expect(text).toContain('التوقع: 180K')
  })

  it('falls back to the currency code in English', () => {
    const settings = defaultSettings(1, 'UTC', 15)
    const text = formatAlertGroup({ currency: 'USD', lead: 15, events: [event()] }, settings)
    expect(text).toContain('#ALERT')
    expect(text).toContain('USD high-impact news in 15 minutes')
    expect(currencyName('XXX')).toBe('XXX')
  })
})

describe('channel store', () => {
  it('registers, updates and removes a channel', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'econ-'))
    dirs.push(dir)
    const store = new UserStore(join(dir, 'store.json'))
    await store.load()

    const channel = await store.ensureChannel(-100123, 42, 'Gold Signals', 'channel', { timeZone: 'Asia/Amman', leadMinutes: 15 })
    expect(channel.ownerId).toBe(42)
    expect(store.channel(-100123)?.title).toBe('Gold Signals')
    expect(store.settingsForChat(-100123)?.alertLeadMinutes).toEqual([15])
    expect(store.summary().channels).toBe(1)

    const updated = await store.updateChannel(-100123, { impacts: ['high'] })
    expect(updated?.impacts).toEqual(['high'])
    expect(store.channels()).toHaveLength(1)

    await store.removeChannel(-100123)
    expect(store.channel(-100123)).toBeUndefined()
    expect(store.summary().channels).toBe(0)
  })

  it('keeps the first owner when the bot is re-added by someone else', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'econ-'))
    dirs.push(dir)
    const store = new UserStore(join(dir, 'store.json'))
    await store.load()
    await store.ensureChannel(-1009, 1, 'A', 'group', { timeZone: 'UTC', leadMinutes: 15 })
    const again = await store.ensureChannel(-1009, 2, 'B', 'group', { timeZone: 'UTC', leadMinutes: 15 })
    expect(again.ownerId).toBe(2)
    expect(again.title).toBe('B')
  })
})
