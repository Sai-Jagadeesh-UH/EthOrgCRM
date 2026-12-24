import type { D1Database } from '@cloudflare/workers-types';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { rate_limits } from '../drizzle/schema';
import { digest } from './security';
export async function withinLimit(db: D1Database, key: string, max: number, seconds: number) {
  const time = Math.floor(Date.now()/1000);
  // SET expressions all see the old row, so both CASEs test the previous window_start.
  const expired = sql`${rate_limits.window_start}<=${time - seconds}`;
  const row = await drizzle(db).insert(rate_limits)
    .values({ key: await digest(key), window_start: time, count: 1 })
    .onConflictDoUpdate({ target: rate_limits.key, set: {
      count: sql`case when ${expired} then 1 else ${rate_limits.count}+1 end`,
      window_start: sql`case when ${expired} then excluded.window_start else ${rate_limits.window_start} end`,
    } })
    .returning({ count: rate_limits.count }).get();
  return !!row && row.count <= max;
}
