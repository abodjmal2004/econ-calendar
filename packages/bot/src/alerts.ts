import { formatTime, type EconomicEvent } from 'econ-calendar'
import type { BotSettings } from './store.js'
import type { DueReminder } from './scheduler.js'

/** Arabic names for the currencies traders follow most. */
export const CURRENCY_NAMES_AR: Record<string, string> = {
  USD: 'الدولار الأمريكي',
  EUR: 'اليورو',
  GBP: 'الجنيه الإسترليني',
  JPY: 'الين الياباني',
  AUD: 'الدولار الأسترالي',
  NZD: 'الدولار النيوزيلندي',
  CAD: 'الدولار الكندي',
  CHF: 'الفرنك السويسري',
  CNY: 'اليوان الصيني',
  TRY: 'الليرة التركية',
  SAR: 'الريال السعودي',
  AED: 'الدرهم الإماراتي',
  EGP: 'الجنيه المصري'
}

const FLAGS: Record<string, string> = {
  USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵', AUD: '🇦🇺', NZD: '🇳🇿', CAD: '🇨🇦', CHF: '🇨🇭',
  CNY: '🇨🇳', TRY: '🇹🇷', SAR: '🇸🇦', AED: '🇦🇪', EGP: '🇪🇬'
}

const IMPACT_BADGE: Record<string, string> = {
  high: '🟥',
  medium: '🟧',
  low: '🟨',
  holiday: '🏖️',
  unknown: '⬜️'
}

export interface AlertGroup {
  currency: string
  lead: number
  events: EconomicEvent[]
}

/** Group due reminders so one currency gets one message, not one per event. */
export function groupDue(due: DueReminder[]): AlertGroup[] {
  const groups = new Map<string, AlertGroup>()
  for (const item of due) {
    const key = `${item.event.currency}:${item.lead}`
    const group = groups.get(key) ?? { currency: item.event.currency, lead: item.lead, events: [] }
    if (!group.events.some(event => event.id === item.event.id)) group.events.push(item.event)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.events[0]!.date.localeCompare(b.events[0]!.date))
}

export function currencyName(currency: string, language: 'ar' | 'en' = 'ar'): string {
  if (language === 'en') return currency
  return CURRENCY_NAMES_AR[currency] ?? currency
}

export function currencyFlag(currency: string): string {
  return FLAGS[currency] ?? '🏳️'
}

/**
 * One reminder message per currency, e.g.
 *
 * 🚨 #تنبيه :
 * 💵 أخبار الدولار الأمريكي المهمة بعد 5 دقائق .. 🇺🇸
 * 🖱️ مؤشر أسعار المستهلك
 * ⏰ 16:30 (Asia/Amman)
 */
export function formatAlertGroup(group: AlertGroup, settings: BotSettings): string {
  const { currency, lead, events } = group
  const name = currencyName(currency, settings.language)
  const flag = currencyFlag(currency)
  const lines: string[] = []

  if (settings.language === 'ar') {
    const impact = events.some(event => event.impact === 'high') ? 'المهمة' : 'الاقتصادية'
    lines.push('🚨 <b>#تنبيه</b> :', '')
    lines.push(`💵 <b>أخبار ${name} ${impact} بعد ${lead} دقائق</b> .. ${flag}`)
    lines.push('')
    for (const event of events) {
      lines.push(`${IMPACT_BADGE[event.impact] ?? '⬜️'} ${event.title}`)
    }
    const first = events[0]!
    lines.push('')
    lines.push(`⬅️ بعد <b>${lead}</b> دقائق .. 🔥`)
    lines.push(`🕒 التوقيت: <code>${formatTime(first.date, { timeZone: settings.timeZone })}</code> · ${settings.timeZone}`)
    if (first.forecast || first.previous) {
      const values = [first.forecast ? `التوقع: ${first.forecast}` : '', first.previous ? `السابق: ${first.previous}` : ''].filter(Boolean).join(' · ')
      lines.push(`📊 ${values}`)
    }
  } else {
    lines.push('🚨 <b>#ALERT</b>', '')
    lines.push(`${flag} <b>${currency} high-impact news in ${lead} minutes</b>`)
    lines.push('')
    for (const event of events) lines.push(`${IMPACT_BADGE[event.impact] ?? '⬜️'} ${event.title}`)
    const first = events[0]!
    lines.push('')
    lines.push(`🕒 <code>${formatTime(first.date, { timeZone: settings.timeZone })}</code> · ${settings.timeZone}`)
    if (first.forecast || first.previous) {
      lines.push(`📊 ${[first.forecast ? `Forecast: ${first.forecast}` : '', first.previous ? `Previous: ${first.previous}` : ''].filter(Boolean).join(' · ')}`)
    }
  }

  return lines.join('\n')
}

/** Welcome message posted when the bot is added to a channel or group. */
export function channelWelcome(title: string, language: 'ar' | 'en'): string {
  if (language === 'en') {
    return [
      `✅ Thanks for adding me to <b>${title}</b>.`,
      '',
      'I will post a reminder before every high-impact economic release.',
      '',
      'Owner commands: /settings to change impact, currencies, lead time and timezone; /today and /week for schedules.'
    ].join('\n')
  }
  return [
    `✅ تم إضافة البوت إلى <b>${title}</b>.`,
    '',
    'رح أنشر تنبيه قبل كل خبر اقتصادي قوي، مع التوقيت والتوقع.',
    '',
    'أوامر المالك: /settings لتغيير التأثير والعملات ووقت التنبيه والمنطقة الزمنية، و/today و/week لعرض الجدول.'
  ].join('\n')
}
