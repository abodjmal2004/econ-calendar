import { InlineKeyboard } from 'grammy'
import { emoji, type CustomEmojiMap } from './emoji.js'
import type { ChannelSettings, UserSettings } from './store.js'
import { UserStore } from './store.js'

export const USERS_PER_PAGE = 8

const E = (key: Parameters<typeof emoji>[0], custom?: CustomEmojiMap) => emoji(key, { custom, html: true })
/** Buttons never render HTML, so they always use the plain glyph. */
const B = (key: Parameters<typeof emoji>[0], custom?: CustomEmojiMap) => emoji(key, { custom, html: false })

function line(label: string, value: string | number): string {
  return `${label} <b>${value}</b>`
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** ISO timestamp as "YYYY-MM-DD HH:MM" (UTC), or an em dash when never delivered. */
function formatWhen(iso: string | null): string {
  return iso ? iso.slice(0, 16).replace('T', ' ') : '—'
}

function sortedChannels(store: UserStore): ChannelSettings[] {
  return [...store.channels()].sort((a, b) => b.addedAt.localeCompare(a.addedAt) || b.chatId - a.chatId)
}

/** Full admin dashboard text. */
export function adminText(store: UserStore, custom?: CustomEmojiMap, uptimeSeconds = 0): string {
  const stats = store.summary()
  const global = store.global()
  const hours = Math.floor(uptimeSeconds / 3600)
  const minutes = Math.floor((uptimeSeconds % 3600) / 60)
  return [
    `${E('shield', custom)} <b>لوحة الإدارة</b>`,
    `<blockquote>تحكم كامل بالبوت: المستخدمين، البث، الميزات العامة والصيانة.</blockquote>`,
    '━━━━━━━━━━━━━━━━━━',
    `${E('chart', custom)} <b>المستخدمون</b>`,
    line('إجمالي:', stats.users),
    line('جدد (كل الوقت):', stats.started),
    line('التنبيهات مفعّلة:', stats.alertsOn),
    line('الملخص اليومي:', stats.digestsOn),
    line('صامتون:', stats.muted),
    line('العربية:', stats.arabic),
    line('محظورون:', stats.banned),
    '━━━━━━━━━━━━━━━━━━',
    `${E('globe', custom)} <b>القنوات والجروبات</b>`,
    line('مربوطة:', stats.channels),
    line('التنبيهات مفعّلة:', stats.channelAlertsOn),
    line('موقوفة مؤقتًا:', stats.channelsPaused),
    line('آخر تنبيه:', formatWhen(stats.lastChannelAlertAt)),
    '━━━━━━━━━━━━━━━━━━',
    `${E('settings', custom)} <b>الحالة العامة</b>`,
    `التنبيهات: ${global.alertsEnabled ? '✅ عاملة' : '⛔️ متوقفة'} · الملخص: ${global.digestEnabled ? '✅ عامل' : '⛔️ متوقف'}`,
    `الصيانة: ${global.maintenance ? '🛠 مفعّلة' : '✅ متوقفة'}`,
    `المشرفون: <b>${stats.admins}</b>`,
    `مدة التشغيل: <b>${hours}h ${minutes}m</b>`,
    '━━━━━━━━━━━━━━━━━━',
    `<i>كل الأزرار تحت سيطرة الميزة: تقدر توقف أي شي بزر واحد.</i>`
  ].join('\n')
}

export function adminKeyboard(custom?: CustomEmojiMap): InlineKeyboard {
  return new InlineKeyboard()
    .text(`${B('chart', custom)} الإحصائيات`, 'a:stats')
    .text(`${B('filter', custom)} المستخدمون`, 'a:users:0')
    .row()
    .text(`${B('bell', custom)} بث رسالة`, 'a:broadcast')
    .text(`${B('settings', custom)} الميزات العامة`, 'a:features')
    .row()
    .text(`${B('globe', custom)} القنوات`, 'a:channels')
    .text(`${B('cross', custom)} المحظورون`, 'a:banned')
    .row()
    .text(`${B('shield', custom)} صحة النظام`, 'a:health')
    .row()
    .text(`${B('back', custom)} إغلاق`, 'a:close')
}

export function featuresText(store: UserStore, custom?: CustomEmojiMap): string {
  const global = store.global()
  return [
    `${E('settings', custom)} <b>الميزات العامة</b>`,
    `<blockquote>هاي المفاتيح بتأثر على كل المستخدمين. كل ميزة بتنفع تتوقف وترجع بأي وقت.</blockquote>`,
    '',
    `${global.alertsEnabled ? '✅' : '⛔️'} <b>التنبيهات</b> — ${global.alertsEnabled ? 'كل المستخدمين بيوصلهم تنبيه قبل الأخبار' : 'متوقفة للجميع'}`
  ]
    .concat([
      `${global.digestEnabled ? '✅' : '⛔️'} <b>الملخص اليومي</b> — ${global.digestEnabled ? 'بيوصل حسب إعداد كل مستخدم' : 'متوقف للجميع'}`,
      `${global.maintenance ? '🛠' : '✅'} <b>وضع الصيانة</b> — ${global.maintenance ? 'البوت مقفول لغير المشرفين' : 'البوت متاح للجميع'}`,
      '',
      `<i>${global.maintenanceText ? `رسالة الصيانة: ${global.maintenanceText}` : 'رسالة الصيانة الافتراضية مستخدمة.'}</i>`
    ])
    .join('\n')
}

export function featuresKeyboard(store: UserStore, custom?: CustomEmojiMap): InlineKeyboard {
  const global = store.global()
  return new InlineKeyboard()
    .text(`${global.alertsEnabled ? '⛔️ إيقاف' : '✅ تشغيل'} التنبيهات`, 'a:feat:alerts')
    .text(`${global.digestEnabled ? '⛔️ إيقاف' : '✅ تشغيل'} الملخص`, 'a:feat:digest')
    .row()
    .text(`${global.maintenance ? '✅ إيقاف' : '🛠 تشغيل'} الصيانة`, 'a:feat:maintenance')
    .row()
    .text(`${B('back', custom)} رجوع`, 'a:panel')
}

export interface UsersPage {
  text: string
  keyboard: InlineKeyboard
  page: number
  pages: number
}

export function usersPage(store: UserStore, page = 0, custom?: CustomEmojiMap): UsersPage {
  const users = store.all().sort((a, b) => b.chatId - a.chatId)
  const pages = Math.max(1, Math.ceil(users.length / USERS_PER_PAGE))
  const current = Math.min(Math.max(0, page), pages - 1)
  const slice = users.slice(current * USERS_PER_PAGE, current * USERS_PER_PAGE + USERS_PER_PAGE)

  const keyboard = new InlineKeyboard()
  for (const user of slice) {
    const banned = store.isBanned(user.chatId)
    const flags = [user.language === 'ar' ? 'AR' : 'EN', user.alertsEnabled ? '🔔' : '🔕', user.digestEnabled ? '📬' : ''].filter(Boolean).join(' ')
    keyboard.text(`${banned ? '⛔️' : '👤'} ${user.chatId} · ${flags}`, `a:user:${user.chatId}`).row()
  }
  keyboard.text('◀️', `a:users:${Math.max(0, current - 1)}`).text(`${current + 1}/${pages}`, 'a:noop').text('▶️', `a:users:${Math.min(pages - 1, current + 1)}`).row()
  keyboard.text(`${B('back', custom)} رجوع`, 'a:panel')

  const text = [
    `${E('filter', custom)} <b>المستخدمون</b> (${users.length})`,
    `<blockquote>اضغط على مستخدم لإدارة إعداداته أو حظره.</blockquote>`,
    '',
    ...slice.map(user => {
      const muted = user.mutedUntil && user.mutedUntil > Date.now() ? ' · صامت' : ''
      return `• <code>${user.chatId}</code> · ${user.language.toUpperCase()} · ${user.timeZone}${muted}${store.isBanned(user.chatId) ? ' · ⛔️ محظور' : ''}`
    }),
    slice.length === 0 ? '<i>لا يوجد مستخدمون بعد.</i>' : ''
  ].join('\n')
  return { text, keyboard, page: current, pages }
}

export function userDetailText(store: UserStore, chatId: number, custom?: CustomEmojiMap): string | null {
  const user = store.get(chatId)
  if (!user) return null
  return [
    `👤 <b>المستخدم</b> <code>${user.chatId}</code>`,
    `<blockquote>${store.isBanned(chatId) ? 'محظور من استخدام البوت' : 'نشط'}</blockquote>`,
    `اللغة: <b>${user.language}</b> · المنطقة: <code>${user.timeZone}</code>`,
    `التنبيهات: <b>${user.alertsEnabled ? 'مفعّلة' : 'متوقفة'}</b> · قبل الخبر: <b>${user.alertLeadMinutes.join(', ')}m</b>`,
    `الملخص: <b>${user.digestEnabled ? `${user.digestHour}:00` : 'متوقف'}</b>`,
    `التأثير: <b>${user.impacts.join(', ') || '—'}</b>`,
    `العملات: <b>${user.currencies.length > 0 ? user.currencies.join(', ') : 'الكل'}</b>`,
    `منذ: <i>${user.createdAt.slice(0, 10)}</i>`
  ].join('\n')
}

export function userDetailKeyboard(store: UserStore, chatId: number): InlineKeyboard {
  const banned = store.isBanned(chatId)
  return new InlineKeyboard()
    .text(banned ? '✅ فك الحظر' : '⛔️ حظر المستخدم', `${banned ? 'a:unban' : 'a:ban'}:${chatId}`)
    .row()
    .text('🔔 إشعار للمستخدم', `a:notify:${chatId}`)
    .row()
    .text('◀️ رجوع', 'a:users:0')
}

export function broadcastPreview(text: string): string {
  return [
    '📢 <b>معاينة البث</b>',
    '<blockquote>هذا النص رح يوصل لكل المستخدمين غير المحظورين.</blockquote>',
    '━━━━━━━━━━━━━━━━━━',
    text,
    '━━━━━━━━━━━━━━━━━━',
    '<i>أرسل؟</i>'
  ].join('\n')
}

export function broadcastKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text('✅ إرسال', 'a:bcast:send').text('❌ إلغاء', 'a:bcast:cancel')
}

