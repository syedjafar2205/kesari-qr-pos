import { getOrCreateDailyQrToken } from './security.js';

/**
 * Isolated background job module (right-sized for 10–20 restaurants).
 * Easy to swap behind BullMQ / Redis / cron workers later without touching route handlers.
 */
export function rotateAllDailyQrTokens(db, qrDate = new Date().toISOString().slice(0, 10)) {
  const tables = db.prepare('SELECT restaurant_id, number FROM tables').all();
  let ensured = 0;
  for (const t of tables) {
    getOrCreateDailyQrToken(db, t.restaurant_id, t.number, qrDate);
    ensured++;
  }
  return { qrDate, ensured };
}

export function archiveWalCheckpoint(db) {
  try {
    db.exec('PRAGMA wal_checkpoint(PASSIVE);');
    return { ok: true, at: new Date().toISOString() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
