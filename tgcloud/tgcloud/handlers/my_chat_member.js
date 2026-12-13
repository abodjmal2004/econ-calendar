// handlers/my_chat_member.js — registers a group/channel when the bot is added
// (or promoted), sends the welcome message and DMs the owner a settings button;
// marks the chat inactive when the bot is removed. Payload = ChatMemberUpdated.

import { api } from 'sdk';
import * as store from '../lib/store.js';
import * as fmt from '../lib/format.js';
import { t } from '../lib/i18n.js';

const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

export default async function (input) {
  const update = input;
  if (!update || !update.chat) return;
  const chat = update.chat;
  if (!['channel', 'group', 'supergroup'].includes(chat.type)) return;
  const from = update.from;
  const status = update.new_chat_member?.status;
  const previous = update.old_chat_member?.status;
  const type = chat.type === 'channel' ? 'channel' : 'group';
  const title = chat.title ?? (type === 'channel' ? 'قناة' : 'جروب');
  const lang = 'ar';

  const added = status === 'administrator' || (status === 'member' && type === 'group');
  const removed = status === 'left' || status === 'kicked';
  const wasOut = previous === 'left' || previous === 'kicked';

  if (added) {
    const existing = await store.getChat(chat.id);
    if (existing && existing.active && existing.ownerId === from.id && !wasOut) return;
    const row = await store.ensureChat(chat.id, { type, title, ownerId: from.id });
    await store.updateChat(chat.id, {
      type,
      title,
      ownerId: from.id,
      active: true,
      ...(existing ? {} : { lang, timezone: store.DEFAULTS.timezone, leadMinutes: store.DEFAULTS.leadMinutes }),
    });
    await api.sendMessage({ chat_id: chat.id, text: fmt.channelWelcome(title, row.lang ?? lang), ...HTML }).catch(() => undefined);
    await api.sendMessage({
      chat_id: from.id,
      text: `✅ ${fmt.escapeHtml(t(lang).channelLinked(title))}`,
      ...HTML,
      reply_markup: { inline_keyboard: [[{ text: `⚙️ ${t(lang).channelSettingsButton}`, callback_data: `cs:${chat.id}:settings` }]] },
    }).catch(() => undefined);
    return;
  }

  if (removed) {
    const existing = await store.getChat(chat.id);
    if (!existing) return;
    if (existing.ownerId && existing.ownerId !== from.id) return;
    await store.setChatActive(chat.id, false);
    await api.sendMessage({
      chat_id: from.id,
      text: `🗑️ ${fmt.escapeHtml(t(lang).channelUnlinked(title))}`,
      ...HTML,
    }).catch(() => undefined);
  }
}
