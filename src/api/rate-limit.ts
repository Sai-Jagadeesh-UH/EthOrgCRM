import type { D1Database } from '@cloudflare/workers-types';
import { digest } from './security';
export async function withinLimit(db: D1Database, key: string, max: number, seconds: number) {
  const time = Math.floor(Date.now()/1000);
  const row = await db.prepare(`INSERT INTO rate_limits(key,window_start,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END, window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END RETURNING count`).bind(await digest(key), time, time-seconds, time-seconds).first<{count:number}>();
  return !!row && row.count <= max;
}
