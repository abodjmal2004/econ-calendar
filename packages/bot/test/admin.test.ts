import { describe, expect, it } from 'vitest'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adminKeyboard, adminText, broadcast, broadcastTargets, channelsKeyboard, channelsText, featuresText, usersPage, bannedText } from '../src/admin.js'
import { UserStore, defaultGlobal } from '../src/store.js'

async function freshStore(): Promise<UserStore> {
  const store = new UserStore(join(await mkdtemp(join(tmpdir(), 'econ-admin-')), 'store.json'))
  await store.load()
  return store
}

describe('admin store', () => {
  it('tracks admins and bans', async () => {
    const store = await freshStore()
    store.ensure(1, 'UTC', 15)
    await store.addAdmin(1)
    expect(store.isAdmin(1)).toBe(true)
    await store.ban(2)
    expect(store.isBanned(2)).toBe(true)
    await store.unban(2)
    expect(store.isBanned(2)).toBe(false)
    await store.removeAdmin(1)
    expect(store.isAdmin(1)).toBe(false)
  })

  it('summarises usage', async () => {
    const store = await freshStore()
    store.ensure(1, 'Asia/Amman', 15)
    store.ensure(2, 'UTC', 5)
    await store.update(1, { language: 'ar', digestEnabled: true })
    const summary = store.summary()
    expect(summary.users).toBe(2)
    expect(summary.started).toBe(2)
    expect(summary.arabic).toBe(1)
    expect(summary.digestsOn).toBe(1)
  })

  it('persists global switches', async () => {
    const store = await freshStore()
    expect(store.global()).toEqual(defaultGlobal())
    await store.updateGlobal({ maintenance: true, maintenanceText: 'back soon' })
    expect(store.global().maintenance).toBe(true)
    expect(store.global().maintenanceText).toBe('back soon')
  })
})

describe('admin views', () => {
  it('renders the dashboard with live numbers', async () => {
    const store = await freshStore()
    store.ensure(7, 'UTC', 15)
    await store.addAdmin(7)
    const text = adminText(store, undefined, 3720)
    expect(text).toContain('لوحة الإدارة')
    expect(text).toContain('<b>1</b>')
    expect(text).toContain('1h 2m')
  })

  it('paginates users', async () => {
    const store = await freshStore()
    for (let id = 1; id <= 10; id += 1) store.ensure(id, 'UTC', 15)
    const first = usersPage(store, 0)
    expect(first.pages).toBe(2)
    expect(first.keyboard.inline_keyboard.flat().length).toBeGreaterThan(8)
    const second = usersPage(store, 1)
    expect(second.page).toBe(1)
  })

  it('describes global features and banned users', async () => {
    const store = await freshStore()
    await store.ban(99)
    expect(featuresText(store)).toContain('الصيانة')
    expect(bannedText(store)).toContain('99')
    expect(adminKeyboard().inline_keyboard.flat().length).toBeGreaterThan(5)
  })
})

