// lib/store.js — chat rows (users, groups, channels), dedupe keys, admins,
// bans and bot-wide feature flags. Replaces the JSON-file UserStore of
// src/store.ts with SQLite tables from schema.js. Every call is async.

import { db } from 'sdk';
import { and, eq, gt, inArray, lt, asc, desc } from 'sdk/db';
import { chats, eventsSeen, admins, banned, settings, adminLog, broadcasts } from '../schema.js';

export const DEFAULT_ADMIN_ID = 8485155700;

/** New-chat defaults (owner requirements: ar, Asia/Amman, high+medium, 15 min, 08:00). */
export const DEFAULTS = {
  lang: 'ar',
  timezone: 'Asia/Amman',
  impacts: ['high', 'medium'],
  currencies: [],
  alertsEnabled: true,
  leadMinutes: [15],
  digestEnabled: false,
  digestHour: 8,
};

/** Bot-wide feature switches, all on unless an admin turns them off. */
export const FEATURES = ['alerts', 'digest', 'grouped', 'search', 'broadcast', 'admin'];
export const DEFAULT_FLAGS = { alerts: true, digest: true, grouped: true, search: true, broadcast: true, admin: true, maintenance: false };

const FLAGS_KEY = 'flags';
const MAINTENANCE_TEXT_KEY = 'maintenance_text';

// ---- Bot-wide settings ------------------------------------------------------

export async function getFlags() {
  const row = await db.select().from(settings).where(eq(settings.key, FLAGS_KEY)).get();
  return { ...DEFAULT_FLAGS, ...(row?.value ?? {}) };
}

export async function setFlags(patch) {
  const next = { ...(await getFlags()), ...patch };
  await db.insert(settings).values({ key: FLAGS_KEY, value: next })
    .onConflictDoUpdate({ target: settings.key, set: { value: next, updatedAt: new Date() } })
    .run();
  return next;
}

export async function getSetting(key, fallback = null) {
  const row = await db.select().from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? fallback;
}

export async function setSetting(key, value) {
  await db.insert(settings).values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
    .run();
  return value;
}

export function getMaintenanceText() {
  return getSetting(MAINTENANCE_TEXT_KEY);
}

export function setMaintenanceText(text) {
  return setSetting(MAINTENANCE_TEXT_KEY, text);
}

// ---- Chats ------------------------------------------------------------------

export async function getChat(chatId) {
  return db.select().from(chats).where(eq(chats.chatId, chatId)).get();
}

/**
 * Row for a chat, created with defaults on first contact.
 * `info` = { type, title, ownerId }.
 */
export async function ensureChat(chatId, info = {}) {
  const existing = await getChat(chatId);
  if (existing) return existing;
  await db.insert(chats).values({
    chatId,
    type: info.type ?? 'private',
    title: info.title ?? null,
    ownerId: info.ownerId ?? null,
    ...DEFAULTS,
  }).onConflictDoNothing().run();
  return getChat(chatId);
}

export async function updateChat(chatId, patch) {
  await db.update(chats).set(patch).where(eq(chats.chatId, chatId)).run();
  return getChat(chatId);
}

export async function touchChat(chatId) {
  await db.update(chats).set({ lastSeen: new Date() }).where(eq(chats.chatId, chatId)).run();
}

export async function setChatActive(chatId, active) {
  await db.update(chats).set({ active }).where(eq(chats.chatId, chatId)).run();
}

export async function setDigestDay(chatId, day) {
  await db.update(chats).set({ digestDay: day }).where(eq(chats.chatId, chatId)).run();
}

/** Active chats for the tick task. */
export async function activeChats(limit = 500) {
  return db.select().from(chats).where(eq(chats.active, true)).orderBy(asc(chats.id)).limit(limit);
}

/** One broadcast batch, ordered by row id after `cursor`. */
export async function broadcastBatch(cursor, limit = 25) {
  return db.select().from(chats).where(and(eq(chats.active, true), gt(chats.id, cursor))).orderBy(asc(chats.id)).limit(limit);
}

