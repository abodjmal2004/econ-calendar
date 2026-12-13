#!/usr/bin/env node
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { EconCalendar, type EconomicEvent } from 'econ-calendar'
import { createBot, digestText, reminderText, resultText, weeklyText, type BotLike } from './bot.js'
import { formatAlertGroup } from './alerts.js'
import { loadConfig, type BotConfig } from './config.js'
import { parseCustomEmoji, type CustomEmojiMap } from './emoji.js'
import {
  digestDue,
  digestEvents,
  dueReminders,
  dueResults,
  localDay,
  weeklyDue,
  weeklyEvents,
  type DueReminder,
} from './scheduler.js'
import { UserStore } from './store.js'

export function createLogger(level: BotConfig['logLevel']) {
  const levels = ['debug', 'info', 'warn', 'error'] as const
  const threshold = levels.indexOf(level)
  return (target: (typeof levels)[number], message: string): void => {
    if (levels.indexOf(target) >= threshold) {
      console.log(`${new Date().toISOString()} ${target.toUpperCase()} ${message}`)
    }
  }
}

/**
 * One scheduler pass: send due reminders and daily digests.
 * Extracted so it can be unit-tested without Telegram.
 */
export async function runTick(deps: {
  bot: BotLike
  store: UserStore
  calendar: EconCalendar
  config: BotConfig
  now?: Date
  send?: (chatId: number, text: string) => Promise<unknown>
}): Promise<{ reminders: number; digests: number; results: number; weeklys: number }> {
  const now = deps.now ?? new Date()
  const events: EconomicEvent[] = await deps.calendar.all()
  const send = deps.send ?? ((chatId: number, text: string) => deps.bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } }))
  let reminders = 0
  let digests = 0
  let results = 0
  let weeklys = 0

  const global = deps.store.global()
  // Private users first, then every linked group or channel.
  for (const settings of [...deps.store.all(), ...deps.store.channels()]) {
    const channel = deps.store.channel(settings.chatId)
    const isChannel = channel !== undefined
    if (!isChannel && deps.store.isBanned(settings.chatId)) continue
    // Admin-paused channels stay linked but receive no alerts or digests.
    if (channel?.paused) continue
    const due = global.alertsEnabled
      ? dueReminders(events, settings, now, key => deps.store.wasSent(key), deps.config.alertWindowMs)
      : []
    if (due.length > 0) {
      const sent: string[] = []
      // One message per currency and lead time, like "USD news in 5 minutes".
      const groups = new Map<string, DueReminder[]>()
      for (const item of due) {
        const key = `${item.event.currency}:${item.lead}`
        groups.set(key, [...(groups.get(key) ?? []), item])
      }
      for (const items of groups.values()) {
        const first = items[0]!
        const events = items.map(item => item.event).filter((event, index, list) => list.findIndex(other => other.id === event.id) === index)
        try {
          await send(settings.chatId, formatAlertGroup({ currency: first.event.currency, lead: first.lead, events }, settings))
          sent.push(...items.map(item => item.key))
          reminders += 1
        } catch (error) {
          console.error(`reminder failed for ${settings.chatId}: ${(error as Error).message}`)
        }
      }
      if (sent.length > 0) {
        await deps.store.markSent(sent, now.getTime())
        if (isChannel) await deps.store.markChannelAlert(settings.chatId, now)
      }
    }

    // One follow-up message per released event, keyed with the `:result`
    // suffix so it never collides with a reminder key for the same event.
    const released = dueResults(events, settings, now, key => deps.store.wasSent(key))
    if (released.length > 0) {
      const sent: string[] = []
      for (const item of released) {
        try {
          await send(settings.chatId, resultText(item.event, settings))
          sent.push(item.key)
          results += 1
        } catch (error) {
          console.error(`result failed for ${settings.chatId}: ${(error as Error).message}`)
        }
      }
      if (sent.length > 0) await deps.store.markSent(sent, now.getTime())
    }

    if (global.digestEnabled && digestDue(settings, now, deps.store.lastDigestDay(settings.chatId))) {
      const list = digestEvents(events, settings, now)
      try {
        await send(settings.chatId, digestText(list, settings, now))
        await deps.store.markDigest(settings.chatId, new Intl.DateTimeFormat('en-CA', { timeZone: settings.timeZone }).format(now))
        digests += 1
      } catch (error) {
        console.error(`digest failed for ${settings.chatId}: ${(error as Error).message}`)
      }
    }

    if (settings.weeklyEnabled && weeklyDue(settings, now, deps.store.lastWeeklyDay(settings.chatId))) {
      const list = weeklyEvents(events, settings, now)
      try {
        await send(settings.chatId, weeklyText(list, settings, now))
        await deps.store.markWeekly(settings.chatId, localDay(now, settings.timeZone))
        weeklys += 1
      } catch (error) {
        console.error(`weekly failed for ${settings.chatId}: ${(error as Error).message}`)
      }
    }
  }

  deps.store.prune(now.getTime())
  return { reminders, digests, results, weeklys }
}

/** Custom emoji ids can live in emoji.json next to the store. */
export async function loadCustomEmoji(dataDir: string): Promise<CustomEmojiMap> {
  try {
    const raw = await readFile(join(dataDir, 'emoji.json'), 'utf8')
    return parseCustomEmoji(raw)
  } catch {
    return parseCustomEmoji(process.env.CUSTOM_EMOJI)
  }
}

async function main(): Promise<void> {
  const config = loadConfig()
  const log = createLogger(config.logLevel)
  await mkdir(config.dataDir, { recursive: true })

  const store = new UserStore(join(config.dataDir, 'store.json'))
  await store.load()
  for (const id of config.adminIds) await store.addAdmin(id)
  const calendar = new EconCalendar({ timeoutMs: 20_000, onDebug: config.logLevel === 'debug' ? message => log('debug', message) : undefined })
  const bot = createBot({ config, store, calendar, log, customEmoji: await loadCustomEmoji(config.dataDir) })

  let timer: NodeJS.Timeout | undefined
  let running = false

  const tick = async (): Promise<void> => {
    if (running) return
    running = true
    try {
      const result = await runTick({ bot, store, calendar, config })
      if (result.reminders > 0 || result.digests > 0 || result.results > 0 || result.weeklys > 0) {
        log(
          'info',
          `sent ${result.reminders} reminders, ${result.digests} digests, ${result.results} results, ${result.weeklys} weekly reports`
        )
      }
    } catch (error) {
      log('error', `scheduler tick failed: ${(error as Error).message}`)
    } finally {
      running = false
    }
  }

  bot.start({
    drop_pending_updates: true,
    onStart: info => {
      log('info', `@${String(info.username ?? 'bot')} is running with ${store.size} users`)
      timer = setInterval(() => void tick(), config.tickMs)
      void tick()
    }
  })

  const shutdown = async (signal: string): Promise<void> => {
    log('info', `${signal} received, shutting down`)
    if (timer) clearInterval(timer)
    await store.save()
    await bot.stop()
    process.exit(0)
  }

  process.once('SIGINT', () => void shutdown('SIGINT'))
  process.once('SIGTERM', () => void shutdown('SIGTERM'))
}

const isMain = process.argv[1] && import.meta.url === `file://${process.argv[1]}`
if (isMain) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}

export { createBot, digestText, reminderText, resultText, weeklyText }
