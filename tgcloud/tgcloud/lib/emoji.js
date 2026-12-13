// lib/emoji.js — unicode glyphs ported from src/emoji.ts. Custom (premium)
// emoji ids are not supported on tgcloud: plain glyphs only, HTML-safe.

export const UNICODE_EMOJI = {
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
  arrow: '➡️',
};

/** Glyph for one emoji key, `⚪` when unknown. */
export function emoji(key) {
  return UNICODE_EMOJI[key] ?? '⚪';
}

/** Badge for an impact level. */
export function impactEmoji(impact) {
  return ['high', 'medium', 'low', 'holiday'].includes(impact) ? emoji(impact) : emoji('unknown');
}
