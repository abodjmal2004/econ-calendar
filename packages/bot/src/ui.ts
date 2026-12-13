import { InlineKeyboard } from 'grammy'
import { formatTime, type EconomicEvent } from 'econ-calendar'
import { emoji, impactEmoji, type CustomEmojiMap, type EmojiOptions } from './emoji.js'
import { t } from './i18n.js'
import { IMPACT_CHOICES, LEAD_CHOICES, WEEKDAY_NAMES, localDay } from './scheduler.js'
import type { BotSettings } from './store.js'

export const DIVIDER = '━━━━━━━━━━━━━━━━━━'
export const THIN_DIVIDER = '┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄'

export const TIMEZONE_PRESETS = [
  'Asia/Amman',
  'Asia/Riyadh',
  'Asia/Dubai',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'Asia/Tokyo',
  'UTC'
] as const

export const DIGEST_HOURS = [6, 7, 8, 9, 10, 12, 18, 21] as const

/** Popular currencies, always offered even before the feed loads. */
export const DEFAULT_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'CNY'] as const

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function options(settings: BotSettings, custom?: CustomEmojiMap): EmojiOptions {
  return { custom, html: true }
}

export function header(title: string, subtitle: string, settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  return [
    `${emoji('spark', e)} <b>${escapeHtml(title)}</b>`,
    `<blockquote>${emoji('calendar', e)} ${escapeHtml(subtitle)}</blockquote>`
  ].join('\n')
}

export function impactBadge(impact: string, settings: BotSettings, custom?: CustomEmojiMap): string {
  const label = impact === 'unknown' ? 'N/A' : impact.toUpperCase()
  return `${impactEmoji(impact, options(settings, custom))} <b>${label}</b>`
}

/** One event card: time first, then impact, currency and the title. */
export function eventCard(event: EconomicEvent, settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  const time = formatTime(event.date, { timeZone: settings.timeZone })
  const badge = impactEmoji(event.impact, e)
  const values: string[] = []
  const fLabel = settings.language === 'ar' ? 'توقع' : 'f'
  const pLabel = settings.language === 'ar' ? 'سابق' : 'p'
  const aLabel = settings.language === 'ar' ? 'فعلي' : 'a'
  if (event.forecast) values.push(`${fLabel}: <code>${escapeHtml(event.forecast)}</code>`)
  if (event.actual) values.push(`${aLabel}: <code>${escapeHtml(event.actual)}</code>`)
  if (event.previous) values.push(`${pLabel}: <code>${escapeHtml(event.previous)}</code>`)
  const lines = [
    `🕒 <code>${time}</code>  ${badge}  <b>${event.currency}</b>`,
    `     <b>${escapeHtml(event.title)}</b>`
  ]
  if (values.length > 0) lines.push(`     <i>${values.join('  ·  ')}</i>`)
  return lines.join('\n')
}

/** Day header used between cards. */
export function dayHeader(day: string, timeZone: string, settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  const label = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(`${day}T12:00:00Z`))
  return `${emoji('arrow', e)} <b>${escapeHtml(label)}</b>`
}

export function summary(events: EconomicEvent[], settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  const high = events.filter(event => event.impact === 'high').length
  const medium = events.filter(event => event.impact === 'medium').length
  const low = events.filter(event => event.impact === 'low').length
  return [
    THIN_DIVIDER,
    settings.language === 'ar'
      ? `${emoji('chart', e)} <b>${events.length}</b> خبر · ${impactEmoji('high', e)} ${high} قوي · ${impactEmoji('medium', e)} ${medium} متوسط · ${impactEmoji('low', e)} ${low} ضعيف`
      : `${emoji('chart', e)} <b>${events.length}</b> events · ${impactEmoji('high', e)} ${high} · ${impactEmoji('medium', e)} ${medium} · ${impactEmoji('low', e)} ${low}`,
    `<i>${escapeHtml(settings.timeZone)}</i>`
  ].join('\n')
}

export function emptyState(settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  return [
    `<blockquote>${emoji('mute', e)} ${escapeHtml(t(settings).noEvents)}</blockquote>`,
    `<i>${escapeHtml(t(settings).chooseImpactHint)}</i>`
  ].join('\n')
}

