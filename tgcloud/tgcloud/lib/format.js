// lib/format.js — event cards, lists, the menu/settings screens, reminder text
// and inline keyboards (port of src/ui.ts + src/alerts.ts). Inline keyboards are
// plain arrays of rows: [[{ text, callback_data }], ...].

import { emoji, impactEmoji } from './emoji.js';
import { t } from './i18n.js';

export const DIVIDER = '━━━━━━━━━━━━━━━━━━';
export const THIN_DIVIDER = '┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄';

export const TIMEZONE_PRESETS = [
  'Asia/Amman', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/London', 'Europe/Berlin',
  'America/New_York', 'Asia/Tokyo', 'UTC',
];

export const DIGEST_HOURS = [6, 7, 8, 9, 10, 12, 18, 21];
export const DEFAULT_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'CNY'];
export const IMPACT_CHOICES = ['high', 'medium', 'low'];
export const LEAD_CHOICES = [5, 15, 30, 60];

const CURRENCY_NAMES_AR = {
  USD: 'الدولار الأمريكي', EUR: 'اليورو', GBP: 'الجنيه الإسترليني', JPY: 'الين الياباني',
  AUD: 'الدولار الأسترالي', NZD: 'الدولار النيوزيلندي', CAD: 'الدولار الكندي', CHF: 'الفرنك السويسري',
  CNY: 'اليوان الصيني', TRY: 'الليرة التركية', SAR: 'الريال السعودي', AED: 'الدرهم الإماراتي', EGP: 'الجنيه المصري',
};

const FLAGS = {
  USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵', AUD: '🇦🇺', NZD: '🇳🇿', CAD: '🇨🇦', CHF: '🇨🇭',
  CNY: '🇨🇳', TRY: '🇹🇷', SAR: '🇸🇦', AED: '🇦🇪', EGP: '🇪🇬',
};

const IMPACT_BADGE = { high: '🟥', medium: '🟧', low: '🟨', holiday: '🏖️', unknown: '⬜️' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isValidTimeZone(zone) {
  if (!zone || typeof zone !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Clock time in the chat's timezone, e.g. 16:30. */
export function formatTime(date, timeZone) {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(date));
}

/** Local calendar day as YYYY-MM-DD. */
export function localDay(date, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date));
}

export function localHourMinute(date, timeZone) {
  const parts = {};
  for (const part of new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return { hour: (parts.hour ?? 0) % 24, minute: parts.minute ?? 0 };
}

export function isMuted(chat, nowMs = Date.now()) {
  return typeof chat.mutedUntil === 'number' && chat.mutedUntil * 1000 > nowMs;
}

export function button(text, data) {
  return { text, callback_data: data };
}

export function header(title, subtitle) {
  return [`${emoji('spark')} <b>${escapeHtml(title)}</b>`, `<blockquote>${emoji('calendar')} ${escapeHtml(subtitle)}</blockquote>`].join('\n');
}

export function impactBadge(impact) {
  return `${impactEmoji(impact)} <b>${impact === 'unknown' ? 'N/A' : impact.toUpperCase()}</b>`;
}

/** One event card: time first, then impact, currency and the title. */
export function eventCard(event, chat) {
  const time = formatTime(event.date, chat.timezone);
  const ar = chat.lang === 'ar';
  const values = [];
  if (event.forecast) values.push(`${ar ? 'توقع' : 'f'}: <code>${escapeHtml(event.forecast)}</code>`);
  if (event.actual) values.push(`${ar ? 'فعلي' : 'a'}: <code>${escapeHtml(event.actual)}</code>`);
  if (event.previous) values.push(`${ar ? 'سابق' : 'p'}: <code>${escapeHtml(event.previous)}</code>`);
  const lines = [
    `🕒 <code>${time}</code>  ${impactEmoji(event.impact)}  <b>${event.currency}</b>`,
    `     <b>${escapeHtml(event.title)}</b>`,
  ];
  if (values.length > 0) lines.push(`     <i>${values.join('  ·  ')}</i>`);
  return lines.join('\n');
}

export function dayHeader(day, timeZone) {
  const label = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'short' }).format(new Date(`${day}T12:00:00Z`));
  return `${emoji('arrow')} <b>${escapeHtml(label)}</b>`;
}

export function summary(events, chat) {
  const high = events.filter((event) => event.impact === 'high').length;
  const medium = events.filter((event) => event.impact === 'medium').length;
  const low = events.filter((event) => event.impact === 'low').length;
  const counts = chat.lang === 'ar'
    ? `<b>${events.length}</b> خبر · ${impactEmoji('high')} ${high} قوي · ${impactEmoji('medium')} ${medium} متوسط · ${impactEmoji('low')} ${low} ضعيف`
    : `<b>${events.length}</b> events · ${impactEmoji('high')} ${high} · ${impactEmoji('medium')} ${medium} · ${impactEmoji('low')} ${low}`;
  return [THIN_DIVIDER, `${emoji('chart')} ${counts}`, `<i>${escapeHtml(chat.timezone)}</i>`].join('\n');
}

