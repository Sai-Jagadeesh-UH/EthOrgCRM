import type { D1Database } from '@cloudflare/workers-types';
import { and, isNull, lt, or } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { admin_enrollments, challenges, rate_limits, sessions } from '../drizzle/schema';
export async function cleanupAuthData(db: D1Database, time = Math.floor(Date.now() / 1000)) {
  const orm = drizzle(db);
  await orm.batch([
    orm.delete(challenges).where(and(lt(challenges.expires_at, time), or(isNull(challenges.reset_expires_at), lt(challenges.reset_expires_at, time)))),
    orm.delete(admin_enrollments).where(lt(admin_enrollments.expires_at, time)),
    orm.delete(sessions).where(lt(sessions.expires_at, time)),
    orm.delete(rate_limits).where(lt(rate_limits.window_start, time - 86400)),
  ]);
}
