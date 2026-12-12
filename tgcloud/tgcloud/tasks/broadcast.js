// tasks/broadcast.js — sends an admin broadcast in batches of 25 chats and
// re-enqueues itself with a cursor (no timers, no retries). Progress lives in
// the `broadcasts` table so a lost run can be resumed from where it stopped.

import { api, tasks } from 'sdk';
import * as store from '../lib/store.js';

const BATCH = 25;
const HTML = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };

export default async function (input) {
  const id = Number(input?.id);
  const job = id ? await store.getBroadcast(id) : null;
  if (!job || job.status === 'done') return;

  const flags = await store.getFlags();
  if (!flags.broadcast) {
    await store.updateBroadcast(id, { status: 'done' });
    await api.sendMessage({ chat_id: job.adminId, text: '⛔️ البث متوقف من الميزات العامة، تم إيقاف المهمة.' }).catch(() => undefined);
    return;
  }

  const cursor = Number.isInteger(input.cursor) ? input.cursor : job.cursor;
  const batch = await store.broadcastBatch(cursor, BATCH);
  let sent = job.sent;
  let failed = job.failed;
  let last = cursor;
  for (const chat of batch) {
    try {
      await api.sendMessage({ chat_id: chat.chatId, text: job.body, ...HTML });
      sent += 1;
    } catch (error) {
      failed += 1;
      const code = error?.code;
      if ((code === 403 || code === 400) && chat.type === 'private') await store.setChatActive(chat.chatId, false);
    }
    last = chat.id;
  }

  const done = batch.length < BATCH;
  await store.updateBroadcast(id, { sent, failed, cursor: last, status: done ? 'done' : 'running' });

  if (!done) {
    await tasks.enqueue('broadcast', { id, cursor: last }, { delay: 2 });
    return;
  }
  await api.sendMessage({
    chat_id: job.adminId,
    text: `✅ تم البث\nنجح: <b>${sent}</b> · فشل: <b>${failed}</b> · الإجمالي: <b>${job.total}</b>`,
    ...HTML,
  }).catch(() => undefined);
  console.info('broadcast done', { id, sent, failed, total: job.total });
}
