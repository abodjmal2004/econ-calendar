import { Bot, InlineKeyboard, type Context } from 'grammy'
import { EconCalendar, formatTime, type EconomicEvent, type Impact } from 'econ-calendar'
import type { BotConfig } from './config.js'
import { isValidTimeZone } from './config.js'
import { emoji, parseCustomEmoji, type CustomEmojiMap } from './emoji.js'
import { t, type Language } from './i18n.js'
import {
  digestEvents,
  IMPACT_CHOICES,
  LEAD_CHOICES,
  WEEKDAY_NAMES,
  localDay,
  parseWeekday,
  surpriseFor,
} from './scheduler.js'
import { channelWelcome, formatAlertGroup } from './alerts.js'
import { UserStore, type BotSettings, type ChannelSettings, type UserSettings } from './store.js'
import {
  adminKeyboard,
  adminText,
  bannedText,
  broadcast,
  broadcastKeyboard,
  broadcastPreview,
  channelsKeyboard as adminChannelsKeyboard,
  channelsText,
  featuresKeyboard,
  featuresText,
  userDetailKeyboard,
  userDetailText,
  usersPage
} from './admin.js'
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
  timezoneKeyboard,
  weeklyKeyboard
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
    if (store.isBanned(from.id)) {
      void ctx.reply(t({ language: 'en' }).banned)
      return null
    }
    if (!allowed(from.id)) {
      void ctx.reply(t({ language: 'en' }).accessDenied)
      return null
    }
    const existing = store.get(from.id)
    const global = store.global()
    if (global.maintenance && !store.isAdmin(from.id)) {
      const language = existing?.language ?? 'en'
      void ctx.reply(global.maintenanceText ?? t({ language }).maintenance)
      return null
    }
    const settings = store.ensure(from.id, config.defaultTimeZone, config.defaultLeadMinutes)
    store.touch(from.id)
    return settings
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

  const menu = async (ctx: Context, settings: BotSettings): Promise<void> => {
    const next = (await calendar.next(1))[0]
    await view(ctx, menuText(settings, custom, next), menuKeyboard(settings, custom))
  }

  const settingsView = async (ctx: Context, settings: BotSettings): Promise<void> => {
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

  const eventsFor = async (settings: BotSettings, range: 'today' | 'tomorrow' | 'week' | 'next', count = 5): Promise<EconomicEvent[]> => {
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

  const titleFor = (settings: BotSettings, range: 'today' | 'tomorrow' | 'week' | 'next'): string => {
    const s = t(settings)
    return range === 'today' ? s.todayTitle : range === 'tomorrow' ? s.tomorrowTitle : range === 'week' ? s.weekTitle : s.nextTitle
  }

  const showRange = async (ctx: Context, settings: BotSettings, range: 'today' | 'tomorrow' | 'week' | 'next'): Promise<void> => {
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

  bot.command('results_on', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    await store.update(settings.chatId, { resultsEnabled: true })
    await ctx.reply(t(settings).resultsOn, HTML)
  })

  bot.command('results_off', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    await store.update(settings.chatId, { resultsEnabled: false })
    await ctx.reply(t(settings).resultsOff, HTML)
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

  bot.command('weekly', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    const argument = ctx.match.trim().toLowerCase()
    if (argument === 'off') {
      await store.update(settings.chatId, { weeklyEnabled: false })
      await ctx.reply(t(settings).weeklyOff, HTML)
      return
    }
    const parts = argument.split(/\s+/).filter(Boolean)
    if (parts.length < 1 || parts.length > 2) {
      await ctx.reply(t(settings).usageWeekly, HTML)
      return
    }
    const day = parts[0] !== undefined ? parseWeekday(parts[0]) : undefined
    if (day === undefined) {
      await ctx.reply(t(settings).usageWeekly, HTML)
      return
    }
    let hour = settings.weeklyHour
    if (parts.length === 2) {
      const parsed = Number(parts[1])
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) {
        await ctx.reply(t(settings).usageWeekly, HTML)
        return
      }
      hour = parsed
    }
    await store.update(settings.chatId, { weeklyEnabled: true, weeklyDay: day, weeklyHour: hour })
    await ctx.reply(t({ language: settings.language }).weeklyOn(WEEKDAY_NAMES[day]!, hour), HTML)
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
    await store.update(settings.chatId, { alertsEnabled: false, digestEnabled: false, resultsEnabled: false })
    await ctx.reply(t(settings).alertsOff, HTML)
  })

  // ---- Channels and groups -------------------------------------------------

  const channelsKeyboard = (userId: number): InlineKeyboard => {
    const keyboard = new InlineKeyboard()
    const channels = store.channels().filter(channel => channel.ownerId === userId || store.isAdmin(userId))
    for (const channel of channels) {
      const icon = channel.type === 'channel' ? '📣' : '👥'
      const state = channel.paused ? '⏸️' : channel.alertsEnabled ? '🔔' : '🔕'
      keyboard.text(`${icon} ${state} ${channel.title}`.slice(0, 60), `cs:${channel.chatId}:settings`).row()
    }
    return keyboard
  }

  const channelsView = async (ctx: Context, userId: number): Promise<void> => {
    const mine = store.channels().filter(channel => channel.ownerId === userId || store.isAdmin(userId))
    const text = mine.length === 0
      ? '📣 <b>القنوات والجروبات</b>\n\nما في قناة مربوطة بعد.\n\n1️⃣ أضف البوت كـ<b>أدمن</b> في قناتك أو جروبك.\n2️⃣ رح يبعتلك البوت رسالة فيها زر الإعدادات.\n\nمن هناك بتختار العملات، قوة الأخبار، ووقت التنبيه.'
      : `📣 <b>القنوات والجروبات</b>\n\nعندك <b>${mine.length}</b> قناة مربوطة. اختار وحدة لتعديل إعداداتها:`
    await ctx.reply(text, { ...HTML, reply_markup: channelsKeyboard(userId) })
  }

  bot.command('channels', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings || !ctx.from) return
    await channelsView(ctx, ctx.from.id)
  })

  bot.on('my_chat_member', async ctx => {
    const update = ctx.myChatMember
    const chat = update.chat
    if (chat.type !== 'channel' && chat.type !== 'group' && chat.type !== 'supergroup') return
    const from = update.from
    const status = update.new_chat_member.status

    if (status === 'administrator' || (status === 'member' && chat.type !== 'channel')) {
      const existing = store.channel(chat.id)
      if (existing && existing.ownerId === from.id) return
      const type: 'channel' | 'group' = chat.type === 'channel' ? 'channel' : 'group'
      const title = chat.title ?? (type === 'channel' ? 'قناة' : 'جروب')
      await store.ensureChannel(chat.id, from.id, title, type, {
        timeZone: config.defaultTimeZone,
        leadMinutes: config.defaultLeadMinutes
      })
      if (!existing) await store.updateChannel(chat.id, { language: config.defaultLanguage })
      await bot.api.sendMessage(chat.id, channelWelcome(title, config.defaultLanguage), HTML).catch(() => undefined)
      await bot.api.sendMessage(
        from.id,
        `✅ تم ربط <b>${escapeHtml(title)}</b> بالبوت.\n\nمن هلق رح تنبّه القناة قبل الأخبار القوية.\nاضغط لتعديل الإعدادات:`,
        { ...HTML, reply_markup: new InlineKeyboard().text('⚙️ إعدادات القناة', `cs:${chat.id}:settings`) }
      ).catch(() => undefined)
      return
    }

    if (status === 'left' || status === 'kicked') {
      const existing = store.channel(chat.id)
      if (existing && existing.ownerId === from.id) {
        await store.removeChannel(chat.id)
        await bot.api.sendMessage(from.id, `🗑️ تم فصل <b>${escapeHtml(chat.title ?? '')}</b> عن البوت.`, HTML).catch(() => undefined)
      }
    }
  })

  // ---- Buttons -------------------------------------------------------------

  bot.callbackQuery(/^m:(menu|today|tomorrow|week|next|settings|about|channels)$/, async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return ctx.answerCallbackQuery().catch(() => undefined)
    await ctx.answerCallbackQuery().catch(() => undefined)
    const action = ctx.match[1]
    if (action === 'menu') return menu(ctx, settings)
    if (action === 'channels') return channelsView(ctx, ctx.from!.id)
    if (action === 'settings') return settingsView(ctx, settings)
    if (action === 'about') return view(ctx, aboutText(settings, custom), aboutKeyboard(settings, custom))
    return showRange(ctx, settings, action as 'today' | 'tomorrow' | 'week' | 'next')
  })

  /** Persist a settings patch for a private user, group or channel. */
  const save = async (settings: BotSettings, patch: Partial<BotSettings>): Promise<BotSettings> => {
    if (store.channel(settings.chatId)) {
      return (await store.updateChannel(settings.chatId, patch as Partial<ChannelSettings>)) ?? settings
    }
    return (await store.update(settings.chatId, patch)) ?? settings
  }

  const settingsPanel = async (ctx: Context, settings: BotSettings, prefix: string): Promise<void> => {
    const header = store.channel(settings.chatId)
      ? `📣 <b>${escapeHtml(channelTitle(settings as ChannelSettings))}</b>\n\n`
      : ''
    await view(ctx, header + settingsText(settings, custom), settingsKeyboard(settings, custom, prefix))
  }

  const channelTitle = (channel: ChannelSettings): string => channel.title

  const handleSettings = async (ctx: Context, settings: BotSettings, prefix: string, action: string, value?: string): Promise<void> => {
    const s = t(settings)
    const kb = { custom, prefix }

    if (action === 'settings') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      return settingsPanel(ctx, settings, prefix)
    }

    if (action === 'alerts') {
      const updated = await save(settings, { alertsEnabled: !settings.alertsEnabled })
      await toast(ctx, updated.alertsEnabled ? s.alertsOn : s.alertsOff)
      return settingsPanel(ctx, updated, prefix)
    }

    if (action === 'results') {
      const updated = await save(settings, { resultsEnabled: !settings.resultsEnabled })
      await toast(ctx, updated.resultsEnabled ? s.resultsOn : s.resultsOff)
      return settingsPanel(ctx, updated, prefix)
    }

    if (action === 'digest') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('digest', { custom, html: true })} <b>${escapeHtml(s.labelDigest)}</b>\n<blockquote>${escapeHtml(s.chooseDigestHour)}</blockquote>`, digestKeyboard(settings, custom, prefix))
      }
      if (value === 'off') {
        const updated = await save(settings, { digestEnabled: false })
        await toast(ctx, s.digestOff)
        return settingsPanel(ctx, updated, prefix)
      }
      const hour = Number(value)
      const updated = await save(settings, { digestEnabled: true, digestHour: hour })
      await toast(ctx, s.digestOn(hour))
      return settingsPanel(ctx, updated, prefix)
    }

    if (action === 'weekly') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('week', { custom, html: true })} <b>${escapeHtml(s.labelWeekly)}</b>\n<blockquote>${escapeHtml(s.chooseWeeklyDay)}</blockquote>`, weeklyKeyboard(settings, custom, prefix))
      }
      if (value === 'off') {
        const updated = await save(settings, { weeklyEnabled: false })
        await toast(ctx, s.weeklyOff)
        return settingsPanel(ctx, updated, prefix)
      }
      const day = parseWeekday(value)
      if (day === undefined) return
      const updated = await save(settings, { weeklyEnabled: true, weeklyDay: day })
      await toast(ctx, s.weeklyOn(WEEKDAY_NAMES[day]!, updated.weeklyHour))
      return settingsPanel(ctx, updated, prefix)
    }

    if (action === 'impact') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('filter', { custom, html: true })} <b>${escapeHtml(s.labelImpact)}</b>\n<blockquote>${escapeHtml(s.chooseImpact)}</blockquote>`, impactKeyboard(settings, custom, prefix))
      }
      if (!(IMPACT_CHOICES as string[]).includes(value)) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return
      }
      const impact = value as Impact
      const impacts = settings.impacts.includes(impact) ? settings.impacts.filter(item => item !== impact) : [...settings.impacts, impact]
      const updated = await save(settings, { impacts })
      await toast(ctx, s.impactsSaved(impacts.join(', ') || '—'))
      return view(ctx, `${emoji('filter', { custom, html: true })} <b>${escapeHtml(s.labelImpact)}</b>\n<blockquote>${escapeHtml(s.chooseImpact)}</blockquote>`, impactKeyboard(updated, custom, prefix))
    }

    if (action === 'lead') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('clock', { custom, html: true })} <b>${escapeHtml(s.labelLead)}</b>\n<blockquote>${escapeHtml(s.chooseLead)}</blockquote>`, leadKeyboard(settings, custom, prefix))
      }
      const lead = Number(value)
      if (!LEAD_CHOICES.includes(lead)) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return
      }
      const leads = settings.alertLeadMinutes.includes(lead)
        ? settings.alertLeadMinutes.filter(item => item !== lead)
        : [...settings.alertLeadMinutes, lead].sort((a, b) => a - b)
      if (leads.length === 0) {
        await toast(ctx, s.usageLead)
        return
      }
      const updated = await save(settings, { alertLeadMinutes: leads })
      await toast(ctx, s.leadSaved(leads.join(', ')))
      return view(ctx, `${emoji('clock', { custom, html: true })} <b>${escapeHtml(s.labelLead)}</b>\n<blockquote>${escapeHtml(s.chooseLead)}</blockquote>`, leadKeyboard(updated, custom, prefix))
    }

    if (action === 'cur') {
      const available = [...new Set((await calendar.all()).map(event => event.currency))].sort()
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(
          ctx,
          `${emoji('globe', { custom, html: true })} <b>${escapeHtml(s.labelCurrencies)}</b>\n<blockquote>${escapeHtml(s.currenciesSaved(settings.currencies.join(', ')))}</blockquote>`,
          currencyKeyboard(settings, available, custom, prefix)
        )
      }
      const currencies =
        value === 'all'
          ? []
          : settings.currencies.includes(value)
            ? settings.currencies.filter(item => item !== value)
            : [...settings.currencies, value].sort()
      const updated = await save(settings, { currencies })
      await toast(ctx, s.currenciesSaved(currencies.join(', ')))
      return view(
        ctx,
        `${emoji('globe', { custom, html: true })} <b>${escapeHtml(s.labelCurrencies)}</b>\n<blockquote>${escapeHtml(s.currenciesSaved(currencies.join(', ')))}</blockquote>`,
        currencyKeyboard(updated, available, custom, prefix)
      )
    }

    if (action === 'lang') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, t(settings).chooseLanguage, languageKeyboard(settings, custom, prefix))
      }
      const language = value === 'ar' ? 'ar' : 'en'
      const updated = await save(settings, { language })
      await toast(ctx, t({ language }).languageSaved)
      return settingsPanel(ctx, updated, prefix)
    }

    if (action === 'tz') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('globe', { custom, html: true })} <b>${escapeHtml(s.labelTimezone)}</b>\n<blockquote>${escapeHtml(s.chooseTimezoneHint)}</blockquote>`, timezoneKeyboard(settings, custom, prefix))
      }
      if (!isValidTimeZone(value)) {
        await toast(ctx, s.timezoneInvalid)
        return
      }
      const updated = await save(settings, { timeZone: value })
      await toast(ctx, s.timezoneSaved(value))
      return settingsPanel(ctx, updated, prefix)
    }

    if (action === 'mute') {
      if (!value) {
        await ctx.answerCallbackQuery().catch(() => undefined)
        return view(ctx, `${emoji('mute', { custom, html: true })} <b>${escapeHtml(s.buttonMute)}</b>`, muteKeyboard(settings, custom, prefix))
      }
      if (value === 'off') {
        const updated = await save(settings, { mutedUntil: null })
        await toast(ctx, s.unmuted)
        return settingsPanel(ctx, updated, prefix)
      }
      const minutes = Number(value)
      const updated = await save(settings, { mutedUntil: Date.now() + minutes * 60_000 })
      await toast(ctx, s.muted(minutes))
      return settingsPanel(ctx, updated, prefix)
    }

    await ctx.answerCallbackQuery().catch(() => undefined)
  }

  bot.callbackQuery(/^s:(alerts|results|digest|weekly|impact|lead|cur|lang|tz|mute|settings)(?::([^:]+))?$/, async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return ctx.answerCallbackQuery().catch(() => undefined)
    return handleSettings(ctx, settings, 's', ctx.match[1] ?? '', ctx.match[2])
  })

  bot.callbackQuery(/^cs:(-?\d+):(alerts|results|digest|weekly|impact|lead|cur|lang|tz|settings)(?::([^:]+))?$/, async ctx => {
    if (!ctx.from) return ctx.answerCallbackQuery().catch(() => undefined)
    const chatId = Number(ctx.match[1])
    const channel = store.channel(chatId)
    if (!channel || (channel.ownerId !== ctx.from.id && !store.isAdmin(ctx.from.id))) {
      return ctx.answerCallbackQuery({ text: '⛔️', show_alert: false }).catch(() => undefined)
    }
    return handleSettings(ctx, channel, `cs:${chatId}`, ctx.match[2] ?? '', ctx.match[3])
  })
  // ---- Admin ---------------------------------------------------------------

  const isAdmin = (ctx: Context): boolean => ctx.from !== undefined && store.isAdmin(ctx.from.id)
  const pendingBroadcast = new Map<number, string>()
  const startedAt = Date.now()

  const adminPanel = async (ctx: Context): Promise<void> => {
    await view(ctx, adminText(store, custom, Math.floor((Date.now() - startedAt) / 1000)), adminKeyboard(custom))
  }

  bot.command('admin', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    await adminPanel(ctx)
  })

  bot.command('stats', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    await adminPanel(ctx)
  })

  bot.command('broadcast', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    const text = ctx.match.trim()
    if (!text) {
      pendingBroadcast.set(ctx.from.id, '')
      await ctx.reply('📢 ابعت نص الرسالة اللي بدك تبثها، أو /cancel للإلغاء.')
      return
    }
    pendingBroadcast.set(ctx.from.id, text)
    await view(ctx, broadcastPreview(text), broadcastKeyboard())
  })

  bot.command('cancel', async ctx => {
    if (!ctx.from) return
    pendingBroadcast.delete(ctx.from.id)
    await ctx.reply('تم الإلغاء.')
  })

  bot.command('ban', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    const id = Number(ctx.match.trim())
    if (!Number.isInteger(id)) {
      await ctx.reply('الاستخدام: /ban <chat_id>')
      return
    }
    await store.ban(id)
    await ctx.reply(`⛔️ تم حظر <code>${id}</code>.`, HTML)
  })

  bot.command('unban', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    const id = Number(ctx.match.trim())
    if (!Number.isInteger(id)) {
      await ctx.reply('الاستخدام: /unban <chat_id>')
      return
    }
    await store.unban(id)
    await ctx.reply(`✅ تم فك الحظر عن <code>${id}</code>.`, HTML)
  })

  bot.command('addadmin', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    const id = Number(ctx.match.trim())
    if (!Number.isInteger(id)) {
      await ctx.reply('الاستخدام: /addadmin <chat_id>')
      return
    }
    await store.addAdmin(id)
    await ctx.reply(`✅ صار <code>${id}</code> مشرف.`, HTML)
  })

  bot.command('maintenance', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    const argument = ctx.match.trim()
    if (argument === 'on' || argument === 'off') {
      await store.updateGlobal({ maintenance: argument === 'on' })
      await ctx.reply(argument === 'on' ? '🛠 وضع الصيانة مفعّل.' : '✅ وضع الصيانة متوقف.')
      return
    }
    const text = argument.replace(/^(on|off)\s+/, '')
    if (!text) {
      await ctx.reply('الاستخدام: /maintenance on [رسالة] أو /maintenance off')
      return
    }
    await store.updateGlobal({ maintenance: true, maintenanceText: text })
    await ctx.reply('🛠 وضع الصيانة مفعّل مع رسالة مخصصة.')
  })

  bot.command('cache', async ctx => {
    if (!ctx.from || !store.isAdmin(ctx.from.id)) return
    calendar.invalidate()
    const events = await calendar.all(true)
    await ctx.reply(`♻️ تم تحديث الكاش: ${events.length} حدث.`, HTML)
  })

  bot.callbackQuery(/^a:(panel|stats|users(?::\d+)?|user:\d+|ban:\d+|unban:\d+|banned|channels|chanpause:-?\d+|broadcast|features|feat:[a-z]+|health|close|noop|bcast:(send|cancel)|notify:\d+)$/, async ctx => {
    if (!isAdmin(ctx)) {
      await ctx.answerCallbackQuery({ text: 'غير مصرح', show_alert: true }).catch(() => undefined)
      return
    }
    const data = ctx.match[0]
    const action = ctx.match[1] ?? ''

    if (action === 'close') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      try {
        const editable = ctx as Context & { deleteMessage: () => Promise<unknown> }
        await editable.deleteMessage()
      } catch {
        await view(ctx, 'تم إغلاق اللوحة.')
      }
      return
    }
    if (action === 'noop') return ctx.answerCallbackQuery().catch(() => undefined)
    if (action === 'panel' || action === 'stats') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      return adminPanel(ctx)
    }
    if (action.startsWith('users')) {
      const page = Number(data.split(':')[2] ?? 0)
      const view_ = usersPage(store, page, custom)
      await ctx.answerCallbackQuery().catch(() => undefined)
      return view(ctx, view_.text, view_.keyboard)
    }
    if (action.startsWith('user:')) {
      const id = Number(data.split(':')[1])
      const text = userDetailText(store, id, custom)
      await ctx.answerCallbackQuery().catch(() => undefined)
      if (!text) return
      return view(ctx, text, userDetailKeyboard(store, id))
    }
    if (action.startsWith('ban:') || action.startsWith('unban:')) {
      const id = Number(data.split(':')[1])
      if (action.startsWith('ban')) await store.ban(id)
      else await store.unban(id)
      await ctx.answerCallbackQuery({ text: action.startsWith('ban') ? 'تم الحظر' : 'تم فك الحظر' }).catch(() => undefined)
      const text = userDetailText(store, id, custom)
      if (!text) return
      return view(ctx, text, userDetailKeyboard(store, id))
    }
    if (action === 'banned') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      return view(ctx, bannedText(store), new InlineKeyboard().text('◀️ رجوع', 'a:panel'))
    }
    if (action === 'channels') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      return view(ctx, channelsText(store, custom), adminChannelsKeyboard(store, custom))
    }
    if (action.startsWith('chanpause:')) {
      const id = Number(data.split(':')[2])
      const channel = store.channel(id)
      if (!channel) return ctx.answerCallbackQuery({ text: 'القناة غير موجودة', show_alert: true }).catch(() => undefined)
      const updated = await store.setChannelPaused(id, !channel.paused)
      await ctx.answerCallbackQuery({ text: updated?.paused ? 'تم الإيقاف المؤقت' : 'تم الاستئناف' }).catch(() => undefined)
      return view(ctx, channelsText(store, custom), adminChannelsKeyboard(store, custom))
    }
    if (action === 'broadcast') {
      if (!ctx.from) return
      pendingBroadcast.set(ctx.from.id, '')
      await ctx.answerCallbackQuery().catch(() => undefined)
      return view(ctx, '📢 ابعت نص الرسالة اللي بدك تبثها، أو /cancel للإلغاء.')
    }
    if (action === 'bcast:cancel') {
      if (ctx.from) pendingBroadcast.delete(ctx.from.id)
      await ctx.answerCallbackQuery({ text: 'تم الإلغاء' }).catch(() => undefined)
      return adminPanel(ctx)
    }
    if (action === 'bcast:send') {
      if (!ctx.from) return
      const text = pendingBroadcast.get(ctx.from.id)
      pendingBroadcast.delete(ctx.from.id)
      if (!text) {
        await ctx.answerCallbackQuery({ text: 'لا يوجد نص', show_alert: true }).catch(() => undefined)
        return
      }
      await ctx.answerCallbackQuery().catch(() => undefined)
      await view(ctx, `📤 جاري الإرسال لـ ${store.all().length} مستخدم...`)
      const result = await broadcast(store, text, (chatId, body) => bot.api.sendMessage(chatId, body, HTML), {
        onProgress: async progress => {
          try {
            const editable = ctx as Context & { editMessageText: (text: string, other?: Record<string, unknown>) => Promise<unknown> }
            await editable.editMessageText(`📤 ${progress.sent + progress.failed}/${progress.total} ...`)
          } catch {
            // progress updates are best effort
          }
        }
      })
      return view(ctx, `✅ تم البث\nنجح: <b>${result.sent}</b> · فشل: <b>${result.failed}</b>`, new InlineKeyboard().text('◀️ اللوحة', 'a:panel'))
    }
    if (action === 'features') {
      await ctx.answerCallbackQuery().catch(() => undefined)
      return view(ctx, featuresText(store, custom), featuresKeyboard(store, custom))
    }
    if (action.startsWith('feat:')) {
      const feature = data.split(':')[1]
      const global = store.global()
      if (feature === 'alerts') await store.updateGlobal({ alertsEnabled: !global.alertsEnabled })
      else if (feature === 'digest') await store.updateGlobal({ digestEnabled: !global.digestEnabled })
      else if (feature === 'maintenance') await store.updateGlobal({ maintenance: !global.maintenance })
      await ctx.answerCallbackQuery({ text: 'تم التحديث' }).catch(() => undefined)
      return view(ctx, featuresText(store, custom), featuresKeyboard(store, custom))
    }
    if (action === 'health') {
      const events = await calendar.all()
      const now = Date.now()
      const upcoming = events.filter(event => new Date(event.date).getTime() >= now).length
      await ctx.answerCallbackQuery().catch(() => undefined)
      return view(
        ctx,
        [
          '🩺 <b>صحة النظام</b>',
          '',
          `الأحداث المحمّلة: <b>${events.length}</b>`,
          `القادمة: <b>${upcoming}</b>`,
          `آخر حدث: <i>${events.at(-1)?.title ?? '—'}</i>`,
          `الكاش: <b>${events.length > 0 ? 'جاهز' : 'فارغ'}</b>`,
          `العملية: <b>${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB</b>`,
          `مدة التشغيل: <b>${Math.floor((Date.now() - startedAt) / 60000)} دقيقة</b>`
        ].join('\n'),
        new InlineKeyboard().text('♻️ تحديث الكاش', 'a:cache').row().text('◀️ رجوع', 'a:panel')
      )
    }
    if (action.startsWith('notify:')) {
      const id = Number(data.split(':')[1])
      await ctx.answerCallbackQuery().catch(() => undefined)
      try {
        await bot.api.sendMessage(id, '📣 رسالة من إدارة البوت\n\nالتقويم الاقتصادي بينبّهك قبل الأخبار القوية. أي اقتراح؟ ردّ على هالرسالة.', HTML)
        return view(ctx, `✅ تم إشعار <code>${id}</code>.`, new InlineKeyboard().text('◀️ رجوع', 'a:panel'))
      } catch {
        return view(ctx, `⚠️ ما قدرنا نوصل لـ <code>${id}</code>.`, new InlineKeyboard().text('◀️ رجوع', 'a:panel'))
      }
    }
    if (action === 'cache') {
      calendar.invalidate()
      await ctx.answerCallbackQuery({ text: 'تم تحديث الكاش' }).catch(() => undefined)
      return adminPanel(ctx)
    }
    await ctx.answerCallbackQuery().catch(() => undefined)
  })

  bot.on('message:text', async ctx => {
    const settings = settingsFor(ctx)
    if (!settings) return
    if (ctx.message.text.startsWith('/')) return
    if (ctx.from && pendingBroadcast.has(ctx.from.id) && store.isAdmin(ctx.from.id)) {
      const text = ctx.message.text
      pendingBroadcast.set(ctx.from.id, text)
      await view(ctx, broadcastPreview(text), broadcastKeyboard())
      return
    }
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
export function reminderText(event: EconomicEvent, lead: number, settings: BotSettings, _custom?: CustomEmojiMap): string {
  return formatAlertGroup({ currency: event.currency, lead, events: [event] }, settings)
}

function valueSuffix(value: string | null): string {
  if (!value) return ''
  const match = /(%|[KMBT])$/i.exec(value.trim())
  return match ? match[1]!.toUpperCase() : ''
}

/** Surprise in the units the feed used, e.g. `+0.2%` or `+30K`. */
function formatSurpriseValue(event: EconomicEvent, surprise: number): string {
  const suffix = valueSuffix(event.actual)
  let amount = surprise
  let unit = ''
  if (suffix && suffix === valueSuffix(event.forecast)) {
    unit = suffix
    if (suffix === 'K') amount = surprise / 1_000
    else if (suffix === 'M') amount = surprise / 1_000_000
    else if (suffix === 'B') amount = surprise / 1_000_000_000
    else if (suffix === 'T') amount = surprise / 1_000_000_000_000
  }
  const sign = amount > 0 ? '+' : ''
  return `${sign}${String(Number(amount.toFixed(6)))}${unit}`
}

/** Compact follow-up message with the actual value after a release. */
export function resultText(event: EconomicEvent, settings: BotSettings, _custom?: CustomEmojiMap): string {
  const ar = settings.language === 'ar'
  const surprise = surpriseFor(event)
  const values: string[] = []
  if (event.actual) values.push(ar ? `الفعلي: <code>${escapeHtml(event.actual)}</code>` : `Actual: <code>${escapeHtml(event.actual)}</code>`)
  if (event.forecast) values.push(ar ? `التوقع: <code>${escapeHtml(event.forecast)}</code>` : `Forecast: <code>${escapeHtml(event.forecast)}</code>`)
  if (surprise !== null) {
    const text = formatSurpriseValue(event, surprise)
    values.push(ar ? `المفاجأة: <code>${text}</code>` : `Surprise: <code>${text}</code>`)
  }
  if (event.previous) values.push(ar ? `السابق: <code>${escapeHtml(event.previous)}</code>` : `Previous: <code>${escapeHtml(event.previous)}</code>`)
  const lines = [
    ar ? `✅ <b>النتيجة</b> · <b>${escapeHtml(event.currency)}</b>` : `✅ <b>Result</b> · <b>${escapeHtml(event.currency)}</b>`,
    `<b>${escapeHtml(event.title)}</b>`,
    `🕒 <code>${formatTime(event.date, { timeZone: settings.timeZone })}</code> · ${escapeHtml(settings.timeZone)}`
  ]
  if (values.length > 0) lines.push(`📊 ${values.join(' · ')}`)
  return lines.join('\n')
}

export function digestText(events: EconomicEvent[], settings: BotSettings, now: Date, custom?: CustomEmojiMap): string {
  const day = localDay(now, settings.timeZone)
  return renderList(events, settings, t(settings).digestTitle(day), custom)
}

export function weeklyText(events: EconomicEvent[], settings: BotSettings, now: Date, custom?: CustomEmojiMap): string {
  return renderList(events, settings, t(settings).weeklyTitle, custom)
}

export { digestEvents, formatTime }
export { currencyKeyboard, digestKeyboard, impactKeyboard, leadKeyboard, settingsKeyboard, timezoneKeyboard } from './ui.js'
