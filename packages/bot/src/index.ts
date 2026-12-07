#!/usr/bin/env node
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { EconCalendar, type EconomicEvent } from 'econ-calendar'
import { createBot, digestText, reminderText, type BotLike } from './bot.js'
import { loadConfig, type BotConfig } from './config.js'
import { parseCustomEmoji, type CustomEmojiMap } from './emoji.js'
import { digestDue, digestEvents, dueReminders } from './scheduler.js'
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
}): Promise<{ reminders: number; digests: number }> {
  const now = deps.now ?? new Date()
  const events: EconomicEvent[] = await deps.calendar.all()
  const send = deps.send ?? ((chatId: number, text: string) => deps.bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true } }))
  let reminders = 0
  let digests = 0

  const global = deps.store.global()
  for (const settings of deps.store.all()) {
    if (deps.store.isBanned(settings.chatId)) continue
    const due = global.alertsEnabled
      ? dueReminders(events, settings, now, key => deps.store.wasSent(key), deps.config.alertWindowMs)
      : []
    if (due.length > 0) {
      const sent: string[] = []
      for (const item of due) {
        try {
          await send(settings.chatId, reminderText(item.event, item.lead, settings))
          sent.push(item.key)
          reminders += 1
        } catch (error) {
          console.error(`reminder failed for ${settings.chatId}: ${(error as Error).message}`)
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
  }

  deps.store.prune(now.getTime())
  return { reminders, digests }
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
      if (result.reminders > 0 || result.digests > 0) {
        log('info', `sent ${result.reminders} reminders, ${result.digests} digests`)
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

export { createBot, digestText, reminderText }
