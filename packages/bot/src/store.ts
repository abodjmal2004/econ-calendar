import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Impact } from 'econ-calendar'

export interface UserSettings {
  chatId: number
  language: 'ar' | 'en'
  timeZone: string
  /** Impact levels that trigger reminders and appear in the digest. */
  impacts: Impact[]
  /** Currencies to follow. Empty means all. */
  currencies: string[]
  /** Master switch for event reminders. */
  alertsEnabled: boolean
  /** Minutes before the event to remind. */
  alertLeadMinutes: number[]
  /** Daily digest switch. */
  digestEnabled: boolean
  /** Local hour (0-23) of the digest. */
  digestHour: number
  mutedUntil: number | null
  createdAt: string
}

export interface StoreData {
  version: 1
  users: Record<string, UserSettings>
  /** Keys of reminders already sent, pruned after 3 days. */
  sent: Record<string, number>
  /** Last digest day per chat, e.g. { "42": "2026-12-07" }. */
  digests: Record<string, string>
}

export function defaultSettings(chatId: number, timeZone: string, leadMinutes: number): UserSettings {
  return {
    chatId,
    language: 'en',
    timeZone,
    impacts: ['high'],
    currencies: [],
    alertsEnabled: true,
    alertLeadMinutes: [leadMinutes],
    digestEnabled: false,
    digestHour: 8,
    mutedUntil: null,
    createdAt: new Date().toISOString()
  }
}

function emptyStore(): StoreData {
  return { version: 1, users: {}, sent: {}, digests: {} }
}

export class UserStore {
  private data: StoreData = emptyStore()
  private loaded = false
  private saving: Promise<void> = Promise.resolve()

  constructor(private file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Partial<StoreData>
      this.data = { ...emptyStore(), ...raw, users: raw.users ?? {}, sent: raw.sent ?? {}, digests: raw.digests ?? {} }
    } catch {
      this.data = emptyStore()
    }
    this.loaded = true
  }

  get size(): number {
    return Object.keys(this.data.users).length
  }

  get(chatId: number): UserSettings | undefined {
    return this.data.users[String(chatId)]
  }

  ensure(chatId: number, timeZone: string, leadMinutes: number): UserSettings {
    const existing = this.get(chatId)
    if (existing) return existing
    const settings = defaultSettings(chatId, timeZone, leadMinutes)
    this.data.users[String(chatId)] = settings
    void this.save()
    return settings
  }

  all(): UserSettings[] {
    return Object.values(this.data.users)
  }

  async update(chatId: number, patch: Partial<UserSettings>): Promise<UserSettings | undefined> {
    const current = this.get(chatId)
    if (!current) return undefined
    const next = { ...current, ...patch, chatId }
    this.data.users[String(chatId)] = next
    await this.save()
    return next
  }

  async remove(chatId: number): Promise<void> {
    delete this.data.users[String(chatId)]
    await this.save()
  }

  wasSent(key: string): boolean {
    return this.data.sent[key] !== undefined
  }

  async markSent(keys: string[], now = Date.now()): Promise<void> {
    for (const key of keys) this.data.sent[key] = now
    await this.save()
  }

  lastDigestDay(chatId: number): string | undefined {
    return this.data.digests[String(chatId)]
  }

  async markDigest(chatId: number, day: string): Promise<void> {
    this.data.digests[String(chatId)] = day
    await this.save()
  }

  /** Drop reminder keys older than three days to keep the file small. */
  prune(now = Date.now()): number {
    const cutoff = now - 3 * 86_400_000
    let removed = 0
    for (const [key, at] of Object.entries(this.data.sent)) {
      if (at < cutoff) {
        delete this.data.sent[key]
        removed += 1
      }
    }
    return removed
  }

  snapshot(): StoreData {
    return this.data
  }

  async save(): Promise<void> {
    if (!this.loaded) return
    const payload = JSON.stringify(this.data, null, 2)
    const temp = `${this.file}.tmp`
    this.saving = this.saving.then(async () => {
      await mkdir(join(this.file, '..'), { recursive: true })
      await writeFile(temp, payload, 'utf8')
      await rename(temp, this.file)
    })
    await this.saving
  }
}