export function emptyState(chat) {
  return [
    `<blockquote>${emoji('mute')} ${escapeHtml(t(chat).noEvents)}</blockquote>`,
    `<i>${escapeHtml(t(chat).chooseImpactHint)}</i>`,
  ].join('\n');
}

/** Render events as cards grouped by local day. */
export function renderList(events, chat, title) {
  if (events.length === 0) return `${header(title, t(chat).subtitleEmpty)}\n\n${emptyState(chat)}`;
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: chat.timezone, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  const blocks = [header(title, today), ''];
  let current = '';
  for (const event of events) {
    const day = localDay(event.date, chat.timezone);
    if (day !== current) {
      current = day;
      blocks.push(dayHeader(day, chat.timezone));
    }
    blocks.push(eventCard(event, chat));
  }
  blocks.push('', summary(events, chat));
  return blocks.join('\n');
}

// ---- Menu / settings screens ------------------------------------------------

export function menuText(chat, nextEvent) {
  const s = t(chat);
  const lines = [`${emoji('fire')} <b>Econ Calendar</b>`, `<blockquote>${emoji('shield')} ${escapeHtml(s.tagline)}</blockquote>`, ''];
  if (nextEvent) {
    lines.push(
      `<b>${escapeHtml(s.nextRelease)}</b>`,
      `${impactBadge(nextEvent.impact)} <b>${nextEvent.currency}</b> · ${escapeHtml(nextEvent.title)}`,
      `${emoji('clock')} <code>${formatTime(nextEvent.date, chat.timezone)}</code> · ${escapeHtml(chat.timezone)}`,
      '',
    );
  }
  lines.push(
    DIVIDER,
    `${chat.alertsEnabled ? emoji('bell') : emoji('bellOff')} ${escapeHtml(s.alertsStatus(chat.alertsEnabled))}`,
    `${chat.digestEnabled ? emoji('digest') : emoji('mute')} ${escapeHtml(s.digestStatus(chat.digestEnabled, chat.digestHour))}`,
    `${emoji('filter')} ${escapeHtml(s.filterStatus((chat.impacts || []).join(', '), (chat.currencies || []).length > 0 ? chat.currencies.join(', ') : s.all))}`,
    `${emoji('clock')} ${escapeHtml((chat.leadMinutes || []).map((minute) => `${minute}m`).join(' · '))} ${escapeHtml(s.beforeEvent)}`,
    DIVIDER,
  );
  return lines.join('\n');
}

export function menuKeyboard(chat) {
  const s = t(chat);
  return [
    [button(`${emoji('today')} ${s.buttonToday}`, 'm:today'), button(`${emoji('tomorrow')} ${s.buttonTomorrow}`, 'm:tomorrow')],
    [button(`${emoji('week')} ${s.buttonWeek}`, 'm:week'), button(`${emoji('next')} ${s.buttonNext}`, 'm:next')],
    [button(`📣 ${chat.lang === 'ar' ? 'القنوات' : 'Channels'}`, 'm:channels')],
    [button(`${emoji('settings')} ${s.buttonSettings}`, 'm:settings'), button(`${emoji('info')} ${s.buttonAbout}`, 'm:about')],
  ];
}

export function listKeyboard(chat, page = 0, pages = 1) {
  const s = t(chat);
  const rows = [];
  if (pages > 1) {
    rows.push([
      button('◀️', `pg:${Math.max(0, page - 1)}`),
      button(`${page + 1}/${pages}`, 'm:noop'),
      button('▶️', `pg:${Math.min(pages - 1, page + 1)}`),
    ]);
  }
  rows.push([button(`${emoji('today')} ${s.buttonToday}`, 'm:today'), button(`${emoji('week')} ${s.buttonWeek}`, 'm:week')]);
  rows.push([button(`${emoji('settings')} ${s.buttonSettings}`, 'm:settings'), button(`${emoji('back')} ${s.buttonMenu}`, 'm:menu')]);
  return rows;
}

