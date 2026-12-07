import { Bot, InlineKeyboard, type Context } from 'grammy'
import { EconCalendar, formatTime, type EconomicEvent, type Impact } from 'econ-calendar'
import type { BotConfig } from './config.js'
import { isValidTimeZone } from './config.js'
import { emoji, parseCustomEmoji, type CustomEmojiMap } from './emoji.js'
import { t, type Language } from './i18n.js'
import { digestEvents, IMPACT_CHOICES, LEAD_CHOICES, localDay } from './scheduler.js'
import { UserStore, type UserSettings } from './store.js'
import {
  aboutKeyboard,
  aboutText,
  currencyKeyboard,
  digestKeyboard,
  eventCard,
  impactKeyboard,
  languageKeyboard,
  leadKeyboard,
  listKeyboard,
  menuKeyboard,
  menuText,
  muteKeyboard,
  renderList,
  settingsKeyboard,
  settingsText,
  timezoneKeyboard
} from './ui.js'

export interface BotDeps {
  config: BotConfig
  store: UserStore
  calendar: EconCalendar
  log?: (level: 'debug' | 'info' | 'warn' | 'error', message: string) => void
  /** Custom emoji ids, usually read from emoji.json or CUSTOM_EMOJI. */
  customEmoji?: CustomEmojiMap
}

export type BotLike = Bot<Context>

const HTML = { parse_mode: 'HTML' as const, link_preview_options: { is_disabled: true } }

function impactList(impacts: Impact[]): string {
  return impacts.length > 0 ? impacts.join(', ') : '—'
}