describe('admin channels', () => {
  const buttons = (keyboard: { inline_keyboard: unknown[][] }) =>
    keyboard.inline_keyboard.flat() as { text?: string; callback_data?: string }[]

  async function storeWithChannels(): Promise<UserStore> {
    const store = await freshStore()
    await store.ensureChannel(-1001, 42, 'Gold <Signals> & Co', 'channel', { timeZone: 'UTC', leadMinutes: 15 })
    await store.ensureChannel(-1002, 43, 'Amman Traders', 'group', { timeZone: 'Asia/Amman', leadMinutes: 15 })
    return store
  }

  it('defaults new channels to unpaused with no alert delivered yet', async () => {
    const store = await storeWithChannels()
    const channel = store.channel(-1001)
    expect(channel?.paused).toBe(false)
    expect(channel?.lastAlertAt).toBeNull()
    expect(store.channelStats()).toEqual({ total: 2, alertsOn: 2, paused: 0, lastAlertAt: null })
  })

  it('migrates channels stored before paused/lastAlertAt existed', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'econ-admin-')), 'store.json')
    await writeFile(file, JSON.stringify({
      version: 1,
      channels: {
        '-1001': {
          chatId: -1001, language: 'en', timeZone: 'UTC', impacts: ['high'], currencies: [],
          alertsEnabled: true, alertLeadMinutes: [15], digestEnabled: false, digestHour: 8,
          mutedUntil: null, createdAt: '2026-01-01T00:00:00.000Z', title: 'Legacy', type: 'channel',
          ownerId: 42, addedAt: '2026-01-01T00:00:00.000Z'
        }
      }
    }))
    const store = new UserStore(file)
    await store.load()
    expect(store.channel(-1001)?.paused).toBe(false)
    expect(store.channel(-1001)?.lastAlertAt).toBeNull()
  })

  it('tracks channel alert stats in channelStats and summary', async () => {
    const store = await storeWithChannels()
    await store.updateChannel(-1002, { alertsEnabled: false })
    await store.markChannelAlert(-1001, new Date('2026-12-07T13:30:00.000Z'))
    expect(store.channel(-1001)?.lastAlertAt).toBe('2026-12-07T13:30:00.000Z')
    expect(store.channelStats()).toEqual({ total: 2, alertsOn: 1, paused: 0, lastAlertAt: '2026-12-07T13:30:00.000Z' })
    const summary = store.summary()
    expect(summary.channels).toBe(2)
    expect(summary.channelAlertsOn).toBe(1)
    expect(summary.channelsPaused).toBe(0)
    expect(summary.lastChannelAlertAt).toBe('2026-12-07T13:30:00.000Z')
  })

  it('pauses and resumes a channel without deleting it or touching owner settings', async () => {
    const store = await storeWithChannels()
    const paused = await store.setChannelPaused(-1001, true)
    expect(paused?.paused).toBe(true)
    expect(store.channels()).toHaveLength(2)
    expect(store.channel(-1001)?.alertsEnabled).toBe(true)
    // Paused channels no longer count as alerts-on.
    expect(store.channelStats()).toEqual({ total: 2, alertsOn: 1, paused: 1, lastAlertAt: null })

    const resumed = await store.setChannelPaused(-1001, false)
    expect(resumed?.paused).toBe(false)
    expect(store.channelStats().alertsOn).toBe(2)
    expect(await store.setChannelPaused(-9999, true)).toBeUndefined()
  })

  it('shows channel stats on the dashboard', async () => {
    const store = await storeWithChannels()
    await store.markChannelAlert(-1002, new Date('2026-12-07T13:30:00.000Z'))
    await store.setChannelPaused(-1002, true)
    const text = adminText(store)
    expect(text).toContain('القنوات والجروبات')
    expect(text).toContain('مربوطة:')
    expect(text).toContain('2026-12-07 13:30')
    expect(buttons(adminKeyboard()).map(button => button.callback_data)).toContain('a:channels')
  })

  it('renders the channels section with escaped titles and pause switches', async () => {
    const store = await storeWithChannels()
    await store.markChannelAlert(-1001, new Date('2026-12-07T13:30:00.000Z'))
    const text = channelsText(store)
    expect(text).toContain('Gold &lt;Signals&gt; &amp; Co')
    expect(text).not.toContain('<Signals>')
    expect(text).toContain('2026-12-07 13:30')
    expect(text).toContain('<code>-1001</code>')

    const before = buttons(channelsKeyboard(store))
    const pauseButton = before.find(button => button.callback_data === 'a:chanpause:-1001')
    expect(pauseButton?.text).toContain('إيقاف مؤقت')

    await store.setChannelPaused(-1001, true)
    expect(channelsText(store)).toContain('موقوفة مؤقتًا')
    const after = buttons(channelsKeyboard(store))
    expect(after.find(button => button.callback_data === 'a:chanpause:-1001')?.text).toContain('استئناف')
    expect(after.map(button => button.callback_data)).toContain('a:panel')
  })

  it('shows an empty state when no channel is linked', async () => {
    const store = await freshStore()
    expect(channelsText(store)).toContain('لا توجد قنوات مربوطة بعد')
    expect(buttons(channelsKeyboard(store))).toHaveLength(1)
  })
})

describe('broadcast', () => {
  it('skips banned users and counts failures', async () => {
    const store = await freshStore()
    store.ensure(1, 'UTC', 15)
    store.ensure(2, 'UTC', 15)
    store.ensure(3, 'UTC', 15)
    await store.ban(3)
    expect(broadcastTargets(store)).toHaveLength(2)

    const sent: number[] = []
    const result = await broadcast(store, 'hello', async chatId => {
      if (chatId === 2) throw new Error('blocked by user')
      sent.push(chatId)
    }, { delayMs: 0 })
    expect(result).toEqual({ sent: 1, failed: 1, total: 2 })
    expect(sent).toEqual([1])
  })
})
