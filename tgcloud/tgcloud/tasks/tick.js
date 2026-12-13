// tasks/tick.js — the single recurring job (cron every 10 minutes, UTC, see
// tgcloud.jsonc). One feed fetch per run, then per chat:
//   * reminders for every lead time inside the 12-minute window (dedupe in
//     events_seen, grouped per currency unless the "grouped" flag is off),
//   * the daily digest once per local day at the chat's digest hour.
// Respects mute, per-chat switches and the bot-wide flags. No timers exist in
// the runtime: the schedule re-runs this module, it never schedules itself.

import { api } from 'sdk';
import * as store from '../lib/store.js';
import * as fmt from '../lib/format.js';
import { loadEvents, matchesChat } from '../lib/feed.js';
import { t } from '../lib/i18n.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
/** Seconds after the target time in which a reminder still counts as due. */
const TICK_WINDOW = 12 * 60;

async function deliver(chat, text) {
  try {
    await api.sendMessage({ chat_id: chat.chatId, text, ...HTML });
    return true;
  } catch (error) {
    const code = error?.code;
    // 403 = blocked / kicked, 400 = chat not found: stop wasting calls on it.
    if ((code === 403 || code === 400) && chat.type === 'private') await store.setChatActive(chat.chatId, false);
    console.warn('tick: send failed', chat.chatId, code ?? error?.message ?? 'error');
    return false;
  }
}

/** Due reminders for one chat, already filtered by mute/switch/filters. */
function dueFor(chat, events, nowSec) {
  if (!chat.alertsEnabled) return [];
  if (typeof chat.mutedUntil === 'number' && chat.mutedUntil > nowSec) return [];
  const leads = Array.isArray(chat.leadMinutes) ? chat.leadMinutes : [];
  const due = [];
  for (const event of events) {
    if (!matchesChat(event, chat)) continue;
    const eventSec = Date.parse(event.date) / 1000;
    if (Number.isNaN(eventSec) || eventSec <= nowSec) continue;
    for (const lead of leads) {
      const target = eventSec - lead * 60;
      if (nowSec < target || nowSec >= target + TICK_WINDOW) continue;
      due.push({ event, lead, key: `${event.id}:${lead}` });
    }
  }
  return due.sort((a, b) => a.event.date.localeCompare(b.event.date));
}

async function sendReminders(chat, events, nowSec, grouped) {
  const due = dueFor(chat, events, nowSec);
  if (due.length === 0) return 0;
  const groups = grouped
    ? fmt.groupDue(due)
    : due.map((item) => ({ currency: item.event.currency, lead: item.lead, events: [item.event] }));
  let sent = 0;
  for (const group of groups) {
    const keys = group.events.map((event) => `${event.id}:${group.lead}`);
    const fresh = await store.claimKeys(chat.chatId, keys);
    if (!fresh) continue;
    if (await deliver(chat, fmt.formatAlertGroup(group, chat))) sent += 1;
  }
  return sent;
}

async function sendDigest(chat, events, now) {
  if (!chat.digestEnabled) return false;
  const nowSec = Math.floor(now.getTime() / 1000);
  if (typeof chat.mutedUntil === 'number' && chat.mutedUntil > nowSec) return false;
  const day = fmt.localDay(now, chat.timezone);
  if (chat.digestDay === day) return false;
  const { hour } = fmt.localHourMinute(now, chat.timezone);
  if (hour !== chat.digestHour) return false;
  const today = events
    .filter((event) => matchesChat(event, chat) && fmt.localDay(event.date, chat.timezone) === day)
    .sort((a, b) => a.date.localeCompare(b.date));
  const label = new Intl.DateTimeFormat('en-GB', { timeZone: chat.timezone, weekday: 'long', day: 'numeric', month: 'short' }).format(now);
  const ok = await deliver(chat, fmt.renderList(today, chat, t(chat).digestTitle(label)));
  await store.setDigestDay(chat.chatId, day);
  return ok;
}

export default async function (input, ctx) {
  const flags = await store.getFlags();
  if (!flags.alerts && !flags.digest) return;
  const events = await loadEvents();
  if (events.length === 0) {
    console.warn('tick: no events loaded, skipping');
    return;
  }
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  const chats = await store.activeChats(500);
  let reminders = 0;
  let digests = 0;
  for (const chat of chats) {
    try {
      if (flags.alerts) reminders += await sendReminders(chat, events, nowSec, flags.grouped);
      if (flags.digest && (await sendDigest(chat, events, now))) digests += 1;
    } catch (error) {
      console.error('tick: chat failed', chat.chatId, error);
    }
  }
  const pruned = await store.pruneSeen(now);
  console.info('tick done', { chats: chats.length, reminders, digests, pruned, schedule: ctx?.task?.schedule?.name ?? null });
}
