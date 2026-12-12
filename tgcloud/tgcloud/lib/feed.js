// lib/feed.js — ForexFactory weekly JSON feed (port of core/src/providers/forexfactory.ts
// + normalize.ts). Cached 10 minutes in `cache`; the HTML page is only parsed when
// the JSON request itself fails. Event ids are a small JS hash (no node:crypto).

import { fetch, cache } from 'sdk';

export const FF_WEEKLY_FEED = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
export const FF_CALENDAR_PAGE = 'https://www.forexfactory.com/calendar?day=thisweek';
const CACHE_KEY = 'ff:events';
const CACHE_TTL = 600; // 10 minutes
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 econ-calendar/0.1';

/** Stable 12-hex-char id, FNV-1a over source|currency|title|date. */
export function makeEventId(source, currency, title, isoDate) {
  const input = `${source}|${currency}|${title}|${isoDate}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0') + input.length.toString(16).padStart(4, '0');
}

export function cleanText(value) {
  if (value === null || value === undefined) return null;
  const text = String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 0 ? text : null;
}

export function currencyCode(raw) {
  const value = String(raw ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(value) ? value : 'XXX';
}

export function parseImpact(raw) {
  const value = String(raw ?? '').toLowerCase().trim();
  if (value.startsWith('high') || value === 'red') return 'high';
  if (value.startsWith('med') || value === 'orange' || value === 'ora') return 'medium';
  if (value.startsWith('low') || value === 'yellow' || value === 'yel') return 'low';
  if (value.startsWith('holiday') || value.startsWith('bank')) return 'holiday';
  return 'unknown';
}

/** Offset of `timeZone` at the given instant, in milliseconds. */
function zoneOffsetMs(instant, timeZone) {
  const parts = {};
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(parts.year ?? 1970, (parts.month ?? 1) - 1, parts.day ?? 1, (parts.hour ?? 0) % 24, parts.minute ?? 0, parts.second ?? 0);
  return asUtc - instant.getTime();
}

/** Wall-clock time in `timeZone` -> UTC Date (DST-safe, two passes). */
export function zonedTimeToUtc(year, month, day, hour, minute, second, timeZone) {
  const naive = Date.UTC(year, month - 1, day, hour, minute, second);
  let offset = zoneOffsetMs(new Date(naive), timeZone);
  let result = new Date(naive - offset);
  for (let i = 0; i < 2; i += 1) {
    const next = zoneOffsetMs(result, timeZone);
    if (next === offset) break;
    offset = next;
    result = new Date(naive - offset);
  }
  return result;
}

function weekVersion(now = new Date()) {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monday = new Date(day);
  monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return Math.floor(monday.getTime() / 1000);
}

/** Parse the weekly JSON feed into normalized events. */
export function parseFeedJson(input, source = 'forexfactory') {
  if (!Array.isArray(input)) throw new Error('ForexFactory feed did not return an array');
  const events = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const title = cleanText(typeof raw.title === 'string' ? raw.title : null);
    const currency = currencyCode(raw.country);
    if (!title || currency === 'XXX') continue;
    const parsed = new Date(String(raw.date));
    if (Number.isNaN(parsed.getTime())) continue;
    const date = parsed.toISOString();
    events.push({
      id: makeEventId(source, currency, title, date),
      title,
      currency,
      country: '',
      date,
      impact: parseImpact(raw.impact),
      forecast: cleanText(typeof raw.forecast === 'string' ? raw.forecast : null),
      previous: cleanText(typeof raw.previous === 'string' ? raw.previous : null),
      actual: cleanText(typeof raw.actual === 'string' ? raw.actual : null),
      url: typeof raw.url === 'string' ? raw.url : null,
    });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

const IMPACT_CLASSES = {
  'ff-impact-red': 'high',
  'ff-impact-ora': 'medium',
  'ff-impact-yel': 'low',
  'ff-impact-gry': 'low',
  'ff-impact-blu': 'holiday',
};

function htmlCell(row, name) {
  const match = new RegExp(`<td[^>]*calendar__${name}[^>]*>([\\s\\S]*?)</td>`, 'i').exec(row);
  return match ? cleanText(match[1] ?? '') : null;
}

/** Fallback: parse the classic calendar__row table (times are New York wall clock). */
export function parseFeedHtml(html, timeZone = 'America/New_York') {
  const events = [];
  const rows = html.matchAll(/<tr\b[^>]*class="[^"]*calendar__row[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi);
  for (const match of rows) {
    const row = match[0];
    const currency = currencyCode(htmlCell(row, 'currency'));
    const title = cleanText(/calendar__event-title[^>]*>([\s\S]*?)<\/(?:span|a|td)>/i.exec(row)?.[1] ?? htmlCell(row, 'event'));
    if (!title || currency === 'XXX') continue;
    const stamp = /data-event-datetime="([^"]+)"/i.exec(row)?.[1]?.trim() ?? '';
    const parts = /^(\d{4})\/(\d{2})\/(\d{2})\s+(\d{2}):(\d{2}):(\d{2})$/.exec(stamp);
    if (!parts) continue;
    const date = zonedTimeToUtc(+parts[1], +parts[2], +parts[3], +parts[4], +parts[5], +parts[6], timeZone).toISOString();
    const impactClass = Object.keys(IMPACT_CLASSES).find((name) => row.includes(`icon--${name}`));
    events.push({
      id: makeEventId('forexfactory-html', currency, title, date),
      title,
      currency,
      country: '',
      date,
      impact: impactClass ? IMPACT_CLASSES[impactClass] : 'unknown',
      forecast: htmlCell(row, 'forecast'),
      previous: htmlCell(row, 'previous'),
      actual: htmlCell(row, 'actual'),
      url: null,
    });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

async function getText(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'user-agent': UA, accept: 'application/json,text/html;q=0.9,*/*;q=0.8', 'accept-language': 'en-US,en;q=0.9' },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return text;
}

async function fetchJson() {
  const url = `${FF_WEEKLY_FEED}?version=${weekVersion()}`;
  return parseFeedJson(JSON.parse(await getText(url)));
}

/**
 * All events of the current week. Cached in `cache` for 10 minutes; `force`
 * bypasses the cache (admin "refresh" action).
 */
export async function loadEvents({ force = false } = {}) {
  if (!force) {
    const hit = await cache.get(CACHE_KEY);
    if (Array.isArray(hit) && hit.length > 0) return hit;
  }
  let events;
  try {
    events = await fetchJson();
  } catch (error) {
    console.warn('feed: json failed', String(error && error.message ? error.message : error));
    try {
      events = parseFeedHtml(await getText(FF_CALENDAR_PAGE));
    } catch (fallbackError) {
      console.warn('feed: html fallback failed', String(fallbackError && fallbackError.message ? fallbackError.message : fallbackError));
      const stale = await cache.get(CACHE_KEY);
      return Array.isArray(stale) ? stale : [];
    }
  }
  if (events.length > 0) await cache.set(CACHE_KEY, events, { ttl: CACHE_TTL });
  return events;
}

/** Does an event pass the chat's impact + currency filters? */
export function matchesChat(event, chat) {
  const impacts = Array.isArray(chat.impacts) ? chat.impacts : [];
  if (!impacts.includes(event.impact)) return false;
  const currencies = Array.isArray(chat.currencies) ? chat.currencies : [];
  if (currencies.length > 0 && !currencies.includes(event.currency)) return false;
  return true;
}

/** Every currency present in the feed, sorted. */
export function currenciesOf(events) {
  return [...new Set(events.map((event) => event.currency))].sort();
}
