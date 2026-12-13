import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Impact } from 'econ-calendar'

/** Settings shared by private chats, groups and channels. */
export interface BotSettings {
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
  /** Weekly report switch. */
  weeklyEnabled: boolean
  /** Local weekday (0-6, 0 = Sunday) of the weekly report. */
  weeklyDay: number
  /** Local hour (0-23) of the weekly report. */
  weeklyHour: number
  /** Send a follow-up message with the actual value after a release. */
  resultsEnabled: boolean
  mutedUntil: number | null
}

export interface UserSettings extends BotSettings {
  createdAt: string
}

export interface ChannelSettings extends BotSettings {
  title: string
  type: 'channel' | 'group'
  ownerId: number
  addedAt: string
  /** Admin switch: when on, the bot stays silent in this chat without unlinking it. */
  paused: boolean
  /** ISO timestamp of the last alert delivered to this chat, or null if none yet. */
  lastAlertAt: string | null
}

export interface GlobalSettings {
  /** Master switch: when off, no reminders go out to anyone. */
  alertsEnabled: boolean
  /** Master switch for daily digests. */
  digestEnabled: boolean
  /** When on, only admins can use the bot. */
  maintenance: boolean
  maintenanceText: string | null
}

export interface AdminStats {
  started: number
  lastSeen: Record<string, string>
}

export interface StoreData {
  version: 1
  users: Record<string, UserSettings>
  channels: Record<string, ChannelSettings>
  admins: number[]
  banned: number[]
  global: GlobalSettings
  stats: AdminStats
  /** Keys of reminders already sent, pruned after 3 days. */
  sent: Record<string, number>
  /** Last digest day per chat, e.g. { "42": "2026-12-07" }. */
  digests: Record<string, string>
  /** Last weekly report day per chat. */
  weekly: Record<string, string>
}

export function defaultSettings(chatId: number, timeZone: string, leadMinutes: number, language: 'ar' | 'en' = 'en'): UserSettings {
  return {
    chatId,
    language,
    timeZone,
    impacts: ['high'],
    currencies: [],
    alertsEnabled: true,
    alertLeadMinutes: [leadMinutes],
    digestEnabled: false,
    digestHour: 8,
    weeklyEnabled: false,
    weeklyDay: 0,
    weeklyHour: 18,
    resultsEnabled: false,
    mutedUntil: null,
    createdAt: new Date().toISOString()
  }
}

export function defaultGlobal(): GlobalSettings {
  return { alertsEnabled: true, digestEnabled: true, maintenance: false, maintenanceText: null }
}

function emptyStore(): StoreData {
  return {
    version: 1,
    users: {},
    channels: {},
    admins: [],
    banned: [],
    global: defaultGlobal(),
    stats: { started: 0, lastSeen: {} },
    sent: {},
    digests: {},
    weekly: {}
  }
}

export class UserStore {
  private data: StoreData = emptyStore()
  private loaded = false
  private saving: Promise<void> = Promise.resolve()

  constructor(private file: string) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Partial<StoreData>
      this.data = {
        ...emptyStore(),
        ...raw,
        users: raw.users ?? {},
        // Channels stored before paused/lastAlertAt existed get the defaults.
        channels: Object.fromEntries(
          Object.entries(raw.channels ?? {}).map(([id, channel]) => [id, { ...channel, paused: channel.paused ?? false, lastAlertAt: channel.lastAlertAt ?? null }])
        ),
        sent: raw.sent ?? {},
        digests: raw.digests ?? {},
        weekly: raw.weekly ?? {},
        admins: raw.admins ?? [],
        banned: raw.banned ?? [],
        global: { ...defaultGlobal(), ...(raw.global ?? {}) },
        stats: { started: raw.stats?.started ?? 0, lastSeen: raw.stats?.lastSeen ?? {} }
      }
      // Settings saved before results existed have no switch yet: default off.
      for (const user of Object.values(this.data.users)) {
        if (typeof user.resultsEnabled !== 'boolean') user.resultsEnabled = false
      }
      for (const channel of Object.values(this.data.channels)) {
        if (typeof channel.resultsEnabled !== 'boolean') channel.resultsEnabled = false
      }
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