export function settingsText(chat) {
  const s = t(chat);
  const muted = isMuted(chat);
  return [
    `${emoji('settings')} <b>${escapeHtml(s.settingsTitle)}</b>`,
    `<blockquote>${escapeHtml(s.settingsHint)}</blockquote>`,
    DIVIDER,
    `${chat.alertsEnabled ? emoji('bell') : emoji('bellOff')} <b>${escapeHtml(s.labelAlerts)}</b> · ${escapeHtml(chat.alertsEnabled ? s.on : s.off)}`,
    `${chat.digestEnabled ? emoji('digest') : emoji('mute')} <b>${escapeHtml(s.labelDigest)}</b> · ${chat.digestEnabled ? `${String(chat.digestHour).padStart(2, '0')}:00` : escapeHtml(s.off)}`,
    `${emoji('filter')} <b>${escapeHtml(s.labelImpact)}</b> · ${escapeHtml((chat.impacts || []).join(', ') || '—')}`,
    `${emoji('globe')} <b>${escapeHtml(s.labelCurrencies)}</b> · ${escapeHtml((chat.currencies || []).length > 0 ? chat.currencies.join(', ') : s.all)}`,
    `${emoji('clock')} <b>${escapeHtml(s.labelLead)}</b> · ${(chat.leadMinutes || []).map((minute) => `${minute}m`).join(' · ')}`,
    `${emoji('language')} <b>${escapeHtml(s.labelTimezone)}</b> · <code>${escapeHtml(chat.timezone)}</code>`,
    `${muted ? emoji('mute') : emoji('shield')} <b>${escapeHtml(s.labelStatus)}</b> · ${escapeHtml(muted ? s.mutedLabel : s.activeLabel)}`,
    DIVIDER,
  ].join('\n');
}

export function settingsKeyboard(chat, prefix = 's') {
  const s = t(chat);
  return [
    [button(`${chat.alertsEnabled ? emoji('bell') : emoji('bellOff')} ${s.buttonAlerts}`, `${prefix}:alerts`), button(`${emoji('digest')} ${s.buttonDigest}`, `${prefix}:digest`)],
    [button(`${emoji('filter')} ${s.buttonImpact}`, `${prefix}:impact`), button(`${emoji('globe')} ${s.buttonCurrencies}`, `${prefix}:cur`)],
    [button(`${emoji('clock')} ${s.buttonLead}`, `${prefix}:lead`), button(`${emoji('language')} ${s.buttonLanguage}`, `${prefix}:lang`)],
    [button(`${emoji('globe')} ${s.buttonTimezone}`, `${prefix}:tz`), button(`${emoji('mute')} ${s.buttonMute}`, `${prefix}:mute`)],
    [button(`${emoji('back')} ${s.buttonMenu}`, 'm:menu')],
  ];
}

export function impactKeyboard(chat, prefix = 's') {
  const rows = IMPACT_CHOICES.map((impact) => [
    button(`${(chat.impacts || []).includes(impact) ? emoji('check') : impactEmoji(impact)} ${impact}`, `${prefix}:impact:${impact}`),
  ]);
  rows.push([button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`)]);
  return rows;
}

export function leadKeyboard(chat, prefix = 's') {
  const rows = [LEAD_CHOICES.map((lead) => button(`${(chat.leadMinutes || []).includes(lead) ? emoji('check') : emoji('clock')} ${lead}m`, `${prefix}:lead:${lead}`))];
  rows.push([button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`)]);
  return rows;
}

export function currencyKeyboard(chat, currencies, prefix = 's') {
  const list = currencies.length > 0 ? currencies : DEFAULT_CURRENCIES;
  const rows = [];
  list.slice(0, 18).forEach((currency, index) => {
    const active = (chat.currencies || []).includes(currency);
    const item = button(`${active ? emoji('check') : ''}${currency}`, `${prefix}:cur:${currency}`);
    if (index % 3 === 0) rows.push([item]);
    else rows[rows.length - 1].push(item);
  });
  rows.push([
    button(`${(chat.currencies || []).length === 0 ? emoji('check') : ''}${t(chat).allCurrencies}`, `${prefix}:cur:all`),
    button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`),
  ]);
  return rows;
}

export function digestKeyboard(chat, prefix = 's') {
  const rows = [];
  DIGEST_HOURS.forEach((hour, index) => {
    const active = chat.digestEnabled && chat.digestHour === hour;
    const item = button(`${active ? emoji('check') : ''}${String(hour).padStart(2, '0')}:00`, `${prefix}:digest:${hour}`);
    if (index % 4 === 0) rows.push([item]);
    else rows[rows.length - 1].push(item);
  });
  rows.push([
    button(`${chat.digestEnabled ? emoji('cross') : emoji('check')} ${t(chat).disableDigest}`, `${prefix}:digest:off`),
    button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`),
  ]);
  return rows;
}

export function timezoneKeyboard(chat, prefix = 's') {
  const rows = [];
  TIMEZONE_PRESETS.forEach((zone, index) => {
    const item = button(`${chat.timezone === zone ? emoji('check') : ''}${zone.replace('_', ' ')}`, `${prefix}:tz:${zone}`);
    if (index % 2 === 0) rows.push([item]);
    else rows[rows.length - 1].push(item);
  });
  rows.push([button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`)]);
  return rows;
}

export function languageKeyboard(chat, prefix = 's') {
  return [
    [button(`${chat.lang === 'ar' ? emoji('check') : ''} العربية`, `${prefix}:lang:ar`), button(`${chat.lang === 'en' ? emoji('check') : ''} English`, `${prefix}:lang:en`)],
    [button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`)],
  ];
}

