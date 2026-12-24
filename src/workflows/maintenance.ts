import type { D1Database } from '@cloudflare/workers-types';
export async function cleanupAuthData(db: D1Database, time = Math.floor(Date.now() / 1000)) {
  await db.batch([
    db.prepare('DELETE FROM challenges WHERE expires_at<? AND (reset_expires_at IS NULL OR reset_expires_at<?)').bind(time, time),
    db.prepare('DELETE FROM admin_enrollments WHERE expires_at<?').bind(time),
    db.prepare('DELETE FROM sessions WHERE expires_at<?').bind(time),
    db.prepare('DELETE FROM rate_limits WHERE window_start<?').bind(time - 86400),
  ]);
}