  ensure(chatId: number, timeZone: string, leadMinutes: number, language: 'ar' | 'en' = 'en'): UserSettings {
    const existing = this.get(chatId)
    if (existing) return existing
    const settings = defaultSettings(chatId, timeZone, leadMinutes, language)
    this.data.users[String(chatId)] = settings
    this.data.stats.started += 1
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

  lastWeeklyDay(chatId: number): string | undefined {
    return this.data.weekly[String(chatId)]
  }

  async markWeekly(chatId: number, day: string): Promise<void> {
    this.data.weekly[String(chatId)] = day
    await this.save()
  }

  channel(chatId: number): ChannelSettings | undefined {
    return this.data.channels[String(chatId)]
  }

  channels(): ChannelSettings[] {
    return Object.values(this.data.channels)
  }

  async ensureChannel(chatId: number, ownerId: number, title: string, type: 'channel' | 'group', defaults: { timeZone: string; leadMinutes: number }): Promise<ChannelSettings> {
    const existing = this.channel(chatId)
    if (existing) {
      if (existing.ownerId === ownerId) return existing
      const updated = { ...existing, ownerId, title }
      this.data.channels[String(chatId)] = updated
      await this.save()
      return updated
    }
    const settings: ChannelSettings = {
      ...defaultSettings(chatId, defaults.timeZone, defaults.leadMinutes),
      title,
      type,
      ownerId,
      addedAt: new Date().toISOString(),
      paused: false,
      lastAlertAt: null
    }
    this.data.channels[String(chatId)] = settings
    await this.save()
    return settings
  }

  async updateChannel(chatId: number, patch: Partial<ChannelSettings>): Promise<ChannelSettings | undefined> {
    const current = this.channel(chatId)
    if (!current) return undefined
    const next = { ...current, ...patch, chatId }
    this.data.channels[String(chatId)] = next
    await this.save()
    return next
  }

  async removeChannel(chatId: number): Promise<void> {
    delete this.data.channels[String(chatId)]
    await this.save()
  }

  /** Pause or resume a channel from the admin panel, keeping its own settings intact. */
  async setChannelPaused(chatId: number, paused: boolean): Promise<ChannelSettings | undefined> {
    return this.updateChannel(chatId, { paused })
  }

  /** Record that an alert was just delivered to this channel. */
  async markChannelAlert(chatId: number, at: Date = new Date()): Promise<ChannelSettings | undefined> {
    return this.updateChannel(chatId, { lastAlertAt: at.toISOString() })
  }

  /** Channel aggregates for the admin panel: totals, alerts effectively on, pauses, latest delivery. */
  channelStats(): { total: number; alertsOn: number; paused: number; lastAlertAt: string | null } {
    const channels = this.channels()
    let lastAlertAt: string | null = null
    for (const channel of channels) {
      if (channel.lastAlertAt && (!lastAlertAt || channel.lastAlertAt > lastAlertAt)) lastAlertAt = channel.lastAlertAt
    }
    return {
      total: channels.length,
      // A paused channel receives nothing, so it does not count as alerts-on.
      alertsOn: channels.filter(channel => channel.alertsEnabled && !channel.paused).length,
      paused: channels.filter(channel => channel.paused).length,
      lastAlertAt
    }
  }

  /** Settings for any chat: private user, group or channel. */
  settingsForChat(chatId: number): BotSettings | undefined {
    return this.get(chatId) ?? this.channel(chatId)
  }

  isAdmin(chatId: number): boolean {
    return this.data.admins.includes(chatId)
  }

  async addAdmin(chatId: number): Promise<void> {
    if (!this.data.admins.includes(chatId)) this.data.admins.push(chatId)
    await this.save()
  }

  async removeAdmin(chatId: number): Promise<void> {
    this.data.admins = this.data.admins.filter(id => id !== chatId)
    await this.save()
  }

  admins(): number[] {
    return [...this.data.admins]
  }

  isBanned(chatId: number): boolean {
    return this.data.banned.includes(chatId)
  }

  async ban(chatId: number): Promise<void> {
    if (!this.data.banned.includes(chatId)) this.data.banned.push(chatId)
    await this.save()
  }

  async unban(chatId: number): Promise<void> {
    this.data.banned = this.data.banned.filter(id => id !== chatId)
    await this.save()
  }

  banned(): number[] {
    return [...this.data.banned]
  }

  global(): GlobalSettings {
    return this.data.global
  }

  async updateGlobal(patch: Partial<GlobalSettings>): Promise<GlobalSettings> {
    this.data.global = { ...this.data.global, ...patch }
    await this.save()
    return this.data.global
  }

  touch(chatId: number): void {
    this.data.stats.lastSeen[String(chatId)] = new Date().toISOString()
  }

  summary(): {
    channels: number
    channelAlertsOn: number
    channelsPaused: number
    lastChannelAlertAt: string | null
    users: number
    alertsOn: number
    digestsOn: number
    muted: number
    admins: number
    banned: number
    arabic: number
    started: number
  } {
    const users = this.all()
    const channelStats = this.channelStats()
    return {
      channels: channelStats.total,
      channelAlertsOn: channelStats.alertsOn,
      channelsPaused: channelStats.paused,
      lastChannelAlertAt: channelStats.lastAlertAt,
      users: users.length,
      alertsOn: users.filter(user => user.alertsEnabled).length,
      digestsOn: users.filter(user => user.digestEnabled).length,
      muted: users.filter(user => user.mutedUntil !== null && user.mutedUntil > Date.now()).length,
      admins: this.data.admins.length,
      banned: this.data.banned.length,
      arabic: users.filter(user => user.language === 'ar').length,
      started: this.data.stats.started
    }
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
