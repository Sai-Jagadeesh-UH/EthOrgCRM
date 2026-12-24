import type { EmailBindings } from './email';
import type { D1Database } from '@cloudflare/workers-types';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { accounts } from '../drizzle/schema';
import { jwt, sign, type JwtVariables } from 'hono/jwt';
import { createMiddleware } from 'hono/factory';
import { token } from './security';
export type Account = typeof accounts.$inferSelect;
export interface SessionStore { get<T>(key: string, type: 'json'): Promise<T | null>; put(key: string, value: string, options: { expirationTtl: number }): Promise<void>; }
export type Env = { Bindings: EmailBindings & { ASSETS?: { fetch(request: Request): Promise<Response> }; DB?: D1Database; SESSIONS?: SessionStore; JWT_SECRET?: string }; Variables: JwtVariables<Record<string, unknown>> & { account: Account } };
export const SESSION_SECONDS = 45 * 60;
export const sessionKey = (id: string, version: number) => `session:${id}:${version}`;
export const authConfigured = (env: Env['Bindings']) => !!(env.DB && env.SESSIONS && env.JWT_SECRET && env.JWT_SECRET.length >= 32);
export const authenticate = createMiddleware<Env>(async (c, next) => {
  if (!authConfigured(c.env)) return c.json({ message: 'Account services are not configured yet.' }, 503);
  // Hono validates the signature and expiry before any account or KV lookup.
  await jwt({ cookie: 'portal', secret: c.env.JWT_SECRET!, alg: 'HS256' })(c, async () => {});
  const payload = c.get('jwtPayload');
  const denied = () => c.json({ message: 'Your session has ended. Please log in again.' }, 401);
  if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || payload.sid.length !== 64 || !Number.isSafeInteger(payload.session_version) || typeof payload.exp !== 'number') return denied();
  // Primary D1 reads make version revocation authoritative even when KV is stale.
  const primary = drizzle(c.env.DB!.withSession('first-primary') as unknown as D1Database);
  const account = await primary.select().from(accounts).where(and(eq(accounts.id, payload.sub), eq(accounts.state, 'active'))).get();
  if (!account || account.version !== payload.session_version) return denied();
  const active = await c.env.SESSIONS!.get<{ sid: string; session_version: number }>(sessionKey(account.id, account.version), 'json');
  if (!active || active.sid !== payload.sid || active.session_version !== payload.session_version) return denied();
  c.set('account', account); await next();
});
export async function issueSession(env: Env['Bindings'], account: Account) {
  // Checking the version and password hash prevents a password-reset race from issuing access.
  const updated = await drizzle(env.DB!).update(accounts).set({ version: sql`${accounts.version}+1` })
    .where(and(eq(accounts.id, account.id), eq(accounts.version, account.version), eq(accounts.password_hash, account.password_hash!), eq(accounts.state, 'active')))
    .returning({ version: accounts.version }).get();
  if (!updated) return null;
  const sid = token(); const iat = Math.floor(Date.now()/1000); const exp = iat + SESSION_SECONDS;
  await env.SESSIONS!.put(sessionKey(account.id, updated.version), JSON.stringify({ sid, session_version: updated.version }), { expirationTtl: SESSION_SECONDS });
  return sign({ sub: account.id, sid, session_version: updated.version, iat, exp }, env.JWT_SECRET!, 'HS256');
}