export async function chatsByOwner(ownerId) {
  return db.select().from(chats).where(and(eq(chats.ownerId, ownerId), eq(chats.active, true))).orderBy(desc(chats.id)).all();
}

export async function allChats({ limit = 8, offset = 0 } = {}) {
  return db.select().from(chats).orderBy(desc(chats.chatId)).limit(limit).offset(offset).all();
}

export async function countChats(where) {
  return where ? db.$count(chats, where) : db.$count(chats);
}

// ---- Reminder dedupe --------------------------------------------------------

/**
 * Atomically claim reminder keys for a chat. Returns true only when every key
 * was new (i.e. this group was not sent before).
 */
export async function claimKeys(chatId, keys) {
  if (keys.length === 0) return false;
  const existing = await db.select({ k: eventsSeen.eventKey }).from(eventsSeen)
    .where(and(eq(eventsSeen.chatId, chatId), inArray(eventsSeen.eventKey, keys))).all();
  if (existing.length > 0) return false;
  const res = await db.insert(eventsSeen).values(keys.map((eventKey) => ({ chatId, eventKey })))
    .onConflictDoNothing().run();
  return (res.rowsAffected ?? 0) === keys.length;
}

/** Drop dedupe rows older than three days. */
export async function pruneSeen(now = new Date()) {
  const cutoff = new Date(now.getTime() - 3 * 86_400_000);
  const cutoffSeconds = Math.floor(cutoff.getTime() / 1000);
  const res = await db.delete(eventsSeen).where(lt(eventsSeen.createdAt, cutoffSeconds)).run();
  return res.rowsAffected ?? 0;
}

// ---- Admins / bans ----------------------------------------------------------

export async function isAdmin(chatId) {
  if (!chatId) return false;
  if (chatId === DEFAULT_ADMIN_ID) return true;
  const row = await db.select({ id: admins.id }).from(admins).where(eq(admins.chatId, chatId)).get();
  return Boolean(row);
}

export async function addAdmin(chatId, note = null) {
  await db.insert(admins).values({ chatId, note }).onConflictDoNothing().run();
}

export async function removeAdmin(chatId) {
  await db.delete(admins).where(eq(admins.chatId, chatId)).run();
}

export async function listAdmins() {
  return db.select().from(admins).orderBy(asc(admins.chatId)).all();
}

export async function isBanned(chatId) {
  const row = await db.select({ id: banned.id }).from(banned).where(eq(banned.chatId, chatId)).get();
  return Boolean(row);
}

export async function ban(chatId, reason = null) {
  await db.insert(banned).values({ chatId, reason }).onConflictDoNothing().run();
}

export async function unban(chatId) {
  await db.delete(banned).where(eq(banned.chatId, chatId)).run();
}

export async function listBanned() {
  return db.select().from(banned).orderBy(desc(banned.createdAt)).all();
}

export async function logAdmin(adminId, action, detail = null) {
  await db.insert(adminLog).values({ adminId, action, detail }).run();
}

// ---- Broadcast jobs ---------------------------------------------------------

export async function createBroadcast(adminId, body, total) {
  const rows = await db.insert(broadcasts).values({ adminId, body, total }).returning({ id: broadcasts.id });
  return rows[0]?.id;
}

export async function getBroadcast(id) {
  return db.select().from(broadcasts).where(eq(broadcasts.id, id)).get();
}

export async function updateBroadcast(id, patch) {
  await db.update(broadcasts).set(patch).where(eq(broadcasts.id, id)).run();
}

/** Counters for the admin dashboard. */
export async function summary() {
  const [total, active, channels, bannedCount, adminsCount] = await Promise.all([
    db.$count(chats),
    db.$count(chats, eq(chats.active, true)),
    db.$count(chats, inArray(chats.type, ['group', 'channel'])),
    db.$count(banned),
    db.$count(admins),
  ]);
  return { total, active, channels, banned: bannedCount, admins: adminsCount };
}