export function muteKeyboard(chat, prefix = 's') {
  return [
    [button(`${emoji('mute')} 30m`, `${prefix}:mute:30`), button(`${emoji('mute')} 1h`, `${prefix}:mute:60`), button(`${emoji('mute')} 4h`, `${prefix}:mute:240`)],
    [button(`${emoji('bell')} ${t(chat).unmuteButton}`, `${prefix}:mute:off`), button(`${emoji('back')} ${t(chat).buttonBack}`, `${prefix}:settings`)],
  ];
}

export function aboutText(chat) {
  const s = t(chat);
  return [
    `${emoji('info')} <b>${escapeHtml(s.aboutTitle)}</b>`,
    `<blockquote>${escapeHtml(s.aboutBody)}</blockquote>`,
    DIVIDER,
    `${emoji('chart')} ${escapeHtml(s.aboutData)}`,
    `${emoji('shield')} ${escapeHtml(s.aboutPrivacy)}`,
    `${emoji('star')} ${escapeHtml(s.aboutOpenSource)}`,
    DIVIDER,
    `<i>${escapeHtml(s.aboutVersion)}</i>`,
  ].join('\n');
}

export function aboutKeyboard(chat) {
  return [[button(`${emoji('back')} ${t(chat).buttonMenu}`, 'm:menu')]];
}

// ---- Reminders --------------------------------------------------------------

export function currencyName(currency, lang = 'ar') {
  if (lang === 'en') return currency;
  return CURRENCY_NAMES_AR[currency] ?? currency;
}

export function currencyFlag(currency) {
  return FLAGS[currency] ?? '🏳️';
}

/** Group due reminders so one currency gets one message, not one per event. */
export function groupDue(due) {
  const groups = new Map();
  for (const item of due) {
    const key = `${item.event.currency}:${item.lead}`;
    const group = groups.get(key) ?? { currency: item.event.currency, lead: item.lead, events: [] };
    if (!group.events.some((event) => event.id === item.event.id)) group.events.push(item.event);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.events[0].date.localeCompare(b.events[0].date));
}

/**
 * One reminder message per currency, e.g.
 * 🚨 #تنبيه :
 * 💵 أخبار الدولار الأمريكي المهمة بعد 5 دقائق .. 🇺🇸
 */
export function formatAlertGroup(group, chat) {
  const { currency, lead, events } = group;
  const name = currencyName(currency, chat.lang);
  const flag = currencyFlag(currency);
  const lines = [];
  if (chat.lang === 'ar') {
    const impact = events.some((event) => event.impact === 'high') ? 'المهمة' : 'الاقتصادية';
    lines.push('🚨 <b>#تنبيه</b> :', '', `💵 <b>أخبار ${name} ${impact} بعد ${lead} دقائق</b> .. ${flag}`, '');
    for (const event of events) lines.push(`${IMPACT_BADGE[event.impact] ?? '⬜️'} ${escapeHtml(event.title)}`);
    const first = events[0];
    lines.push('', `⬅️ بعد <b>${lead}</b> دقائق .. 🔥`);
    lines.push(`🕒 التوقيت: <code>${formatTime(first.date, chat.timezone)}</code> · ${escapeHtml(chat.timezone)}`);
    if (first.forecast || first.previous) {
      const values = [first.forecast ? `التوقع: ${escapeHtml(first.forecast)}` : '', first.previous ? `السابق: ${escapeHtml(first.previous)}` : ''].filter(Boolean).join(' · ');
      lines.push(`📊 ${values}`);
    }
  } else {
    lines.push('🚨 <b>#ALERT</b>', '', `${flag} <b>${currency} high-impact news in ${lead} minutes</b>`, '');
    for (const event of events) lines.push(`${IMPACT_BADGE[event.impact] ?? '⬜️'} ${escapeHtml(event.title)}`);
    const first = events[0];
    lines.push('', `🕒 <code>${formatTime(first.date, chat.timezone)}</code> · ${escapeHtml(chat.timezone)}`);
    if (first.forecast || first.previous) {
      const values = [first.forecast ? `Forecast: ${escapeHtml(first.forecast)}` : '', first.previous ? `Previous: ${escapeHtml(first.previous)}` : ''].filter(Boolean).join(' · ');
      lines.push(`📊 ${values}`);
    }
  }
  return lines.join('\n');
}

/** Welcome message posted when the bot is added to a channel or group. */
export function channelWelcome(title, lang) {
  return t(lang).channelWelcome(escapeHtml(title));
}

export const PAGE_SIZE = 10;