export { impactList }

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function createBot(deps: BotDeps): BotLike {
  const { config, store, calendar } = deps
  const custom = deps.customEmoji ?? parseCustomEmoji(process.env.CUSTOM_EMOJI)
  const bot = new Bot(config.token)

  const allowed = (userId: number | undefined): boolean =>
    config.allowedUsers.length === 0 || (userId !== undefined && config.allowedUsers.includes(userId))

  const settingsFor = (ctx: Context): UserSettings | null => {
    const from = ctx.from
    if (!from) return null
    if (!allowed(from.id)) {
      void ctx.reply(t({ language: 'en' }).accessDenied)
      return null
    }
    return store.ensure(from.id, config.defaultTimeZone, config.defaultLeadMinutes)
  }

  /** Send a new message, or edit the current one when it comes from a button. */
  const view = async (ctx: Context, text: string, keyboard?: InlineKeyboard): Promise<void> => {
    if (ctx.callbackQuery) {
      try {
        const editable = ctx as Context & { editMessageText: (text: string, other?: Record<string, unknown>) => Promise<unknown> }
        await editable.editMessageText(text, { ...HTML, reply_markup: keyboard })
        return
      } catch {
        // Message too old or identical: fall through to a fresh message.
      }
    }
    await ctx.reply(text, { ...HTML, reply_markup: keyboard })
  }

  const menu = async (ctx: Context, settings: UserSettings): Promise<void> => {
    const next = (await calendar.next(1))[0]
    await view(ctx, menuText(settings, custom, next), menuKeyboard(settings, custom))
  }

  const settingsView = async (ctx: Context, settings: UserSettings): Promise<void> => {
    await view(ctx, settingsText(settings, custom), settingsKeyboard(settings, custom))
  }

  const toast = async (ctx: Context, text: string): Promise<void> => {
    if (!ctx.callbackQuery) return
    try {
      await ctx.answerCallbackQuery({ text, show_alert: false })
    } catch {
      // ignore expired queries
    }
  }

  const eventsFor = async (settings: UserSettings, range: 'today' | 'tomorrow' | 'week' | 'next', count = 5): Promise<EconomicEvent[]> => {
    let events: EconomicEvent[]
    if (range === 'week') {
      events = await calendar.upcoming(7)
    } else if (range === 'next') {
      events = await calendar.next(count)
    } else {
      const now = new Date()
      const start = new Date(now)
      start.setHours(0, 0, 0, 0)
      if (range === 'tomorrow') start.setDate(start.getDate() + 1)
      const end = new Date(start)
      end.setDate(end.getDate() + 1)
      events = await calendar.events({ from: start, to: end })
    }
    return events.filter(event => settings.impacts.includes(event.impact))
  }

  const titleFor = (settings: UserSettings, range: 'today' | 'tomorrow' | 'week' | 'next'): string => {
    const s = t(settings)
    return range === 'today' ? s.todayTitle : range === 'tomorrow' ? s.tomorrowTitle : range === 'week' ? s.weekTitle : s.nextTitle
  }

  const showRange = async (ctx: Context, settings: UserSettings, range: 'today' | 'tomorrow' | 'week' | 'next'): Promise<void> => {
    await ctx.replyWithChatAction('typing')
    const events = await eventsFor(settings, range)
    await view(ctx, renderList(events, settings, titleFor(settings, range), custom), listKeyboard(settings, custom))
  }

  bot.command('start', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    await ctx.reply(t(settings).start(ctx.from?.first_name ?? 'trader'), HTML)
    await menu(ctx, settings)
  })

  bot.command('menu', async ctx => {
    const settings = settingsFor(ctx)
    if (settings) await menu(ctx, settings)
  })

  bot.command('help', async ctx => {
    const settings = settingsFor(ctx)
    if (settings) await ctx.reply(t(settings).help, HTML)
  })

  bot.command('settings', async ctx => {
    const settings = settingsFor(ctx)
    if (settings) await settingsView(ctx, settings)
  })

  bot.command('about', async ctx => {
    const settings = settingsFor(ctx)
    if (settings) await view(ctx, aboutText(settings, custom), aboutKeyboard(settings, custom))
  })

  for (const range of ['today', 'tomorrow', 'week', 'next'] as const) {
    bot.command(range, async ctx => {
      const settings = settingsFor(ctx)
      if (!settings) return
      await showRange(ctx, settings, range)
    })
  }

  bot.command('alerts_on', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    await store.update(settings.chatId, { alertsEnabled: true })
    await ctx.reply(t(settings).alertsOn, HTML)
  })

  bot.command('alerts_off', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    await store.update(settings.chatId, { alertsEnabled: false })
    await ctx.reply(t(settings).alertsOff, HTML)
  })

  bot.command('digest', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const argument = ctx.match.trim().toLowerCase()
    if (argument === 'off') {
      await store.update(settings.chatId, { digestEnabled: false })
      await ctx.reply(t(settings).digestOff, HTML)
      return
    }
    const hour = Number(argument)
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      await ctx.reply(t(settings).usageDigest, HTML)
      return
    }
    await store.update(settings.chatId, { digestEnabled: true, digestHour: hour })
    await ctx.reply(t(settings).digestOn(hour), HTML)
  })

  bot.command('mute', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const argument = ctx.match.trim().toLowerCase()
    if (argument === 'off' || argument === '0') {
      await store.update(settings.chatId, { mutedUntil: null })
      await ctx.reply(t(settings).unmuted, HTML)
      return
    }
    const minutes = Number(argument || 60)
    if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 7 * 24 * 60) {
      await ctx.reply(t(settings).usageMute, HTML)
      return
    }
    await store.update(settings.chatId, { mutedUntil: Date.now() + minutes * 60_000 })
    await ctx.reply(t(settings).muted(minutes), HTML)
  })

  bot.command('tz', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const zone = ctx.match.trim()
    if (!zone || !isValidTimeZone(zone)) {
      await ctx.reply(t(settings).timezoneInvalid, HTML)
      return
    }
    await store.update(settings.chatId, { timeZone: zone })
    await ctx.reply(t(settings).timezoneSaved(zone), HTML)
  })

  bot.command('impact', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const list = ctx.match
      .split(',')
      .map(item => item.trim().toLowerCase())
      .filter((item): item is Impact => (IMPACT_CHOICES as string[]).includes(item))
    if (list.length === 0) {
      await ctx.reply(t(settings).usageImpact, HTML)
      return
    }
    const unique = [...new Set(list)]
    await store.update(settings.chatId, { impacts: unique })
    await ctx.reply(t(settings).impactsSaved(unique.join(', ')), HTML)
  })

  bot.command('currency', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const raw = ctx.match.trim()
    if (!raw) {
      await ctx.reply(t(settings).usageCurrency, HTML)
      return
    }
    const currencies = raw.toLowerCase() === 'all' ? [] : raw.split(',').map(item => item.trim().toUpperCase()).filter(item => /^[A-Z]{3}$/.test(item))
    await store.update(settings.chatId, { currencies })
    await ctx.reply(t(settings).currenciesSaved(currencies.join(', ')), HTML)
  })

  bot.command('lead', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const list = ctx.match
      .split(',')
      .map(item => Number(item.trim()))
      .filter(item => Number.isInteger(item) && item > 0 && item <= 240)
    if (list.length === 0) {
      await ctx.reply(t(settings).usageLead, HTML)
      return
    }
    const unique = [...new Set(list)].sort((a, b) => a - b)
    await store.update(settings.chatId, { alertLeadMinutes: unique })
    await ctx.reply(t(settings).leadSaved(unique.join(', ')), HTML)
  })

  bot.command('lang', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const value = ctx.match.trim().toLowerCase()
    if (value !== 'ar' && value !== 'en') {
      await view(ctx, t(settings).chooseLanguage, languageKeyboard(settings, custom))
      return
    }
    await store.update(settings.chatId, { language: value as Language })
    await ctx.reply(t({ language: value as Language }).languageSaved, HTML)
  })

  bot.command('stop', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    await store.update(settings.chatId, { alertsEnabled: false, digestEnabled: false })
    await ctx.reply(t(settings).alertsOff, HTML)
  })

  // ---- Buttons -------------------------------------------------------------

  bot.callbackQuery(/^m:(menu|today|tomorrow|week|next|settings|about)$/, async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return ctx.answerCallbackQuery().catch(() => undefined)
    await ctx.answerCallbackQuery().catch(() => undefined)
    const action = ctx.match[1]
    if (action === 'menu') return menu(ctx, settings)
    if (action === 'settings') return settingsView(ctx, settings)
    if (action === 'about') return view(ctx, aboutText(settings, custom), aboutKeyboard(settings, custom))
    return showRange(ctx, settings, action as 'today' | 'tomorrow' | 'week' | 'next')
  })

  bot.callbackQuery(/^s:(alerts|digest|impact|lead|cur|lang|tz|mute|settings)(?::([^:]+))?$/, async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return ctx.answerCallbackQuery().catch(() => undefined)
    const action = ctx.match[1] ?? ''
    const value = ctx.match[2]
    const s = t(settings)

    if (action === 'settings') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      return settingsView(ctx, settings)
    }

    if (action === 'alerts') {
      const updated = await store.update(settings.chatId, { alertsEnabled: !settings.alertsEnabled })
      await toast(ctx, updated?.alertsEnabled ? s.alertsOn : s.alertsOff)
      return settingsView(ctx, updated ?? settings)
    }

    if (action === 'digest') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('digest', { custom, html: true })} <b>${escapeHtml(s.labelDigest)}</b>\n<blockquote>${escapeHtml(s.chooseDigestHour)}</blockquote>`, digestKeyboard(settings, custom))
      }
      if (value === 'off') {
        const updated = await store.update(settings.chatId, { digestEnabled: false })
        await toast(ctx, s.digestOff)
        return settingsView(ctx, updated ?? settings)
      }
      const hour = Number(value)
      const updated = await store.update(settings.chatId, { digestEnabled: true, digestHour: hour })
      await toast(ctx, s.digestOn(hour))
      return settingsView(ctx, updated ?? settings)
    }

    if (action === 'impact') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('filter', { custom, html: true })} <b>${escapeHtml(s.labelImpact)}</b>\n<blockquote>${escapeHtml(s.chooseImpact)}</blockquote>`, impactKeyboard(settings, custom))
      }
      if (!(IMPACT_CHOICES as string[]).includes(value)) return ctx.answerCallbackQuery().catch(() => undefined)
      const impact = value as Impact
      const impacts = settings.impacts.includes(impact) ? settings.impacts.filter(item => item !== impact) : [...settings.impacts, impact]
      const updated = await store.update(settings.chatId, { impacts })
      await toast(ctx, s.impactsSaved(impacts.join(', ') || '—'))
      return view(ctx, `${emoji('filter', { custom, html: true })} <b>${escapeHtml(s.labelImpact)}</b>\n<blockquote>${escapeHtml(s.chooseImpact)}</blockquote>`, impactKeyboard(updated ?? settings, custom))
    }

    if (action === 'lead') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('clock', { custom, html: true })} <b>${escapeHtml(s.labelLead)}</b>\n<blockquote>${escapeHtml(s.chooseLead)}</blockquote>`, leadKeyboard(settings, custom))
      }
      const lead = Number(value)
      if (!LEAD_CHOICES.includes(lead)) return ctx.answerCallbackQuery().catch(() => undefined)
      const leads = settings.alertLeadMinutes.includes(lead)
        ? settings.alertLeadMinutes.filter(item => item !== lead)
        : [...settings.alertLeadMinutes, lead].sort((a, b) => a - b)
      if (leads.length === 0) {
        await toast(ctx, s.usageLead)
        return
      }
      const updated = await store.update(settings.chatId, { alertLeadMinutes: leads })
      await toast(ctx, s.leadSaved(leads.join(', ')))
      return view(ctx, `${emoji('clock', { custom, html: true })} <b>${escapeHtml(s.labelLead)}</b>\n<blockquote>${escapeHtml(s.chooseLead)}</blockquote>`, leadKeyboard(updated ?? settings, custom))
    }

    if (action === 'cur') {
      const available = [...new Set((await calendar.all()).map(event => event.currency))].sort()
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(
          ctx,
          `${emoji('globe', { custom, html: true })} <b>${escapeHtml(s.labelCurrencies)}</b>\n<blockquote>${escapeHtml(s.currenciesSaved(settings.currencies.join(', ')))}</blockquote>`,
          currencyKeyboard(settings, available, custom)
        )
      }
      const currencies =
        value === 'all'
          ? []
          : settings.currencies.includes(value)
            ? settings.currencies.filter(item => item !== value)
            : [...settings.currencies, value].sort()
      const updated = await store.update(settings.chatId, { currencies })
      await toast(ctx, s.currenciesSaved(currencies.join(', ')))
      return view(
        ctx,
        `${emoji('globe', { custom, html: true })} <b>${escapeHtml(s.labelCurrencies)}</b>\n<blockquote>${escapeHtml(s.currenciesSaved(currencies.join(', ')))}</blockquote>`,
        currencyKeyboard(updated ?? settings, available, custom)
      )
    }

    if (action === 'lang') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, t(settings).chooseLanguage, languageKeyboard(settings, custom))
      }
      const language = value === 'ar' ? 'ar' : 'en'
      const updated = await store.update(settings.chatId, { language })
      await toast(ctx, t({ language }).languageSaved)
      return settingsView(ctx, updated ?? settings)
    }

    if (action === 'tz') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('globe', { custom, html: true })} <b>${escapeHtml(s.labelTimezone)}</b>\n<blockquote>${escapeHtml(s.chooseTimezoneHint)}</blockquote>`, timezoneKeyboard(settings, custom))
      }
      if (!isValidTimeZone(value)) {
        await toast(ctx, s.timezoneInvalid)
        return
      }
      const updated = await store.update(settings.chatId, { timeZone: value })
      await toast(ctx, s.timezoneSaved(value))
      return settingsView(ctx, updated ?? settings)
    }

    if (action === 'mute') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('mute', { custom, html: true })} <b>${escapeHtml(s.buttonMute)}</b>`, muteKeyboard(settings, custom))
      }
      if (value === 'off') {
        const updated = await store.update(settings.chatId, { mutedUntil: null })
        await toast(ctx, s.unmuted)
        return settingsView(ctx, updated ?? settings)
      }
      const minutes = Number(value)
      const updated = await store.update(settings.chatId, { mutedUntil: Date.now() + minutes * 60_000 })
      await toast(ctx, s.muted(minutes))
      return settingsView(ctx, updated ?? settings)
    }

    return ctx.answerCallbackQuery().catch(() => undefined)
  })

  bot.on('message:text', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    if (ctx.message.text.startsWith('/')) return
    if (isValidTimeZone(ctx.message.text.trim())) {
      await store.update(settings.chatId, { timeZone: ctx.message.text.trim() })
      await ctx.reply(t(settings).timezoneSaved(ctx.message.text.trim()), HTML)
      return
    }
    await menu(ctx, settings)
  })

  bot.catch(error => {
    deps.log?.('error', `bot error: ${error.message}`)
  })

  return bot
}

/** Message text for a reminder. */
export function reminderText(event: EconomicEvent, lead: number, settings: UserSettings, custom?: CustomEmojiMap): string {
  const e = { custom, html: true }
  const values = [event.forecast ? `Forecast: ${event.forecast}` : null, event.previous ? `Previous: ${event.previous}` : null].filter(Boolean).join(' · ')
  return [
    `${emoji('bell', e)} <b>${lead} min</b> — ${escapeHtml(t(settings).nextRelease)}`,
    eventCard(event, settings, custom),
    values ? `<blockquote>${escapeHtml(values)}</blockquote>` : '',
    `<i>${escapeHtml(settings.timeZone)}</i>`
  ]
    .filter(Boolean)
    .join('\n')
}

/** Text for the daily digest. */
export function digestText(events: EconomicEvent[], settings: UserSettings, now: Date, custom?: CustomEmojiMap): string {
  const day = localDay(now, settings.timeZone)
  return renderList(events, settings, t(settings).digestTitle(day), custom)
}

export { digestEvents, formatTime }
export { currencyKeyboard, digestKeyboard, impactKeyboard, leadKeyboard, settingsKeyboard, timezoneKeyboard } from './ui.js'
