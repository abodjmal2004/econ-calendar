// lib/views.js — range lists (/today, /week, ...), pagination and search
// results, shared by handlers/message.js and handlers/callback_query.js.

import { t } from './i18n.js';
import { loadEvents, matchesChat } from './feed.js';
import {
  PAGE_SIZE, localDay, renderList, listKeyboard, header, emptyState, escapeHtml,
} from './format.js';

const DAY_MS = 86_400_000;

/** Local day string shifted by `days` (keeps the user's timezone calendar day). */
export function shiftDay(day, days) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function rangeTitle(chat, range) {
  const s = t(chat);
  if (range === 'today') return s.todayTitle;
  if (range === 'tomorrow') return s.tomorrowTitle;
  if (range === 'week') return s.weekTitle;
  return s.nextTitle;
}

/** Events for a range, filtered by the chat's impact/currency filters. */
export async function eventsForRange(chat, range, events) {
  const all = events ?? (await loadEvents());
  const now = Date.now();
  const timed = all.filter((event) => !Number.isNaN(Date.parse(event.date)) && matchesChat(event, chat));
  if (range === 'week') return timed.filter((event) => Date.parse(event.date) >= now && Date.parse(event.date) <= now + 7 * DAY_MS);
  if (range === 'next') return timed.filter((event) => Date.parse(event.date) >= now).slice(0, 5);
  const today = localDay(new Date(now), chat.timezone);
  const target = range === 'tomorrow' ? shiftDay(today, 1) : today;
  return timed.filter((event) => localDay(event.date, chat.timezone) === target);
}

/** Paginated range view: { text, keyboard, page, pages }. */
export async function rangeView(chat, range, page = 0) {
  const events = await eventsForRange(chat, range);
  const pages = Math.max(1, Math.ceil(events.length / PAGE_SIZE));
  const current = Math.min(Math.max(0, page), pages - 1);
  const slice = events.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  return {
    text: renderList(slice, chat, rangeTitle(chat, range)),
    keyboard: listKeyboard(chat, current, pages),
    page: current,
    pages,
  };
}

/** Free-text search over this week's titles. */
export async function searchView(chat, query) {
  const needle = String(query ?? '').toLowerCase().trim();
  if (!needle) return { text: `${header(t(chat).searchHint, chat.timezone)}\n\n${emptyState(chat)}`, keyboard: listKeyboard(chat) };
  const events = (await loadEvents())
    .filter((event) => matchesChat(event, chat) && event.title.toLowerCase().includes(needle))
    .slice(0, PAGE_SIZE);
  const text = events.length === 0
    ? `${header(t(chat).searchTitle(query), t(chat).searchEmpty)}\n\n${emptyState(chat)}`
    : `${renderList(events, chat, t(chat).searchTitle(query))}\n<i>${escapeHtml(query)}</i>`;
  return { text, keyboard: listKeyboard(chat) };
}