/** Render a list of events as cards grouped by local day. */
export function renderList(events: EconomicEvent[], settings: BotSettings, title: string, custom?: CustomEmojiMap): string {
  if (events.length === 0) return `${header(title, t(settings).subtitleEmpty, settings, custom)}\n\n${emptyState(settings, custom)}`
  const blocks: string[] = [header(title, new Intl.DateTimeFormat('en-GB', { timeZone: settings.timeZone, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()), settings, custom), '']
  let current = ''
  for (const event of events) {
    const day = localDay(new Date(event.date), settings.timeZone)
    if (day !== current) {
      current = day
      blocks.push(dayHeader(day, settings.timeZone, settings, custom))
    }
    blocks.push(eventCard(event, settings, custom))
  }
  blocks.push('', summary(events, settings, custom))
  return blocks.join('\n')
}

/** Home screen. */
export function menuText(settings: BotSettings, custom?: CustomEmojiMap, nextEvent?: EconomicEvent): string {
  const e = options(settings, custom)
  const lines = [
    `${emoji('fire', e)} <b>Econ Calendar</b>`,
    `<blockquote>${emoji('shield', e)} ${escapeHtml(t(settings).tagline)}</blockquote>`,
    ''
  ]
  if (nextEvent) {
    lines.push(
      `<b>${escapeHtml(t(settings).nextRelease)}</b>`,
      `${impactBadge(nextEvent.impact, settings, custom)} <b>${nextEvent.currency}</b> · ${escapeHtml(nextEvent.title)}`,
      `${emoji('clock', e)} <code>${formatTime(nextEvent.date, { timeZone: settings.timeZone })}</code> · ${escapeHtml(settings.timeZone)}`,
      ''
    )
  }
  lines.push(
    DIVIDER,
    `${settings.alertsEnabled ? emoji('bell', e) : emoji('bellOff', e)} ${escapeHtml(t(settings).alertsStatus(settings.alertsEnabled))}`,
    `${settings.resultsEnabled ? emoji('bell', e) : emoji('bellOff', e)} ${escapeHtml(t(settings).resultsStatus(settings.resultsEnabled))}`,
    `${settings.digestEnabled ? emoji('digest', e) : emoji('mute', e)} ${escapeHtml(t(settings).digestStatus(settings.digestEnabled, settings.digestHour))}`,
    `${settings.weeklyEnabled ? emoji('week', e) : emoji('mute', e)} ${escapeHtml(t(settings).weeklyStatus(settings.weeklyEnabled, settings.weeklyDay, settings.weeklyHour))}`,
    `${emoji('filter', e)} ${escapeHtml(t(settings).filterStatus(settings.impacts.join(', '), settings.currencies.length > 0 ? settings.currencies.join(', ') : t(settings).all))}`,
    `${emoji('clock', e)} ${escapeHtml(settings.alertLeadMinutes.map(minute => `${minute}m`).join(' · '))} ${escapeHtml(t(settings).beforeEvent)}`,
    DIVIDER
  )
  return lines.join('\n')
}

export function menuKeyboard(settings: BotSettings, custom?: CustomEmojiMap): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  return new InlineKeyboard()
    .text(`${emoji('today', e)} ${s.buttonToday}`, 'm:today')
    .text(`${emoji('tomorrow', e)} ${s.buttonTomorrow}`, 'm:tomorrow')
    .row()
    .text(`${emoji('week', e)} ${s.buttonWeek}`, 'm:week')
    .text(`${emoji('next', e)} ${s.buttonNext}`, 'm:next')
    .row()
    .text(`📣 ${settings.language === 'ar' ? 'القنوات' : 'Channels'}`, 'm:channels')
    .row()
    .text(`${emoji('settings', e)} ${s.buttonSettings}`, 'm:settings')
    .text(`${emoji('info', e)} ${s.buttonAbout}`, 'm:about')
}

export function listKeyboard(settings: BotSettings, custom?: CustomEmojiMap): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  return new InlineKeyboard()
    .text(`${emoji('today', e)} ${s.buttonToday}`, 'm:today')
    .text(`${emoji('week', e)} ${s.buttonWeek}`, 'm:week')
    .row()
    .text(`${emoji('settings', e)} ${s.buttonSettings}`, 'm:settings')
    .text(`${emoji('back', e)} ${s.buttonMenu}`, 'm:menu')
}