/** Users that should receive a broadcast: everyone, minus banned accounts. */
export function broadcastTargets(store: UserStore): UserSettings[] {
  return store.all().filter(user => !store.isBanned(user.chatId))
}

export interface BroadcastResult {
  sent: number
  failed: number
  total: number
}

/**
 * Send a message to every target with a small delay to stay inside Telegram's
 * rate limits. `onProgress` receives the running counters.
 */
export async function broadcast(
  store: UserStore,
  text: string,
  send: (chatId: number, text: string) => Promise<unknown>,
  options: { delayMs?: number; onProgress?: (result: BroadcastResult) => Promise<void> | void } = {}
): Promise<BroadcastResult> {
  const targets = broadcastTargets(store)
  const result: BroadcastResult = { sent: 0, failed: 0, total: targets.length }
  const delay = options.delayMs ?? 40
  for (const target of targets) {
    try {
      await send(target.chatId, text)
      result.sent += 1
    } catch {
      result.failed += 1
    }
    if (options.onProgress && (result.sent + result.failed) % 25 === 0) await options.onProgress(result)
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
  }
  return result
}

export function bannedText(store: UserStore): string {
  const banned = store.banned()
  return [`⛔️ <b>المحظورون</b> (${banned.length})`, '', ...banned.map(id => `• <code>${id}</code>`)].join('\n')
}

