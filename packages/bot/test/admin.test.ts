import { describe, expect, it } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adminKeyboard, adminText, broadcast, broadcastTargets, featuresText, usersPage, bannedText } from '../src/admin.js'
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