export function settingsText(settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  const s = t(settings)
  const muted = settings.mutedUntil && settings.mutedUntil > Date.now()
  return [
    `${emoji('settings', e)} <b>${escapeHtml(s.settingsTitle)}</b>`,
    `<blockquote>${escapeHtml(s.settingsHint)}</blockquote>`,
    DIVIDER,
    `${settings.alertsEnabled ? emoji('bell', e) : emoji('bellOff', e)} <b>${escapeHtml(s.labelAlerts)}</b> · ${settings.alertsEnabled ? escapeHtml(s.on) : escapeHtml(s.off)}`,
    `${settings.resultsEnabled ? emoji('bell', e) : emoji('bellOff', e)} <b>${escapeHtml(s.labelResults)}</b> · ${settings.resultsEnabled ? escapeHtml(s.on) : escapeHtml(s.off)}`,
    `${settings.digestEnabled ? emoji('digest', e) : emoji('mute', e)} <b>${escapeHtml(s.labelDigest)}</b> · ${settings.digestEnabled ? `${String(settings.digestHour).padStart(2, '0')}:00` : escapeHtml(s.off)}`,
    `${settings.weeklyEnabled ? emoji('week', e) : emoji('mute', e)} <b>${escapeHtml(s.labelWeekly)}</b> · ${escapeHtml(s.weeklyStatus(settings.weeklyEnabled, settings.weeklyDay, settings.weeklyHour))}`,
    `${emoji('filter', e)} <b>${escapeHtml(s.labelImpact)}</b> · ${escapeHtml(settings.impacts.join(', ') || '—')}`,
    `${emoji('globe', e)} <b>${escapeHtml(s.labelCurrencies)}</b> · ${escapeHtml(settings.currencies.length > 0 ? settings.currencies.join(', ') : s.all)}`,
    `${emoji('clock', e)} <b>${escapeHtml(s.labelLead)}</b> · ${settings.alertLeadMinutes.map(minute => `${minute}m`).join(' · ')}`,
    `${emoji('language', e)} <b>${escapeHtml(s.labelTimezone)}</b> · <code>${escapeHtml(settings.timeZone)}</code>`,
    `${muted ? emoji('mute', e) : emoji('shield', e)} <b>${escapeHtml(s.labelStatus)}</b> · ${muted ? escapeHtml(s.mutedLabel) : escapeHtml(s.activeLabel)}`,
    DIVIDER
  ].join('\n')
}

export function settingsKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  return new InlineKeyboard()
    .text(`${settings.alertsEnabled ? emoji('bell', e) : emoji('bellOff', e)} ${s.buttonAlerts}`, `${prefix}:alerts`)
    .text(`${emoji('digest', e)} ${s.buttonDigest}`, `${prefix}:digest`)
    .row()
    .text(`${settings.resultsEnabled ? emoji('bell', e) : emoji('bellOff', e)} ${s.buttonResults}`, `${prefix}:results`)
    .row()
    .text(`${emoji('filter', e)} ${s.buttonImpact}`, `${prefix}:impact`)
    .text(`${emoji('globe', e)} ${s.buttonCurrencies}`, `${prefix}:cur`)
    .row()
    .text(`${emoji('clock', e)} ${s.buttonLead}`, `${prefix}:lead`)
    .text(`${emoji('language', e)} ${s.buttonLanguage}`, `${prefix}:lang`)
    .row()
    .text(`${emoji('globe', e)} ${s.buttonTimezone}`, `${prefix}:tz`)
    .text(`${emoji('mute', e)} ${s.buttonMute}`, `${prefix}:mute`)
    .row()
    .text(`${emoji('week', e)} ${s.buttonWeekly}`, `${prefix}:weekly`)
    .text(`${emoji('back', e)} ${s.buttonMenu}`, 'm:menu')
}

export function impactKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  const keyboard = new InlineKeyboard()
  for (const impact of IMPACT_CHOICES) {
    const active = settings.impacts.includes(impact)
    keyboard.text(`${active ? emoji('check', e) : impactEmoji(impact, e)} ${impact}`, `s:impact:${impact}`).row()
  }
  return keyboard.text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
}

export function leadKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  const keyboard = new InlineKeyboard()
  for (const lead of LEAD_CHOICES) {
    const active = settings.alertLeadMinutes.includes(lead)
    keyboard.text(`${active ? emoji('check', e) : emoji('clock', e)} ${lead}m`, `s:lead:${lead}`)
  }
  return keyboard.row().text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
}

