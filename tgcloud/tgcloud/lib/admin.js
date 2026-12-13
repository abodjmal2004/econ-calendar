// lib/admin.js — admin check and admin panel screens (port of src/admin.ts).
// Copy is Arabic like the original. Every feature has a bot-wide switch that
// lives in the `flags` settings row (see lib/store.js).

import { escapeHtml } from './format.js';
import * as store from './store.js';

export const USERS_PER_PAGE = 8;

export const isAdmin = store.isAdmin;

const FEATURE_LABELS = {
  alerts: 'التنبيهات',
  digest: 'الملخص اليومي',
  grouped: 'تجميع التنبيهات',
  search: 'البحث',
  broadcast: 'البث',
  admin: 'لوحة الإدارة',
  maintenance: 'الصيانة',
};

const FEATURE_HINTS = {
  alerts: 'تنبيهات قبل الأخبار لكل المستخدمين',
  digest: 'ملخص يومي حسب إعداد كل مستخدم',
  grouped: 'رسالة وحدة لكل عملة بدل رسالة لكل خبر',
  search: 'البحث النصي في الأخبار',
  broadcast: 'بث رسائل للمستخدمين',
  admin: 'لوحة الإدارة وكل أوامرها',
  maintenance: 'إغلاق البوت لغير المشرفين',
};

function line(label, value) {
  return `${label} <b>${value}</b>`;
}

export function adminText(stats, flags) {
  return [
    '🛡️ <b>لوحة الإدارة</b>',
    '<blockquote>تحكم كامل بالبوت: المستخدمين، البث، الميزات العامة والصيانة.</blockquote>',
    '━━━━━━━━━━━━━━━━━━',
    '📈 <b>المستخدمون</b>',
    line('إجمالي المحادثات:', stats.total),
    line('النشطة:', stats.active),
    line('القنوات والجروبات:', stats.channels),
    line('المحظورون:', stats.banned),
    '━━━━━━━━━━━━━━━━━━',
    '⚙️ <b>الحالة العامة</b>',
    `التنبيهات: ${flags.alerts ? '✅ عاملة' : '⛔️ متوقفة'} · الملخص: ${flags.digest ? '✅ عامل' : '⛔️ متوقف'}`,
    `التجميع: ${flags.grouped ? '✅' : '⛔️'} · البحث: ${flags.search ? '✅' : '⛔️'} · البث: ${flags.broadcast ? '✅' : '⛔️'}`,
    `الصيانة: ${flags.maintenance ? '🛠 مفعّلة' : '✅ متوقفة'}`,
    `المشرفون: <b>${stats.admins}</b>`,
    '━━━━━━━━━━━━━━━━━━',
    '<i>كل الأزرار تحت سيطرة الميزة: تقدر توقف أي شي بزر واحد.</i>',
  ].join('\n');
}

export function adminKeyboard() {
  return [
    [{ text: '📈 الإحصائيات', callback_data: 'a:stats' }, { text: '🎯 المستخدمون', callback_data: 'a:users:0' }],
    [{ text: '🔔 بث رسالة', callback_data: 'a:broadcast' }, { text: '⚙️ الميزات العامة', callback_data: 'a:features' }],
    [{ text: '✖️ المحظورون', callback_data: 'a:banned' }, { text: '🛡️ صحة النظام', callback_data: 'a:health' }],
    [{ text: '◀️ إغلاق', callback_data: 'a:close' }],
  ];
}

export function featuresText(flags, maintenanceText) {
  const lines = [
    '⚙️ <b>الميزات العامة</b>',
    '<blockquote>هاي المفاتيح بتأثر على كل المستخدمين. كل ميزة بتنفع تتوقف وترجع بأي وقت.</blockquote>',
    '',
  ];
  for (const name of store.FEATURES) {
    const on = Boolean(flags[name]);
    lines.push(`${on ? '✅' : '⛔️'} <b>${FEATURE_LABELS[name]}</b> — ${on ? FEATURE_HINTS[name] : 'متوقفة للجميع'}`);
  }
  lines.push(
    `${flags.maintenance ? '🛠' : '✅'} <b>الصيانة</b> — ${flags.maintenance ? 'البوت مقفول لغير المشرفين' : 'البوت متاح للجميع'}`,
    '',
    `<i>${maintenanceText ? `رسالة الصيانة: ${escapeHtml(maintenanceText)}` : 'رسالة الصيانة الافتراضية مستخدمة.'}</i>`,
  );
  return lines.join('\n');
}

export function featuresKeyboard(flags) {
  const rows = [];
  const toggle = (name) => ({
    text: `${flags[name] ? '⛔️ إيقاف' : '✅ تشغيل'} ${FEATURE_LABELS[name]}`,
    callback_data: `a:feat:${name}`,
  });
  rows.push([toggle('alerts'), toggle('digest')]);
  rows.push([toggle('grouped'), toggle('search')]);
  rows.push([toggle('broadcast'), toggle('admin')]);
  rows.push([{ text: `${flags.maintenance ? '✅ إيقاف' : '🛠 تشغيل'} الصيانة`, callback_data: 'a:feat:maintenance' }]);
  rows.push([{ text: '◀️ رجوع', callback_data: 'a:panel' }]);
  return rows;
}

