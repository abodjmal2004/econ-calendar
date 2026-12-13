// schema.js — database tables for the econ-calendar bot (port of packages/bot).
// One row per chat (private user, group or channel); no foreign keys, integrity is
// kept in lib/store.js. Bot-wide feature flags live in `settings` (key/value JSON).
import { table, integer, text, boolean, json, index, uniqueIndex, sql } from 'sdk/db';

export const chats = table('chats', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull().unique(),
  type: text('type').notNull().default('private'), // private | group | channel
  title: text('title'),
  lang: text('lang').notNull().default('ar'),
  timezone: text('timezone').notNull().default('Asia/Amman'),
  impacts: json('impacts').notNull().default(['high', 'medium']),
  currencies: json('currencies').notNull().default([]), // empty = all
  alertsEnabled: boolean('alerts_enabled').notNull().default(true),
  leadMinutes: json('lead_minutes').notNull().default([15]),
  digestEnabled: boolean('digest_enabled').notNull().default(false),
  digestHour: integer('digest_hour').notNull().default(8),
  digestDay: text('digest_day'), // last local day a digest went out (YYYY-MM-DD)
  mutedUntil: integer('muted_until'), // unix seconds, null = not muted
  ownerId: integer('owner_id'), // whoever added the bot to a group/channel
  active: boolean('active').notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  lastSeen: integer('last_seen', { mode: 'timestamp' }),
}, (t) => ({
  activeIdx: index('idx_chats_active').on(t.active),
}));

// Reminder dedupe: one row per (chat, event id + lead minutes) already sent.
export const eventsSeen = table('events_seen', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull(),
  eventKey: text('event_key').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  uniq: uniqueIndex('uidx_events_seen').on(t.chatId, t.eventKey),
  createdIdx: index('idx_events_seen_created').on(t.createdAt),
}));

export const admins = table('admins', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull().unique(),
  note: text('note'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const banned = table('banned', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull().unique(),
  reason: text('reason'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

// Bot-wide settings: `flags` (feature switches JSON), `maintenance_text`, ...
export const settings = table('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});

export const adminLog = table('admin_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  adminId: integer('admin_id').notNull(),
  action: text('action').notNull(),
  detail: text('detail'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  createdIdx: index('idx_admin_log_created').on(t.createdAt),
}));

// Broadcast jobs (progress is advanced by tasks/broadcast.js in batches).
export const broadcasts = table('broadcasts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  adminId: integer('admin_id').notNull(),
  body: text('body').notNull(),
  total: integer('total').notNull().default(0),
  sent: integer('sent').notNull().default(0),
  failed: integer('failed').notNull().default(0),
  cursor: integer('cursor').notNull().default(0),
  status: text('status').notNull().default('running'), // running | done
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
});
