// handlers/callback_query.js — every inline button: m:<menu actions>, s:/cs:
// settings toggles, pg: pagination and a: admin actions. The callback is always
// answered exactly once (Bot API requires it, otherwise the button spins).

import { api, kv, tasks } from 'sdk';
import { eq } from 'sdk/db';
import { chats } from '../schema.js';
import { t } from '../lib/i18n.js';
import * as store from '../lib/store.js';
import * as fmt from '../lib/format.js';
import * as admin from '../lib/admin.js';
import { rangeView } from '../lib/views.js';
import { loadEvents, currenciesOf } from '../lib/feed.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
const pendingKey = (userId) => `bcast_pending:${userId}`;
const SETTINGS_ACTIONS = ['alerts', 'digest', 'impact', 'lead', 'cur', 'lang', 'tz', 'mute', 'settings'];

export default async function (input) {
  const cq = input;
  if (!cq || !cq.data) return;
  const data = cq.data;
  const from = cq.from;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  let answered = false;

  const answer = async (text) => {
    if (answered) return;
    answered = true;
    const params = { callback_query_id: cq.id };
    if (text) {
      params.text = String(text).slice(0, 190);
      params.show_alert = false;
    }
    try {
      await api.answerCallbackQuery(params);
    } catch {
      // expired or already answered queries are fine
    }
  };

  const edit = async (text, keyboard) => {
    if (chatId && messageId) {
      try {
        await api.editMessageText({
          chat_id: chatId,
          message_id: messageId,
          text,
          ...HTML,
          ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
        });
        return;
      } catch {
        // message too old or identical: send a fresh one
      }
    }
    if (chatId) await api.sendMessage({ chat_id: chatId, text, ...HTML, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
  };

  try {
    // ---- Menu -------------------------------------------------------------
    if (data.startsWith('m:')) {
      const action = data.slice(2);
      if (action === 'noop') return;
      await answer();
      if (!chatId) return;
      const row = await store.ensureChat(chatId, { type: cq.message?.chat?.type === 'private' ? 'private' : 'group' });
      if (action === 'menu') {
        const events = await loadEvents();
        const next = events.filter((event) => Date.parse(event.date) >= Date.now())[0];
        return edit(fmt.menuText(row, next), fmt.menuKeyboard(row));
      }
      if (action === 'settings') return edit(fmt.settingsText(row), fmt.settingsKeyboard(row));
      if (action === 'about') return edit(fmt.aboutText(row), fmt.aboutKeyboard(row));
      if (action === 'channels') {
        if (!from) return;
        const mine = (await store.chatsByOwner(from.id)).filter((item) => item.type !== 'private');
        const keyboard = mine.map((item) => [{
          text: `${item.type === 'channel' ? '📣' : '👥'} ${item.alertsEnabled ? '🔔' : '🔕'} ${item.title ?? item.chatId}`.slice(0, 60),
          callback_data: `cs:${item.chatId}:settings`,
        }]);
        const s = t(row);
        return edit(mine.length === 0 ? `📣 <b>${s.channelsTitle}</b>\n\n${s.channelsEmpty}` : `📣 <b>${s.channelsTitle}</b>\n\n${s.channelsHint(mine.length)}`, keyboard);
      }
      const view = await rangeView(row, action);
      return edit(view.text, view.keyboard);
    }

    // ---- Week pagination --------------------------------------------------
    if (data.startsWith('pg:')) {
      await answer();
      const page = Number(data.slice(3)) || 0;
      const row = await store.getChat(chatId);
      if (!row) return;
      const view = await rangeView(row, 'week', page);
      return edit(view.text, view.keyboard);
    }

    // ---- Settings ---------------------------------------------------------
    let prefix = null;
    let settingsChatId = chatId;
    if (data.startsWith('s:')) prefix = 's';
    if (data.startsWith('cs:')) {
      const [, id, action, value] = data.split(':');
      prefix = `cs:${id}`;
      settingsChatId = Number(id);
      const channel = await store.getChat(settingsChatId);
      const allowed = channel && from && (channel.ownerId === from.id || (await admin.isAdmin(from.id)));
      if (!allowed) {
        await answer('⛔️');
        return;
      }
      await answer();
      return await handleSettings(settingsChatId, channel, prefix, action, value);
    }
    if (prefix === 's') {
      const [, action, value] = data.split(':');
      await answer();
      const row = settingsChatId ? await store.getChat(settingsChatId) : null;
      if (!row) return;
      return await handleSettings(settingsChatId, row, prefix, action, value);
    }

    // ---- Admin ------------------------------------------------------------
    if (!data.startsWith('a:')) return;
    const flags = await store.getFlags();
    if (!from || !(await admin.isAdmin(from.id)) || !flags.admin) {
      await answer('غير مصرح');
      return;
    }
    const parts = data.split(':');
    const action = parts[1];
    const arg = parts[2];

    const panel = async () => {
      const stats = await store.summary();
      return edit(admin.adminText(stats, await store.getFlags()), admin.adminKeyboard());
    };

    if (action === 'noop') return;
    if (action === 'close') {
      await answer();
      try {
        await api.deleteMessage({ chat_id: chatId, message_id: messageId });
      } catch {
        await edit('تم إغلاق اللوحة.');
      }
      return;
    }
    if (action === 'panel' || action === 'stats') {
      await answer();
      return panel();
    }
    if (action === 'users') {
      await answer();
      const page = Number(arg) || 0;
      const view = await admin.usersPage(page);
      return edit(view.text, view.keyboard);
    }
    if (action === 'user') {
      await answer();
      const id = Number(arg);
      const row = await store.getChat(id);
      const bannedFlag = await store.isBanned(id);
      return edit(admin.userDetailText(row, bannedFlag), admin.userDetailKeyboard(id, bannedFlag));
    }
    if (action === 'ban' || action === 'unban') {
      const id = Number(arg);
      if (action === 'ban') await store.ban(id);
      else await store.unban(id);
      await store.logAdmin(from.id, action, String(id));
      await answer(action === 'ban' ? 'تم الحظر' : 'تم فك الحظر');
      const row = await store.getChat(id);
      const bannedFlag = await store.isBanned(id);
      return edit(admin.userDetailText(row, bannedFlag), admin.userDetailKeyboard(id, bannedFlag));
    }
    if (action === 'banned') {
      await answer();
      return edit(admin.bannedText(await store.listBanned()), [[{ text: '◀️ رجوع', callback_data: 'a:panel' }]]);
    }
    if (action === 'broadcast') {
      await kv.set(pendingKey(from.id), { text: '' }, { ttl: 3600 });
      await answer();
      return edit('📢 ابعت نص الرسالة اللي بدك تبثها، أو /cancel للإلغاء.');
    }
    if (action === 'bcast' && arg === 'cancel') {
      await kv.delete(pendingKey(from.id));
      await answer('تم الإلغاء');
      return panel();
    }
    if (action === 'bcast' && arg === 'send') {
      if (!flags.broadcast) {
        await answer('البث متوقف من الميزات العامة');
        return;
      }
      const pending = await kv.get(pendingKey(from.id));
      const body = pending?.text;
      if (!body) {
        await answer('لا يوجد نص');
        return;
      }
      await kv.delete(pendingKey(from.id));
      const total = await store.countChats(eq(chats.active, true));
      const id = await store.createBroadcast(from.id, body, total);
      await store.logAdmin(from.id, 'broadcast', `#${id} -> ${total}`);
      try {
        await tasks.enqueue('broadcast', { id, cursor: 0 });
      } catch (error) {
        await answer('تعذّر جدولة البث');
        return edit(`⚠️ تعذّر جدولة البث: ${fmt.escapeHtml(error?.description ?? error?.message ?? 'unknown')}`);
      }
      await answer();
      return edit(`📤 جاري الإرسال لـ ${total} محادثة...`, [[{ text: '◀️ اللوحة', callback_data: 'a:panel' }]]);
    }
    if (action === 'features') {
      await answer();
      return edit(admin.featuresText(flags, await store.getMaintenanceText()), admin.featuresKeyboard(flags));
    }
    if (action === 'feat') {
      const name = arg;
      if (!store.FEATURES.includes(name) && name !== 'maintenance') {
        await answer();
        return;
      }
      const next = await store.setFlags({ [name]: !flags[name] });
      await store.logAdmin(from.id, `feature:${name}`, String(next[name]));
      await answer('تم التحديث');
      return edit(admin.featuresText(next, await store.getMaintenanceText()), admin.featuresKeyboard(next));
    }
    if (action === 'health') {
      await answer();
      const events = await loadEvents();
      const now = Date.now();
      const upcoming = events.filter((event) => Date.parse(event.date) >= now).length;
      return edit(
        [
          '🩺 <b>صحة النظام</b>',
          '',
          `الأحداث المحمّلة: <b>${events.length}</b>`,
          `القادمة: <b>${upcoming}</b>`,
          `العملات: <b>${currenciesOf(events).length}</b>`,
          `آخر حدث: <i>${fmt.escapeHtml(events[events.length - 1]?.title ?? '—')}</i>`,
          `الكاش: <b>${events.length > 0 ? 'جاهز' : 'فارغ'}</b>`,
          `الوقت (UTC): <code>${new Date(now).toISOString().slice(0, 16).replace('T', ' ')}</code>`,
        ].join('\n'),
        [[{ text: '♻️ تحديث الكاش', callback_data: 'a:cache' }], [{ text: '◀️ رجوع', callback_data: 'a:panel' }]],
      );
    }
    if (action === 'cache') {
      const events = await loadEvents({ force: true });
      await answer('تم تحديث الكاش');
      await edit(`♻️ تم تحديث الكاش: ${events.length} حدث.`, [[{ text: '◀️ رجوع', callback_data: 'a:panel' }]]);
      return;
    }
    if (action === 'notify') {
      const id = Number(arg);
      await answer();
      try {
        await api.sendMessage({
          chat_id: id,
          text: '📣 رسالة من إدارة البوت\n\nالتقويم الاقتصادي بينبّهك قبل الأخبار القوية. أي اقتراح؟ ردّ على هالرسالة.',
        });
        return edit(`✅ تم إشعار <code>${id}</code>.`, [[{ text: '◀️ رجوع', callback_data: 'a:panel' }]]);
      } catch {
        return edit(`⚠️ ما قدرنا نوصل لـ <code>${id}</code>.`, [[{ text: '◀️ رجوع', callback_data: 'a:panel' }]]);
      }
    }
    await answer();
  } catch (error) {
    console.error('callback_query failed', data, error);
    await answer('⚠️ صار خطأ، جرّب مرة ثانية');
  } finally {
    await answer();
  }

  // ---- Settings sub-screen ------------------------------------------------
  async function handleSettings(id, row, prefix, action, value) {
    if (!SETTINGS_ACTIONS.includes(action)) return;
    const s = t(row);
    const save = (patch) => store.updateChat(id, patch);
    const panel = async (next) => {
      const headerLine = row.type !== 'private' && row.title ? `📣 <b>${fmt.escapeHtml(row.title)}</b>\n\n` : '';
      return edit(headerLine + fmt.settingsText(next), fmt.settingsKeyboard(next, prefix));
    };

    if (action === 'settings') return panel(row);

    if (action === 'alerts') {
      const updated = await save({ alertsEnabled: !row.alertsEnabled });
      await answer(updated.alertsEnabled ? s.alertsOn : s.alertsOff);
      return panel(updated);
    }

    if (action === 'digest') {
      if (!value) return edit(`📬 <b>${fmt.escapeHtml(s.labelDigest)}</b>\n<blockquote>${fmt.escapeHtml(s.chooseDigestHour)}</blockquote>`, fmt.digestKeyboard(row, prefix));
      if (value === 'off') {
        const updated = await save({ digestEnabled: false });
        await answer(s.digestOff);
        return panel(updated);
      }
      const hour = Number(value);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return;
      const updated = await save({ digestEnabled: true, digestHour: hour });
      await answer(s.digestOn(hour));
      return panel(updated);
    }

    if (action === 'impact') {
      if (!value) return edit(`🎯 <b>${fmt.escapeHtml(s.labelImpact)}</b>\n<blockquote>${fmt.escapeHtml(s.chooseImpact)}</blockquote>`, fmt.impactKeyboard(row, prefix));
      if (!fmt.IMPACT_CHOICES.includes(value)) return;
      const impacts = (row.impacts || []).includes(value) ? row.impacts.filter((item) => item !== value) : [...(row.impacts || []), value];
      const updated = await save({ impacts });
      await answer(s.impactsSaved(impacts.join(', ') || '—'));
      return edit(`🎯 <b>${fmt.escapeHtml(s.labelImpact)}</b>\n<blockquote>${fmt.escapeHtml(s.chooseImpact)}</blockquote>`, fmt.impactKeyboard(updated, prefix));
    }

    if (action === 'lead') {
      if (!value) return edit(`🕒 <b>${fmt.escapeHtml(s.labelLead)}</b>\n<blockquote>${fmt.escapeHtml(s.chooseLead)}</blockquote>`, fmt.leadKeyboard(row, prefix));
      const lead = Number(value);
      if (!fmt.LEAD_CHOICES.includes(lead)) return;
      const leads = (row.leadMinutes || []).includes(lead)
        ? row.leadMinutes.filter((item) => item !== lead)
        : [...(row.leadMinutes || []), lead].sort((a, b) => a - b);
      if (leads.length === 0) {
        await answer(s.usageLead);
        return;
      }
      const updated = await save({ leadMinutes: leads });
      await answer(s.leadSaved(leads.join(', ')));
      return edit(`🕒 <b>${fmt.escapeHtml(s.labelLead)}</b>\n<blockquote>${fmt.escapeHtml(s.chooseLead)}</blockquote>`, fmt.leadKeyboard(updated, prefix));
    }

    if (action === 'cur') {
      const available = currenciesOf(await loadEvents());
      if (!value) {
        return edit(
          `🌍 <b>${fmt.escapeHtml(s.labelCurrencies)}</b>\n<blockquote>${fmt.escapeHtml(s.currenciesSaved((row.currencies || []).join(', ')))}</blockquote>`,
          fmt.currencyKeyboard(row, available, prefix),
        );
      }
      const currencies = value === 'all'
        ? []
        : (row.currencies || []).includes(value)
          ? row.currencies.filter((item) => item !== value)
          : [...(row.currencies || []), value].sort();
      const updated = await save({ currencies });
      await answer(s.currenciesSaved(currencies.join(', ')));
      return edit(
        `🌍 <b>${fmt.escapeHtml(s.labelCurrencies)}</b>\n<blockquote>${fmt.escapeHtml(s.currenciesSaved(currencies.join(', ')))}</blockquote>`,
        fmt.currencyKeyboard(updated, available, prefix),
      );
    }

    if (action === 'lang') {
      if (!value) return edit(s.chooseLanguage, fmt.languageKeyboard(row, prefix));
      const lang = value === 'ar' ? 'ar' : 'en';
      const updated = await save({ lang });
      await answer(t(lang).languageSaved);
      return panel(updated);
    }

    if (action === 'tz') {
      if (!value) return edit(`🌐 <b>${fmt.escapeHtml(s.labelTimezone)}</b>\n<blockquote>${fmt.escapeHtml(s.chooseTimezoneHint)}</blockquote>`, fmt.timezoneKeyboard(row, prefix));
      if (!fmt.isValidTimeZone(value)) {
        await answer(s.timezoneInvalid);
        return;
      }
      const updated = await save({ timezone: value });
      await answer(s.timezoneSaved(value));
      return panel(updated);
    }

    if (action === 'mute') {
      if (!value) return edit(`😴 <b>${fmt.escapeHtml(s.buttonMute)}</b>`, fmt.muteKeyboard(row, prefix));
      if (value === 'off') {
        const updated = await save({ mutedUntil: null });
        await answer(s.unmuted);
        return panel(updated);
      }
      const minutes = Number(value);
      if (!Number.isInteger(minutes) || minutes <= 0) return;
      const updated = await save({ mutedUntil: Math.floor(Date.now() / 1000) + minutes * 60 });
      await answer(s.muted(minutes));
      return panel(updated);
    }
  }
}
