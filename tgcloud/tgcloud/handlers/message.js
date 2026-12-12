// handlers/message.js — every text command (/start, /settings, /today, /week,
// /search, /mute, admin commands, ...) plus plain-text timezone/search input.
// Port of the command part of src/bot.ts. Update payload = the Message.

import { api, kv } from 'sdk';
import { t, isLang } from '../lib/i18n.js';
import * as store from '../lib/store.js';
import * as fmt from '../lib/format.js';
import * as admin from '../lib/admin.js';
import { rangeView, searchView } from '../lib/views.js';
import { loadEvents } from '../lib/feed.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
const pendingKey = (userId) => `bcast_pending:${userId}`;

async function send(chatId, text, keyboard) {
  return api.sendMessage({
    chat_id: chatId,
    text,
    ...HTML,
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

/** `/cmd@bot arg1 arg2` -> { name: 'cmd', args: 'arg1 arg2' } (null for plain text). */
export function parseCommand(text) {
  if (!text || !text.startsWith('/')) return null;
  const [head, ...rest] = text.trim().split(/\s+/);
  const name = head.slice(1).split('@')[0].toLowerCase();
  return name ? { name, args: rest.join(' ') } : null;
}

function chatType(chat) {
  if (chat.type === 'private') return 'private';
  if (chat.type === 'channel') return 'channel';
  return 'group';
}

async function menu(chatId, chat) {
  const events = await loadEvents();
  const next = events.filter((event) => Date.parse(event.date) >= Date.now())[0];
  await send(chatId, fmt.menuText(chat, next), fmt.menuKeyboard(chat));
}

async function settingsView(chatId, chat, prefix = 's', title = null) {
  const headerLine = title ? `📣 <b>${fmt.escapeHtml(title)}</b>\n\n` : '';
  await send(chatId, headerLine + fmt.settingsText(chat), fmt.settingsKeyboard(chat, prefix));
}

/** Chats this user can manage (owned groups/channels, admins see all). */
async function manageableChats(userId) {
  const owned = await store.chatsByOwner(userId);
  return owned.filter((chat) => chat.type !== 'private');
}

export default async function (input, ctx) {
  const message = input;
  if (!message || !message.chat) return;
  const chat = message.chat;
  const from = message.from;
  const chatId = chat.id;
  const text = (message.text ?? '').trim();
  if (!text) return;

  const command = parseCommand(text);
  const flags = await store.getFlags();
  const userIsAdmin = from ? await admin.isAdmin(from.id) : false;

  if (from && (await store.isBanned(from.id))) {
    await send(chatId, t('en').banned).catch(() => undefined);
    return;
  }
  if (flags.maintenance && !userIsAdmin) {
    const row = await store.getChat(chatId);
    const custom = await store.getMaintenanceText();
    await send(chatId, custom || t(row ?? 'ar').maintenance).catch(() => undefined);
    return;
  }

  // Groups/channels: only react to commands, never to chatter.
  if (chat.type !== 'private' && !command) return;

  const row = await store.ensureChat(chatId, { type: chatType(chat), title: chat.title ?? from?.first_name ?? null });
  if (chat.type === 'private') await store.touchChat(chatId);
  const s = t(row);

  // Plain text in private chats: pending broadcast -> timezone -> search -> menu.
  if (!command) {
    if (from) {
      const pending = await kv.get(pendingKey(from.id));
      if (pending && userIsAdmin) {
        await kv.set(pendingKey(from.id), { text });
        await send(chatId, admin.broadcastPreview(fmt.escapeHtml(text)), admin.broadcastKeyboard());
        return;
      }
    }
    if (fmt.isValidTimeZone(text)) {
      const updated = await store.updateChat(chatId, { timezone: text });
      await send(chatId, t(updated).timezoneSaved(text));
      return;
    }
    if (flags.search) {
      const view = await searchView(row, text);
      await send(chatId, view.text, view.keyboard);
      return;
    }
    await menu(chatId, row);
    return;
  }

  const reply = (body, keyboard) => send(chatId, body, keyboard);

  switch (command.name) {
    case 'start': {
      await reply(s.start(from?.first_name ?? (chat.type === 'private' ? 'trader' : chat.title ?? 'trader')));
      await menu(chatId, row);
      return;
    }
    case 'menu':
      await menu(chatId, row);
      return;
    case 'help':
      await reply(s.help);
      return;
    case 'settings':
      await settingsView(chatId, row);
      return;
    case 'about':
      await reply(fmt.aboutText(row), fmt.aboutKeyboard(row));
      return;
    case 'today':
    case 'tomorrow':
    case 'week':
    case 'next': {
      const view = await rangeView(row, command.name);
      await reply(view.text, view.keyboard);
      return;
    }
    case 'alerts_on': {
      const updated = await store.updateChat(chatId, { alertsEnabled: true });
      await reply(t(updated).alertsOn);
      return;
    }
    case 'alerts_off':
    case 'stop': {
      const updated = await store.updateChat(chatId, command.name === 'stop'
        ? { alertsEnabled: false, digestEnabled: false }
        : { alertsEnabled: false });
      await reply(t(updated).alertsOff);
      return;
    }
    case 'digest': {
      const argument = command.args.trim().toLowerCase();
      if (argument === 'off') {
        const updated = await store.updateChat(chatId, { digestEnabled: false });
        await reply(t(updated).digestOff);
        return;
      }
      const hour = Number(argument);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
        await reply(s.usageDigest);
        return;
      }
      const updated = await store.updateChat(chatId, { digestEnabled: true, digestHour: hour });
      await reply(t(updated).digestOn(hour));
      return;
    }
    case 'mute':
    case 'unmute': {
      const argument = command.name === 'unmute' ? 'off' : command.args.trim().toLowerCase();
      if (argument === 'off' || argument === '0') {
        const updated = await store.updateChat(chatId, { mutedUntil: null });
        await reply(t(updated).unmuted);
        return;
      }
      const minutes = Number(argument || 60);
      if (!Number.isInteger(minutes) || minutes <= 0 || minutes > 7 * 24 * 60) {
        await reply(s.usageMute);
        return;
      }
      const updated = await store.updateChat(chatId, { mutedUntil: Math.floor(Date.now() / 1000) + minutes * 60 });
      await reply(t(updated).muted(minutes));
      return;
    }
    case 'tz': {
      const zone = command.args.trim();
      if (!zone || !fmt.isValidTimeZone(zone)) {
        await reply(s.timezoneInvalid);
        return;
      }
      const updated = await store.updateChat(chatId, { timezone: zone });
      await reply(t(updated).timezoneSaved(zone));
      return;
    }
    case 'impact': {
      const list = command.args.split(',').map((item) => item.trim().toLowerCase()).filter((item) => fmt.IMPACT_CHOICES.includes(item));
      if (list.length === 0) {
        await reply(s.usageImpact);
        return;
      }
      const unique = [...new Set(list)];
      const updated = await store.updateChat(chatId, { impacts: unique });
      await reply(t(updated).impactsSaved(unique.join(', ')));
      return;
    }
    case 'currency': {
      const raw = command.args.trim();
      if (!raw) {
        await reply(s.usageCurrency);
        return;
      }
      const currencies = raw.toLowerCase() === 'all'
        ? []
        : raw.split(',').map((item) => item.trim().toUpperCase()).filter((item) => /^[A-Z]{3}$/.test(item));
      const updated = await store.updateChat(chatId, { currencies });
      await reply(t(updated).currenciesSaved(currencies.join(', ')));
      return;
    }
    case 'lead': {
      const list = command.args.split(',').map((item) => Number(item.trim())).filter((item) => Number.isInteger(item) && item > 0 && item <= 240);
      if (list.length === 0) {
        await reply(s.usageLead);
        return;
      }
      const unique = [...new Set(list)].sort((a, b) => a - b);
      const updated = await store.updateChat(chatId, { leadMinutes: unique });
      await reply(t(updated).leadSaved(unique.join(', ')));
      return;
    }
    case 'lang': {
      const value = command.args.trim().toLowerCase();
      if (!isLang(value)) {
        await reply(s.chooseLanguage, fmt.languageKeyboard(row));
        return;
      }
      const updated = await store.updateChat(chatId, { lang: value });
      await reply(t(updated).languageSaved);
      return;
    }
    case 'search': {
      if (!flags.search) {
        await reply(s.featureOff);
        return;
      }
      const view = await searchView(row, command.args);
      await reply(view.text, view.keyboard);
      return;
    }
    case 'channels': {
      if (!from) return;
      const mine = await manageableChats(from.id);
      const keyboard = mine.map((item) => [{
        text: `${item.type === 'channel' ? '📣' : '👥'} ${item.alertsEnabled ? '🔔' : '🔕'} ${item.title ?? item.chatId}`.slice(0, 60),
        callback_data: `cs:${item.chatId}:settings`,
      }]);
      await reply(
        mine.length === 0 ? `📣 <b>${s.channelsTitle}</b>\n\n${s.channelsEmpty}` : `📣 <b>${s.channelsTitle}</b>\n\n${s.channelsHint(mine.length)}`,
        keyboard,
      );
      return;
    }

    // ---- Admin ------------------------------------------------------------
    case 'admin':
    case 'stats': {
      if (!userIsAdmin || !flags.admin) return;
      const stats = await store.summary();
      await reply(admin.adminText(stats, flags), admin.adminKeyboard());
      return;
    }
    case 'broadcast': {
      if (!from || !userIsAdmin || !flags.broadcast) return;
      const body = command.args.trim();
      if (!body) {
        await kv.set(pendingKey(from.id), { text: '' }, { ttl: 3600 });
        await reply('📢 ابعت نص الرسالة اللي بدك تبثها، أو /cancel للإلغاء.');
        return;
      }
      await kv.set(pendingKey(from.id), { text: body }, { ttl: 3600 });
      await reply(admin.broadcastPreview(fmt.escapeHtml(body)), admin.broadcastKeyboard());
      return;
    }
    case 'cancel': {
      if (!from) return;
      await kv.delete(pendingKey(from.id));
      await reply('تم الإلغاء.');
      return;
    }
    case 'ban':
    case 'unban':
    case 'addadmin': {
      if (!from || !userIsAdmin) return;
      const id = Number(command.args.trim());
      if (!Number.isInteger(id)) {
        await reply(`الاستخدام: /${command.name} <chat_id>`);
        return;
      }
      if (command.name === 'ban') await store.ban(id);
      else if (command.name === 'unban') await store.unban(id);
      else await store.addAdmin(id);
      await store.logAdmin(from.id, command.name, String(id));
      const ok = { ban: `⛔️ تم حظر <code>${id}</code>.`, unban: `✅ تم فك الحظر عن <code>${id}</code>.`, addadmin: `✅ صار <code>${id}</code> مشرف.` }[command.name];
      await reply(ok);
      return;
    }
    case 'maintenance': {
      if (!from || !userIsAdmin) return;
      const argument = command.args.trim();
      if (argument === 'on' || argument === 'off') {
        await store.setFlags({ maintenance: argument === 'on' });
        await reply(argument === 'on' ? '🛠 وضع الصيانة مفعّل.' : '✅ وضع الصيانة متوقف.');
        return;
      }
      const body = argument.replace(/^(on|off)\s+/, '');
      if (!body) {
        await reply('الاستخدام: /maintenance on [رسالة] أو /maintenance off');
        return;
      }
      await store.setFlags({ maintenance: true });
      await store.setMaintenanceText(body);
      await reply('🛠 وضع الصيانة مفعّل مع رسالة مخصصة.');
      return;
    }
    case 'cache': {
      if (!from || !userIsAdmin) return;
      const events = await loadEvents({ force: true });
      await reply(`♻️ تم تحديث الكاش: ${events.length} حدث.`);
      return;
    }
    default:
      return;
  }
}
