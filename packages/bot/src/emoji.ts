/**
 * Custom emoji support.
 *
 * Telegram lets bots send premium custom emoji as `<tg-emoji emoji-id="...">🔥</tg-emoji>`.
 * IDs belong to sticker packs, so they cannot be invented: drop your own IDs in
 * `emoji.json` (or the CUSTOM_EMOJI env variable) and the bot will use them,
 * falling back to the unicode glyph everywhere else.
 */

export type EmojiKey =
  | 'calendar'
  | 'today'
  | 'tomorrow'
  | 'week'
  | 'next'
  | 'high'
  | 'medium'
  | 'low'
  | 'holiday'
  | 'unknown'
  | 'settings'
  | 'bell'
  | 'bellOff'
  | 'mute'
  | 'digest'
  | 'globe'
  | 'clock'
  | 'filter'
  | 'language'
  | 'star'
  | 'info'
  | 'back'
  | 'check'
  | 'cross'
  | 'chart'
  | 'spark'
  | 'fire'
  | 'shield'
  | 'arrow'

export const UNICODE_EMOJI: Record<EmojiKey, string> = {
  calendar: '📅',
  today: '🌤️',
  tomorrow: '🌅',
  week: '🗓️',
  next: '⏭️',
  high: '🔴',
  medium: '🟠',
  low: '🟡',
  holiday: '🏖️',
  unknown: '⚪',
  settings: '⚙️',
  bell: '🔔',
  bellOff: '🔕',
  mute: '😴',
  digest: '📬',
  globe: '🌍',
  clock: '🕒',
  filter: '🎯',
  language: '🌐',
  star: '⭐',
  info: 'ℹ️',
  back: '◀️',
  check: '✅',
  cross: '✖️',
  chart: '📈',
  spark: '✨',
  fire: '🔥',
  shield: '🛡️',
  arrow: '➡️'
}

export type CustomEmojiMap = Partial<Record<EmojiKey, string>>

function isSnowflake(value: string): boolean {
  return /^\d{6,25}$/.test(value)
}

export function parseCustomEmoji(raw: string | undefined): CustomEmojiMap {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: CustomEmojiMap = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && isSnowflake(value) && key in UNICODE_EMOJI) out[key as EmojiKey] = value
    }
    return out
  } catch {
    return {}
  }
}

export interface EmojiOptions {
  custom?: CustomEmojiMap
  /** Use `<tg-emoji>` markup (only works with parse_mode HTML). */
  html?: boolean
}

/** Render one emoji, as custom markup when an id exists. */
export function emoji(key: EmojiKey, options: EmojiOptions = {}): string {
  const glyph = UNICODE_EMOJI[key]
  const id = options.custom?.[key]
  if (!id || options.html === false) return glyph
  return `<tg-emoji emoji-id="${id}">${glyph}</tg-emoji>`
}

export function impactEmoji(impact: string, options: EmojiOptions = {}): string {
  const key = (['high', 'medium', 'low', 'holiday'].includes(impact) ? impact : 'unknown') as EmojiKey
  return emoji(key, options)
}

/** Small helper for tests and the /emoji admin command. */
export function describeCustomEmoji(map: CustomEmojiMap): string {
  const entries = Object.entries(map)
  if (entries.length === 0) return 'No custom emoji configured (unicode fallback is used).'
  return entries.map(([key, id]) => `${key}: ${id}`).join('\n')
}