export function currencyKeyboard(settings: BotSettings, currencies: string[], custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  const keyboard = new InlineKeyboard()
  const list = currencies.length > 0 ? currencies : [...DEFAULT_CURRENCIES]
  list.slice(0, 18).forEach((currency, index) => {
    const active = settings.currencies.includes(currency)
    keyboard.text(`${active ? emoji('check', e) : ''}${currency}`, `s:cur:${currency}`)
    if (index % 3 === 2) keyboard.row()
  })
  keyboard.row()
    .text(`${settings.currencies.length === 0 ? emoji('check', e) : ''}${s.allCurrencies}`, `${prefix}:cur:all`)
    .text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
  return keyboard
}

export function digestKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  const keyboard = new InlineKeyboard()
  DIGEST_HOURS.forEach((hour, index) => {
    const active = settings.digestEnabled && settings.digestHour === hour
    keyboard.text(`${active ? emoji('check', e) : ''}${String(hour).padStart(2, '0')}:00`, `s:digest:${hour}`)
    if (index % 4 === 3) keyboard.row()
  })
  return keyboard
    .row()
    .text(`${settings.digestEnabled ? emoji('cross', e) : emoji('check', e)} ${s.disableDigest}`, `${prefix}:digest:off`)
    .text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
}

export function weeklyKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  const keyboard = new InlineKeyboard()
  WEEKDAY_NAMES.forEach((day, index) => {
    const active = settings.weeklyEnabled && settings.weeklyDay === index
    keyboard.text(`${active ? emoji('check', e) : ''}${day}`, `${prefix}:weekly:${index}`)
  })
  return keyboard.row()
    .text(`${settings.weeklyEnabled ? emoji('cross', e) : emoji('check', e)} ${s.disableWeekly}`, `${prefix}:weekly:off`)
    .text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
}

export function timezoneKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  const keyboard = new InlineKeyboard()
  TIMEZONE_PRESETS.forEach((zone, index) => {
    const active = settings.timeZone === zone
    keyboard.text(`${active ? emoji('check', e) : ''}${zone.replace('_', ' ')}`, `s:tz:${zone}`)
    if (index % 2 === 1) keyboard.row()
  })
  return keyboard
    .row()
    .text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
}

export function languageKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  return new InlineKeyboard()
    .text(`${settings.language === 'ar' ? emoji('check', e) : ''} العربية`, `${prefix}:lang:ar`)
    .text(`${settings.language === 'en' ? emoji('check', e) : ''} English`, `${prefix}:lang:en`)
    .row()
    .text(`${emoji('back', e)} ${t(settings).buttonBack}`, `${prefix}:settings`)
}

export function muteKeyboard(settings: BotSettings, custom?: CustomEmojiMap, prefix: string = 's'): InlineKeyboard {
  const e = { custom, html: false }
  const s = t(settings)
  return new InlineKeyboard()
    .text(`${emoji('mute', e)} 30m`, `${prefix}:mute:30`)
    .text(`${emoji('mute', e)} 1h`, `${prefix}:mute:60`)
    .text(`${emoji('mute', e)} 4h`, `${prefix}:mute:240`)
    .row()
    .text(`${emoji('bell', e)} ${s.unmuteButton}`, `${prefix}:mute:off`)
    .text(`${emoji('back', e)} ${s.buttonBack}`, `${prefix}:settings`)
}

export function aboutText(settings: BotSettings, custom?: CustomEmojiMap): string {
  const e = options(settings, custom)
  const s = t(settings)
  return [
    `${emoji('info', e)} <b>${escapeHtml(s.aboutTitle)}</b>`,
    `<blockquote>${escapeHtml(s.aboutBody)}</blockquote>`,
    DIVIDER,
    `${emoji('chart', e)} ${escapeHtml(s.aboutData)}`,
    `${emoji('shield', e)} ${escapeHtml(s.aboutPrivacy)}`,
    `${emoji('star', e)} ${escapeHtml(s.aboutOpenSource)}`,
    DIVIDER,
    `<i>${escapeHtml(s.aboutVersion)}</i>`
  ].join('\n')
}

export function aboutKeyboard(settings: BotSettings, custom?: CustomEmojiMap): InlineKeyboard {
  const e = { custom, html: false }
  return new InlineKeyboard().text(`${emoji('back', e)} ${t(settings).buttonMenu}`, 'm:menu')
}