export function channelsText(store: UserStore, custom?: CustomEmojiMap): string {
  const stats = store.channelStats()
  const channels = sortedChannels(store)
  return [
    `${E('globe', custom)} <b>القنوات والجروبات</b> (${stats.total})`,
    `<blockquote>إيقاف القناة مؤقتًا من المشرف يوقف التنبيهات فيها بدون حذفها أو تغيير إعدادات مالكها.</blockquote>`,
    '',
    line('التنبيهات مفعّلة:', stats.alertsOn),
    line('موقوفة مؤقتًا:', stats.paused),
    line('آخر تنبيه:', formatWhen(stats.lastAlertAt)),
    '',
    ...channels.map(channel => {
      const icon = channel.type === 'channel' ? '📣' : '👥'
      const bell = channel.alertsEnabled && !channel.paused ? '🔔' : '🔕'
      const paused = channel.paused ? ' · ⏸️ موقوفة مؤقتًا' : ''
      return `• ${icon} <b>${escapeHtml(channel.title)}</b> · ${bell}${paused} · آخر تنبيه: ${formatWhen(channel.lastAlertAt)} · <code>${channel.chatId}</code>`
    }),
    channels.length === 0 ? '<i>لا توجد قنوات مربوطة بعد.</i>' : ''
  ].join('\n')
}

/** One pause/resume switch per linked channel; toggling keeps the channel linked. */
export function channelsKeyboard(store: UserStore, custom?: CustomEmojiMap): InlineKeyboard {
  const keyboard = new InlineKeyboard()
  for (const channel of sortedChannels(store)) {
    const action = channel.paused ? '▶️ استئناف' : '⏸️ إيقاف مؤقت'
    keyboard.text(`${action} · ${channel.title}`.slice(0, 60), `a:chanpause:${channel.chatId}`).row()
  }
  keyboard.text(`${B('back', custom)} رجوع`, 'a:panel')
  return keyboard
}