/** One page of the users list (rows come from store.allChats). */
export async function usersPage(page = 0) {
  const total = await store.countChats();
  const pages = Math.max(1, Math.ceil(total / USERS_PER_PAGE));
  const current = Math.min(Math.max(0, page), pages - 1);
  const rows = await store.allChats({ limit: USERS_PER_PAGE, offset: current * USERS_PER_PAGE });
  const bannedIds = new Set((await store.listBanned()).map((row) => row.chatId));
  const keyboard = rows.map((chat) => {
    const flags = [chat.lang.toUpperCase(), chat.alertsEnabled ? '🔔' : '🔕', chat.digestEnabled ? '📬' : ''].filter(Boolean).join(' ');
    return [{ text: `${bannedIds.has(chat.chatId) ? '⛔️' : '👤'} ${chat.chatId} · ${flags}`, callback_data: `a:user:${chat.chatId}` }];
  });
  keyboard.push([
    { text: '◀️', callback_data: `a:users:${Math.max(0, current - 1)}` },
    { text: `${current + 1}/${pages}`, callback_data: 'a:noop' },
    { text: '▶️', callback_data: `a:users:${Math.min(pages - 1, current + 1)}` },
  ]);
  keyboard.push([{ text: '◀️ رجوع', callback_data: 'a:panel' }]);
  const text = [
    `🎯 <b>المستخدمون</b> (${total})`,
    '<blockquote>اضغط على مستخدم لإدارة إعداداته أو حظره.</blockquote>',
    '',
    ...rows.map((chat) => {
      const muted = chat.mutedUntil && chat.mutedUntil * 1000 > Date.now() ? ' · صامت' : '';
      return `• <code>${chat.chatId}</code> · ${chat.lang.toUpperCase()} · ${chat.timezone}${muted}${bannedIds.has(chat.chatId) ? ' · ⛔️ محظور' : ''}`;
    }),
    rows.length === 0 ? '<i>لا يوجد مستخدمون بعد.</i>' : '',
  ].join('\n');
  return { text, keyboard, page: current, pages };
}

export function userDetailText(chat, bannedFlag) {
  if (!chat) return null;
  return [
    `👤 <b>المستخدم</b> <code>${chat.chatId}</code>`,
    `<blockquote>${bannedFlag ? 'محظور من استخدام البوت' : chat.active ? 'نشط' : 'غير نشط'}</blockquote>`,
    `النوع: <b>${chat.type}</b>${chat.title ? ` · ${escapeHtml(chat.title)}` : ''}`,
    `اللغة: <b>${chat.lang}</b> · المنطقة: <code>${chat.timezone}</code>`,
    `التنبيهات: <b>${chat.alertsEnabled ? 'مفعّلة' : 'متوقفة'}</b> · قبل الخبر: <b>${(chat.leadMinutes || []).join(', ')}m</b>`,
    `الملخص: <b>${chat.digestEnabled ? `${chat.digestHour}:00` : 'متوقف'}</b>`,
    `التأثير: <b>${(chat.impacts || []).join(', ') || '—'}</b>`,
    `العملات: <b>${(chat.currencies || []).length > 0 ? chat.currencies.join(', ') : 'الكل'}</b>`,
    `منذ: <i>${chat.createdAt ? new Date(chat.createdAt).toISOString().slice(0, 10) : '—'}</i>`,
  ].join('\n');
}

export function userDetailKeyboard(chatId, bannedFlag) {
  return [
    [{ text: bannedFlag ? '✅ فك الحظر' : '⛔️ حظر المستخدم', callback_data: `${bannedFlag ? 'a:unban' : 'a:ban'}:${chatId}` }],
    [{ text: '🔔 إشعار للمستخدم', callback_data: `a:notify:${chatId}` }],
    [{ text: '◀️ رجوع', callback_data: 'a:users:0' }],
  ];
}

export function bannedText(list) {
  return [`⛔️ <b>المحظورون</b> (${list.length})`, '', ...list.map((row) => `• <code>${row.chatId}</code>`)].join('\n');
}

export function broadcastPreview(text) {
  return [
    '📢 <b>معاينة البث</b>',
    '<blockquote>هذا النص رح يوصل لكل المحادثات النشطة.</blockquote>',
    '━━━━━━━━━━━━━━━━━━',
    text,
    '━━━━━━━━━━━━━━━━━━',
    '<i>أرسل؟</i>',
  ].join('\n');
}

export function broadcastKeyboard() {
  return [[{ text: '✅ إرسال', callback_data: 'a:bcast:send' }, { text: '❌ إلغاء', callback_data: 'a:bcast:cancel' }]];
}

export const adminPanelText = adminText;
export { FEATURE_LABELS };
