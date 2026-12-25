import { and, desc, eq, exists, gt, inArray, lt, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { accounts, admin_enrollments, challenges, client_registrations } from '../drizzle/schema';
import { challengeCode, enqueueMail, consumeMail } from '../workflows/mail';
import { MOBILE_MESSAGE, validMobile } from '../../packages/shared/src/policy';
import { mountAssets } from './modules/assets';
import { setCookie, deleteCookie } from 'hono/cookie';
import { SESSION_SECONDS } from './sessions';
import { adminEmail, signupEnrollment } from './admin-enrollment';
import { withinLimit } from './rate-limit';
import { cleanupAuthData } from '../workflows/maintenance';
import type { Context } from 'hono';
import { Hono } from 'hono/tiny';
import { createFactory } from 'hono/factory';
import { json } from './typed-json';
import { HTTPException } from 'hono/http-exception';
import { authenticate, authConfigured, issueSession, type Env } from './sessions';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { RECOVERY_CODE_SECONDS, type RecoveryMailer } from './email';
import { canonicalEmail, digest, hashPassword, PASSWORD_MESSAGE, token, validEmail, validPassword, verifyPassword } from './security';

type Ctx = Context<Env>;
const now = () => Math.floor(Date.now() / 1000);
const database = (c: Ctx) => drizzle(c.env.DB!);
// True only when the previous statement in the same batch changed exactly one row.
const previousChangedOne = sql`changes()=1`;
const fail = (c: Ctx, message: string, status: 400 | 401 | 403 | 409 | 429 | 503 = 400) => c.json({ message }, status);
const invalidCode = 'Incorrect or expired code. Try again or request a new code.';
async function body(c: Ctx): Promise<Record<string, unknown>> { try { const data = await c.req.json(); return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {}; } catch { return {}; } }
function text(data: Record<string, unknown>, key: string) { return typeof data[key] === 'string' ? data[key] : ''; }
async function account(c: Ctx, email: string) { return database(c).select().from(accounts).where(eq(accounts.email, email)).get(); }
function current(c: Ctx) { return c.get('account'); }
const allowed = (c: Ctx, key: string, max: number, seconds: number) => withinLimit(c.env.DB!, key, max, seconds);
// Queues the client's invitation, records the outcome, then sends the administrator a copy for the trail.
async function invite(c: Ctx, accountId: string, email: string) {
  const admin = current(c).email;
  const send = (to: string, subject: string, message: string) => enqueueMail(c.env, { type: 'notification', to, subject, text: message }).then(() => true, () => false);
  const invited = await send(email, 'Welcome to EthOrg', `An EthOrg administrator has registered you.\n\nSign up with this email address to set up your account:\n${new URL(c.req.url).origin}/signup`);
  const record = { registered_by: admin, registered_at: now(), invite_status: invited ? 'queued' as const : 'failed' as const };
  await database(c).insert(client_registrations).values({ account_id: accountId, ...record })
    .onConflictDoUpdate({ target: client_registrations.account_id, set: { invite_status: record.invite_status } });
  await send(admin, 'EthOrg client registration', `${email} has been registered as a client.\n\n${invited ? 'Their invitation email is queued for delivery.' : 'Their invitation email could not be sent. Use "Resend invitation" in the admin portal.'}`);
  return invited;
}
// Verified against for unknown emails so they cost the same hashing work as real ones.
const DUMMY_HASH = `pbkdf2:100000:${'0'.repeat(32)}:${'0'.repeat(64)}`;
export function createApp(mailer?: RecoveryMailer) {
  const app = new Hono<Env>();
  app.use('*', secureHeaders());
  app.use('/api/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
  app.use('/api/*', bodyLimit({ maxSize: 8192, onError: c => c.json({ message: 'Request is too large.' }, 413) }));
  app.get('/api/health', c => c.json({ status: 'ok', authentication: c.env && authConfigured(c.env) ? 'configured' : 'not_configured', email: mailer || (c.env && c.env.MAIL_QUEUE) ? 'configured' : 'not_configured' }));
  app.use('/api/*', async (c, next) => {
    if (c.req.path !== '/api/login' && !c.req.path.startsWith('/api/auth/') && !c.req.path.startsWith('/api/admin/')) return next();
    if (!c.env?.DB) return fail(c, 'Account services are not configured yet.', 503);
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      if (c.req.header('Origin') !== new URL(c.req.url).origin) return fail(c, 'This request is not allowed.', 403);
      if (!c.req.header('Content-Type')?.startsWith('application/json')) return fail(c, 'Send JSON form data.');
      const ip = c.req.header('CF-Connecting-IP') || 'local';
      if (!await allowed(c, `ip:${ip}`, 100, 60)) return fail(c, 'Too many requests. Please try again later.', 429);
    }
    await next();
  });
  const login = createFactory<Env>().createHandlers(json<{ email: string; password: string }>(), async c => {
    if (!authConfigured(c.env)) return fail(c, 'Account services are not configured yet.', 503);
    const data = await body(c); const email = canonicalEmail(text(data, 'email')); const password = text(data, 'password');
    if (!validEmail(email) || !password || password.length > 64 || new TextEncoder().encode(password).length > 72) return fail(c, 'Email or password is incorrect. Please try again.', 401);
    if (!await allowed(c, `login:${email}`, 10, 900)) return fail(c, 'Too many login attempts. Please try again later.', 429);
    const found = await account(c, email);
    // A new admin-domain address has no record until its owner signs up.
    if (adminEmail(email) && (!found || found.state === 'pending')) return c.json({ message: 'Please sign up to complete your account setup.', signup: true }, 403);
    if (found?.state === 'pending') return fail(c, 'Please sign up to complete your account setup.', 403);
    // Pre-PBKDF2 (bcrypt) hashes can no longer be verified.
    if (found?.password_hash?.startsWith('$2')) return fail(c, 'Your password needs to be reset. Use “Forgot password?” to set a new one.', 403);
    const matched = await verifyPassword(password, found?.password_hash || DUMMY_HASH);
    if (!found || !matched) return fail(c, 'Email or password is incorrect. Please try again.', 401);
    const signed = await issueSession(c.env, found);
    if (!signed) return fail(c, 'Account access changed. Please log in again.', 409);
    setCookie(c, 'portal', signed, { httpOnly: true, sameSite: 'Strict', secure: new URL(c.req.url).protocol === 'https:', path: '/', maxAge: SESSION_SECONDS });
    return c.json({ token: signed, role: found.role });
  });
  app.use('/api/auth/me', authenticate);
  app.use('/api/auth/logout', authenticate);
  app.use('/api/admin/*', authenticate);
  const routes = app
  .route('/api/auth/signup/admin', signupEnrollment(mailer,true))
  .route('/api/auth/signup/email', signupEnrollment(mailer))
  .post('/api/auth/signup/check', json<{ email: string }>(), async c => {
    const data = await body(c); const email = canonicalEmail(text(data, 'email'));
    if (!validEmail(email)) return fail(c, 'Enter a valid email address.');
    if (!await allowed(c, `eligibility:${email}`, 20, 900)) return fail(c, 'Too many requests. Please try again later.', 429);
    const found = await account(c, email);
    return c.json({ outcome: found?.state === 'active' ? 'already_active' : adminEmail(email) ? 'admin_verification_required' : !found ? 'not_registered' : 'eligible' });
  })
  .post('/api/auth/signup', json<{ email: string; fullName: string; mobile: string; password: string; signupToken?: string }>(), async c => {
    const data = await body(c); const email = canonicalEmail(text(data, 'email')); const password = text(data, 'password'); const name = text(data, 'fullName').trim(); const mobile = text(data, 'mobile').trim();
    if (!validEmail(email) || !name || name.length > 120) return fail(c, 'Enter a valid email and full name.');
    if (!validMobile(mobile)) return fail(c, MOBILE_MESSAGE);
    if (!validPassword(password)) return fail(c, PASSWORD_MESSAGE);
    if (!await allowed(c, `signup:${email}`, 10, 900)) return fail(c, 'Too many requests. Please try again later.', 429);

    const authorization=text(data,'signupToken');
    if(authorization.length!==64)return fail(c,'Verify your email before creating your account.',403);
    const tokenHash=await digest(authorization);
    // Re-evaluated inside each write below, so a grant consumed or expired meanwhile is rejected.
    const liveGrant=()=>and(eq(admin_enrollments.email,email),eq(admin_enrollments.token_hash,tokenHash),eq(admin_enrollments.verified,1),eq(admin_enrollments.consumed,0),gt(admin_enrollments.expires_at,now()));
    const db=database(c);
    const consumeGrants=()=>db.update(admin_enrollments).set({consumed:1}).where(and(eq(admin_enrollments.email,email),previousChangedOne));
    const grant=await db.select({id:admin_enrollments.id}).from(admin_enrollments).where(liveGrant()).get();
    if(!grant)return fail(c,'Signup verification is invalid or expired.',403);
    const encoded=await hashPassword(password);
    if (adminEmail(email)) {
      // Selected fields must list every accounts column, in schema order.
      const results=await db.batch([
        db.insert(accounts).select(qb=>qb.select({
          id:sql<string>`${crypto.randomUUID()}`.as('id'),
          email:admin_enrollments.email,
          role:sql<'admin'>`'admin'`.as('role'),
          state:sql<'active'>`'active'`.as('state'),
          full_name:sql<string>`${name}`.as('full_name'),
          mobile:sql<string>`${mobile}`.as('mobile'),
          password_hash:sql<string>`${encoded}`.as('password_hash'),
          version:sql<number>`0`.as('version'),
        }).from(admin_enrollments).where(liveGrant()))
          .onConflictDoUpdate({
            target:accounts.email,
            set:{role:'admin',state:'active',full_name:sql`excluded.full_name`,mobile:sql`excluded.mobile`,password_hash:sql`excluded.password_hash`,version:sql`${accounts.version}+1`},
            setWhere:eq(accounts.state,'pending'),
          }),
        consumeGrants(),
      ]);
      if(results[0].meta.changes!==1)return fail(c,'You already have an account. Please log in.',409);
      return c.json({});
    }
    const found = await account(c, email); if (!found) return fail(c, 'This email isn’t registered. Please contact the admin team to register before signing up.', 403);
    if (found.state !== 'pending' || found.role !== 'client') return fail(c, 'You already have an account. Please log in.', 409);
    const [result] = await db.batch([
      db.update(accounts).set({ full_name: name, mobile, password_hash: encoded, state: 'active', version: sql`${accounts.version}+1` })
        .where(and(eq(accounts.id, found.id), eq(accounts.email, email), eq(accounts.state, 'pending'), eq(accounts.role, 'client'),
          exists(db.select({ id: admin_enrollments.id }).from(admin_enrollments).where(liveGrant())))),
      consumeGrants(),
    ]);
    if (result.meta.changes !== 1) return fail(c, 'You already have an account. Please log in.', 409);
    return c.json({});
  })
  .post('/api/login', ...login)
  .post('/api/auth/login', ...login)
  .get('/api/auth/me', async c => { const found = await current(c); return found ? c.json({ role: found.role, email: found.email, name: found.full_name?.trim() || found.email }) : fail(c, 'Please log in.', 401); })
  .post('/api/auth/logout', json<Record<string, never>>(), async c => {
    const account = current(c);
    await database(c).update(accounts).set({ version: sql`${accounts.version}+1` }).where(and(eq(accounts.id, account.id), eq(accounts.version, account.version)));
    deleteCookie(c, 'portal', { path: '/' });
    // Leave KV to expire: deleting after a read could erase a concurrent newer login.
    return c.json({});
  })
  .get('/api/admin/clients', async c => {
    if (current(c).role !== 'admin') return fail(c, 'Admin access is required.', 403);
    const clients = await database(c).select({
      email: accounts.email, name: accounts.full_name, state: accounts.state,
      registeredBy: client_registrations.registered_by, registeredAt: client_registrations.registered_at, inviteStatus: client_registrations.invite_status,
    }).from(accounts).leftJoin(client_registrations, eq(client_registrations.account_id, accounts.id))
      .where(eq(accounts.role, 'client')).orderBy(desc(client_registrations.registered_at), accounts.email);
    return c.json({ clients });
  })
  .post('/api/admin/clients', json<{ email: string }>(), async c => {
    if (current(c).role !== 'admin') return fail(c, 'Admin access is required.', 403);
    const email = canonicalEmail(text(await body(c), 'email')); if (!validEmail(email)) return fail(c, 'Enter a valid email address.');
    if (adminEmail(email)) return fail(c, 'This address is an administrator address. They can sign up directly.');
    const id = crypto.randomUUID();
    const result = await database(c).insert(accounts).values({ id, email, role: 'client', state: 'pending' }).onConflictDoNothing({ target: accounts.email });
    if (result.meta.changes !== 1) return fail(c, 'This email is already registered.', 409);
    return c.json({ invited: await invite(c, id, email) }, 201);
  })
  .post('/api/admin/clients/resend', json<{ email: string }>(), async c => {
    if (current(c).role !== 'admin') return fail(c, 'Admin access is required.', 403);
    const email = canonicalEmail(text(await body(c), 'email'));
    const found = await account(c, email);
    if (found?.role !== 'client' || found.state !== 'pending') return c.json({ message: 'There is no pending client with that email address.' }, 404);
    return c.json({ invited: await invite(c, found.id, email) });
  })
  .post('/api/auth/password/forgot', json<{ email: string }>(), async c => {
    const email = canonicalEmail(text(await body(c), 'email')); if (!validEmail(email)) return fail(c, 'Enter a valid email address.');
    if (!await allowed(c, `recovery:${email}`, 1, 60)) return fail(c, 'Please wait a minute before requesting another code.', 429);
    if (!await allowed(c, `recovery-day:${email}`, 10, 86400)) return fail(c, 'Too many recovery requests. Please try again later.', 429);
    const recoveryMailer = mailer ?? c.env.MAIL_QUEUE;
    if (!recoveryMailer) return fail(c, 'Email delivery is not connected yet. Please try again later.', 503);
    const found = await account(c, email); const id = token();
    // Unknown/pending addresses receive the same response shape and a nonfunctional random challenge.
    if (!found || found.state !== 'active') return c.json({ challengeId: id });
    const code = await challengeCode(c.env.JWT_SECRET!, id);
    const db = database(c);
    await db.batch([
      db.update(challenges).set({ consumed: 1 }).where(eq(challenges.account_id, found.id)),
      db.insert(challenges).values({ id, account_id: found.id, code_hash: await digest(`${id}:${code}`), expires_at: now() + RECOVERY_CODE_SECONDS }),
    ]);
    try { await (mailer ? mailer.sendCode(email, code) : enqueueMail(c.env, { type: 'verification', purpose: 'password_reset', id })); } catch { await db.update(challenges).set({ consumed: 1 }).where(eq(challenges.id, id)); return fail(c, 'Unable to send the verification code. Please try again later.', 503); }
    return c.json({ challengeId: id });
  })
  .post('/api/auth/password/verify', json<{ challengeId: string; code: string }>(), async c => {
    const data = await body(c); const id = text(data, 'challengeId'); const code = text(data, 'code');
    if (id.length !== 64) return fail(c, invalidCode);
    const attempt = await database(c).update(challenges).set({ attempts: sql`${challenges.attempts}+1` })
      .where(and(eq(challenges.id, id), eq(challenges.consumed, 0), eq(challenges.verified, 0), lt(challenges.attempts, 5), gt(challenges.expires_at, now())))
      .returning({ code_hash: challenges.code_hash }).get();
    if (!attempt || attempt.code_hash !== await digest(`${id}:${code}`)) return fail(c, invalidCode);
    const resetToken = token();
    const result = await database(c).update(challenges).set({ verified: 1, reset_hash: await digest(resetToken), reset_expires_at: now() + 600 })
      .where(and(eq(challenges.id, id), eq(challenges.verified, 0), eq(challenges.consumed, 0), gt(challenges.expires_at, now())));
    if (result.meta.changes !== 1) return fail(c, invalidCode);
    return c.json({ resetToken });
  })
  .post('/api/auth/password/reset', json<{ resetToken: string; password: string }>(), async c => {
    const data = await body(c); const resetToken = text(data, 'resetToken'); const password = text(data, 'password');
    if (!validPassword(password)) return fail(c, PASSWORD_MESSAGE);
    if (resetToken.length !== 64) return fail(c, 'Password reset authorization is invalid or expired.', 403);
    const resetHash = await digest(resetToken);
    const db = database(c);
    const usableReset = () => and(eq(challenges.reset_hash, resetHash), eq(challenges.verified, 1), eq(challenges.consumed, 0), gt(challenges.reset_expires_at, now()));
    const valid = await db.select({ id: challenges.id }).from(challenges).where(usableReset()).get();
    if (!valid) return fail(c, 'Password reset authorization is invalid or expired.', 403);
    const encoded = await hashPassword(password);
    // D1 batch serializes these statements in one transaction. The eligibility condition is
    // evaluated again inside the update, so concurrent uses can change the password only once.
    const results = await db.batch([
      db.update(accounts).set({ password_hash: encoded, version: sql`${accounts.version}+1` })
        .where(inArray(accounts.id, db.select({ id: challenges.account_id }).from(challenges).where(usableReset()))),
      db.update(challenges).set({ consumed: 1 })
        .where(and(inArray(challenges.account_id, db.select({ id: challenges.account_id }).from(challenges).where(eq(challenges.reset_hash, resetHash))), previousChangedOne)),
    ]);
    if (results[0].meta.changes !== 1) return fail(c, 'Password reset authorization is invalid or expired.', 403);
    return c.json({});
  });
  mountAssets(app);
  app.notFound(c => c.json({ message: 'Not found.' }, 404));
  app.onError((error, c) => { if (error instanceof HTTPException && error.status === 401) return fail(c, 'Your session has ended. Please log in again.', 401); return new Response(JSON.stringify({ message: 'Account services are temporarily unavailable. Please try again.' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }); });
  return routes;
}
export const app = createApp();
export type AppType = typeof app;
export default {
  queue: consumeMail,
  fetch: app.fetch,
  async scheduled(_controller: unknown, env: Env['Bindings']) {
    if (!env.DB) throw new Error('Database binding is required for expiry cleanup.');
    await cleanupAuthData(env.DB);
  },
};
