import { deliverMail } from '../src/workflows/mail';
// @vitest-environment node
import type { EmailMessage, EmailMessageBuilder, EmailSendResult } from '@cloudflare/workers-types';
import { readdir, readFile } from 'node:fs/promises';
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/api/worker";
import { hashPassword } from "../src/api/security";
import { decode, sign } from 'hono/jwt';
import type { D1Database } from '@cloudflare/workers-types';
import type { RecoveryMailer } from "../src/api/email";
let mf: Miniflare;
let db: D1Database;
let kv: Awaited<ReturnType<Miniflare['getKVNamespace']>>;
const secret = 'test-only-secret-at-least-thirty-two-bytes-long';
let queued: unknown[];
let failQueue: boolean;
const env = () => ({ DB: db, SESSIONS: kv, JWT_SECRET: secret, MAIL_QUEUE: { async send(job: unknown) { if (failQueue) throw new Error('queue down'); queued.push(job); } } });
let delivered: { email: string; code: string }[];
let app: ReturnType<typeof createApp>;
const origin = "https://ethorg.example";
async function post(path: string, body: object, cookie?: string) {
	return app.request(
		`${origin}/api/${path}`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: origin,
				...(cookie ? { Authorization: 'Bearer ' + cookie } : {}),
			},
			body: JSON.stringify(body),
		},
		env(),
	);
}
async function seed(email: string, role = "client", active = false) {
	await db
		.prepare(
			"INSERT INTO accounts(id,email,role,state,password_hash) VALUES(?,?,?,?,?)",
		)
		.bind(
			crypto.randomUUID(),
			email,
			role,
			active ? "active" : "pending",
			active ? await hashPassword("original password") : null,
		)
		.run();
}
async function login(email: string) {
	const response = await post("auth/login", {
		email,
		password: "original password",
	});
	expect(response.status).toBe(200);
	return (await response.json() as { token: string }).token;
}
beforeAll(async () => {
	mf = new Miniflare({ workers: [{ config: { name: 'auth-test', compatibilityDate: '2026-12-10', env: { DB: { type: 'd1', name: 'auth-test' }, SESSIONS: { type: 'kv', id: 'test-sessions' } }, manifest: { mainModule: 'index.js', modulesRoot: process.cwd(), modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response("ok")}}' } } } } }] });
	db = await mf.getD1Database("DB");
 kv = await mf.getKVNamespace("SESSIONS");
	const dir = new URL("../migrations/", import.meta.url);
	for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
		await db.exec((await readFile(new URL(file, dir), "utf8")).replace(/^--.*$/gm, "").replaceAll("\n", " "));
});
afterAll(async () => {
	await mf?.dispose();
});
beforeEach(async () => {
	for (const table of ["admin_enrollments", "sessions", "challenges", "client_registrations", "accounts", "rate_limits"])
		await db.prepare(`DELETE FROM ${table}`).run();
	delivered = [];
	queued = [];
	failQueue = false;
	const mailer: RecoveryMailer = {
		async sendCode(email, code) {
			delivered.push({ email, code });
		},
	};
	app = createApp(mailer);
});
describe("D1 account access", () => {
	it("checks registration without granting signup or role escalation", async () => {
		expect(
			await (
				await post("auth/signup/check", { email: "missing@example.com" })
			).json(),
		).toEqual({ outcome: "not_registered" });
		expect(
			(
				await post("auth/signup", {
					email: "missing@example.com",
					fullName: "A Person",
					mobile: "+15555550123",
					password: "original password",
					role: "admin",
				})
			).status,
		).toBe(403);
		await seed("client@example.com");
		expect(
			await (
				await post("auth/signup/check", { email: " CLIENT@example.com " })
			).json(),
		).toEqual({ outcome: "eligible" });
		const response = await post("auth/signup", {
      signupToken:await clientGrant(),
			email: "client@example.com",
			fullName: "A Person",
			mobile: "+15555550123",
			password: "original password",
			role: "admin",
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(await db.prepare("SELECT role,state FROM accounts").first()).toEqual(
			{ role: "client", state: "active" },
		);
		expect(
			await (
				await post("auth/signup/check", { email: "client@example.com" })
			).json(),
		).toEqual({ outcome: "already_active" });
	});
	it("activates a pending account only once under concurrent signup", async () => {
		await seed("client@example.com");
		const data = {
      signupToken:await clientGrant(),
			email: "client@example.com",
			fullName: "A Person",
			mobile: "+15555550123",
			password: "original password",
		};
		const results = await Promise.all([
			post("auth/signup", data),
			post("auth/signup", data),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	});
	it("enforces admin authorization and derives roles from persisted accounts", async () => {
		await seed("admin@example.com", "admin", true);
		await seed("client@example.com", "client", true);
		expect(
			(await post("admin/clients", { email: "new@example.com" })).status,
		).toBe(401);
		expect(
			(
				await post(
					"admin/clients",
					{ email: "new@example.com" },
					await login("client@example.com"),
				)
			).status,
		).toBe(403);
		const admin = await login("admin@example.com");
		expect(
			(
				await post(
					"admin/clients",
					{ email: "NEW@example.com", role: "admin" },
					admin,
				)
			).status,
		).toBe(201);
		expect(
			await db
				.prepare("SELECT role,state FROM accounts WHERE email=?")
				.bind("new@example.com")
				.first(),
		).toEqual({ role: "client", state: "pending" });
		expect(
			(await post("admin/clients", { email: "new@example.com" }, admin)).status,
		).toBe(409);
	});
	it("rejects invalid credentials, reports pending setup and revokes logout sessions", async () => {
		await seed("pending@example.com");
		expect(
			(
				await post("auth/login", {
					email: "pending@example.com",
					password: "original password",
				})
			).status,
		).toBe(403);
		await seed("client@example.com", "client", true);
		expect(
			(
				await post("auth/login", {
					email: "client@example.com",
					password: "wrong password",
				})
			).status,
		).toBe(401);
		const cookie = await login("client@example.com");
		expect(
			(
				await app.request(
					`${origin}/api/auth/me`,
					{ headers: { Authorization: 'Bearer ' + cookie } },
					env(),
				)
			).status,
		).toBe(200);
		await post("auth/logout", {}, cookie);
		expect(
			(
				await app.request(
					`${origin}/api/auth/me`,
					{ headers: { Authorization: 'Bearer ' + cookie } },
					env(),
				)
			).status,
		).toBe(401);
	});
	it("uses single-use recovery authorization and revokes existing sessions on reset", async () => {
		await seed("client@example.com", "client", true);
		const cookie = await login("client@example.com");
		const forgot = (await (
			await post("auth/password/forgot", { email: "client@example.com" })
		).json()) as { challengeId: string };
		expect(delivered).toHaveLength(1);
		expect(
			(
				await post("auth/password/reset", {
					resetToken: "invalid",
					password: "replacement password",
				})
			).status,
		).toBe(403);
		expect(
			(
				await post("auth/password/verify", {
					challengeId: forgot.challengeId,
					code: "not-a-code",
				})
			).status,
		).toBe(400);
		const verified = (await (
			await post("auth/password/verify", {
				challengeId: forgot.challengeId,
				code: delivered[0].code,
			})
		).json()) as { resetToken: string };
		expect(verified.resetToken).toBeTruthy();
		expect(
			(
				await post("auth/password/verify", {
					challengeId: forgot.challengeId,
					code: delivered[0].code,
				})
			).status,
		).toBe(400);
		const data = {
			resetToken: verified.resetToken,
			password: "replacement password",
		};
		const responses = await Promise.all([
			post("auth/password/reset", data),
			post("auth/password/reset", data),
		]);
		expect(responses.map((r) => r.status).sort()).toEqual([200, 403]);
		expect(
			(
				await app.request(
					`${origin}/api/auth/me`,
					{ headers: { Authorization: 'Bearer ' + cookie } },
					env(),
				)
			).status,
		).toBe(401);
		expect(
			(
				await post("auth/login", {
					email: "client@example.com",
					password: "replacement password",
				})
			).status,
		).toBe(200);
	});
	it("expires codes, limits attempts, and refuses stale sessions", async () => {
		await seed("client@example.com", "client", true);
		const cookie = await login("client@example.com");
		await db.prepare("UPDATE accounts SET version=version+1").run();
		expect(
			(
				await app.request(
					`${origin}/api/auth/me`,
					{ headers: { Authorization: 'Bearer ' + cookie } },
					env(),
				)
			).status,
		).toBe(401);
		const result = (await (
			await post("auth/password/forgot", { email: "client@example.com" })
		).json()) as { challengeId: string };
		await db.prepare("UPDATE challenges SET expires_at=0").run();
		expect(
			(
				await post("auth/password/verify", {
					challengeId: result.challengeId,
					code: delivered[0].code,
				})
			).status,
		).toBe(400);
		expect(
			await db.prepare("SELECT code_hash FROM challenges").first("code_hash"),
		).not.toBe(delivered[0].code);
	});
	it("rejects cross-origin writes and malformed input", async () => {
		expect(
			(
				await app.request(
					`${origin}/api/auth/login`,
					{
						method: "POST",
						headers: {
							Origin: "https://evil.example",
							"Content-Type": "application/json",
						},
						body: "{}",
					},
					env(),
				)
			).status,
		).toBe(403);
		expect(
			(await post("auth/signup/check", { email: "not-an-email" })).status,
		).toBe(400);
	});
	it("rejects unconfigured email without creating a challenge", async () => {
		app = createApp();
		await seed("client@example.com", "client", true);
		const response = await app.request(`${origin}/api/auth/password/forgot`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ email: "client@example.com" }) }, { ...env(), MAIL_QUEUE: undefined });
		expect(response.status).toBe(503);
		expect(
			await db
				.prepare("SELECT COUNT(*) AS count FROM challenges WHERE consumed=0")
				.first("count"),
		).toBe(0);
	});
});
it('locks verification after five failures and limits resends', async () => {
  await seed('client@example.com', 'client', true);
  const result = await (await post('auth/password/forgot', { email: 'client@example.com' })).json() as { challengeId: string };
  expect((await post('auth/password/forgot', { email: 'client@example.com' })).status).toBe(429);
  for (let i = 0; i < 5; i++) expect((await post('auth/password/verify', { challengeId: result.challengeId, code: 'incorrect' })).status).toBe(400);
  expect((await post('auth/password/verify', { challengeId: result.challengeId, code: delivered[0].code })).status).toBe(400);
});
it('does not reveal unknown or pending account status in recovery', async () => {
  await seed('pending@example.com');
  for (const email of ['pending@example.com', 'unknown@example.com']) {
    const response = await post('auth/password/forgot', { email }); expect(response.status).toBe(200);
    expect((await response.json() as { challengeId: string }).challengeId).toHaveLength(64);
  }
  expect(delivered).toHaveLength(0);
});
it('does not leave live reset authorization after delivery failure', async () => {
  app = createApp({ async sendCode() { throw new Error('delivery failure'); } }); await seed('client@example.com', 'client', true);
  expect((await post('auth/password/forgot', { email: 'client@example.com' })).status).toBe(503);
  expect(await db.prepare('SELECT COUNT(*) AS count FROM challenges WHERE consumed=0').first('count')).toBe(0);
});
it('rejects login passwords with bytes beyond the 72-byte limit', async () => {
  const password = 'é'.repeat(36);
  await db.prepare('INSERT INTO accounts(id,email,role,state,password_hash) VALUES(?,?,\'client\',\'active\',?)').bind(crypto.randomUUID(), 'unicode@example.com', await hashPassword(password)).run();
  expect((await post('auth/login', { email: 'unicode@example.com', password: password + 'different' })).status).toBe(401);
  expect((await post('auth/login', { email: 'unicode@example.com', password })).status).toBe(200);
});
it('issues expiring JWTs at /api/login and invalidates the previous login', async () => {
  await seed('client@example.com', 'client', true);
  const first = await login('client@example.com');
  const response = await post('login', { email: 'client@example.com', password: 'original password' });
  expect(response.status).toBe(200); const second = (await response.json() as { token: string }).token;
  const payload = decode(second).payload;
  expect(Number(payload.exp) - Number(payload.iat)).toBe(45 * 60); expect(payload.sid).toBeTruthy(); expect(payload.session_version).toBeTypeOf('number');
  expect(await kv.get(`session:${payload.sub}:${payload.session_version}`, 'json')).toEqual({ sid: payload.sid, session_version: payload.session_version });
  const me = (jwt: string) => app.request(`${origin}/api/auth/me`, { headers: { Authorization: `Bearer ${jwt}` } }, env());
  expect((await me(first)).status).toBe(401); expect((await me(second)).status).toBe(200);
  // A stale regional KV cache must never revive the older login.
  const old = decode(first).payload; await kv.put(`session:${old.sub}:${old.session_version}`, JSON.stringify({ sid: old.sid, session_version: old.session_version }));
  expect((await me(first)).status).toBe(401);
});
it('rejects expired, tampered and incomplete JWTs through Hono middleware', async () => {
  await seed('client@example.com', 'client', true); const valid = await login('client@example.com'); const payload = decode(valid).payload;
  for (const token of [await sign({ ...payload, exp: Math.floor(Date.now()/1000)-1 }, secret, 'HS256'), valid + 'tampered', await sign({ sub: payload.sub, sid: payload.sid }, secret, 'HS256')]) {
    expect((await app.request(`${origin}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } }, env())).status).toBe(401);
  }
});
it('does not let a stale-token logout revoke the new session', async () => {
  await seed('client@example.com', 'client', true); const old = await login('client@example.com'); const latest = await login('client@example.com');
  expect((await post('auth/logout', {}, old)).status).toBe(401);
  expect((await app.request(`${origin}/api/auth/me`, { headers: { Authorization: `Bearer ${latest}` } }, env())).status).toBe(200);
});
it('fails closed when KV is unavailable or has no matching session', async () => {
  await seed('client@example.com', 'client', true); const token = await login('client@example.com');
  const headers = { Authorization: `Bearer ${token}` };
  expect((await app.request(`${origin}/api/auth/me`, { headers }, { DB: db, JWT_SECRET: secret })).status).toBe(503);
  const unavailable = { ...env(), SESSIONS: { async get<T>(): Promise<T | null> { throw new Error('KV unavailable'); }, async put() {} } };
  expect((await app.request(`${origin}/api/auth/me`, { headers }, unavailable)).status).toBe(503);
  const payload = decode(token).payload; await kv.delete(`session:${payload.sub}:${payload.session_version}`);
  expect((await app.request(`${origin}/api/auth/me`, { headers }, env())).status).toBe(401);
});
it('keeps the newer session usable when an older KV write finishes last', async () => {
  await seed('client@example.com', 'client', true);
  let release!: () => void; let reached!: () => void;
  const entered = new Promise<void>(resolve => { reached = resolve; });
  const resume = new Promise<void>(resolve => { release = resolve; });
  let writes = 0;
  const delayed = { ...env(), SESSIONS: {
    async get<T>(key: string, type: 'json'): Promise<T | null> { return await kv.get(key, type) as T | null; },
    async put(key: string, value: string, options: { expirationTtl: number }) { if (++writes === 1) { reached(); await resume; } await kv.put(key, value, options); }
  } };
  const login = () => app.request(`${origin}/api/login`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'client@example.com', password: 'original password' }) }, delayed);
  const older = login(); await entered; const newer = await login(); release();
  const oldResponse = await older; expect(oldResponse.status).toBe(200); expect(newer.status).toBe(200);
  const oldToken = (await oldResponse.json() as { token: string }).token;
  const newToken = (await newer.json() as { token: string }).token;
  const me = (token: string) => app.request(`${origin}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } }, env());
  expect((await me(oldToken)).status).toBe(401); expect((await me(newToken)).status).toBe(200);
});
it('runs recovery through the default Cloudflare binding and consumes the emailed code once', async () => {
  app = createApp(); await seed('client@example.test', 'client', true);
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>().mockResolvedValue({ messageId: 'local-only' });
  const bindingEnv = { ...env(), MAIL_QUEUE: { send: (job: unknown) => deliverMail({ ...env(), EMAIL: { send }, EMAIL_FROM: 'noreply@example.test' }, job) } };
  const postEmail = (path: string, data: object) => app.request(`${origin}/api/${path}`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data) }, bindingEnv);
  const response = await postEmail('auth/password/forgot', { email: 'client@example.test' });
  expect(response.status).toBe(200); const challenge = await response.json() as { challengeId: string };
  expect(send).toHaveBeenCalledOnce(); const message = send.mock.calls[0][0] as EmailMessageBuilder;
  const code = message.text!.match(/code is (\d{6})/)![1];
  expect(message.to).toBe('client@example.test'); expect(Object.keys(challenge)).toEqual(['challengeId']);
  const verified = await postEmail('auth/password/verify', { challengeId: challenge.challengeId, code }); expect(verified.status).toBe(200);
  expect((await postEmail('auth/password/verify', { challengeId: challenge.challengeId, code })).status).toBe(400);
  const authorization = await verified.json() as { resetToken: string };
  expect((await postEmail('auth/password/reset', { resetToken: authorization.resetToken, password: 'replacement password' })).status).toBe(200);
  expect((await postEmail('login', { email: 'client@example.test', password: 'replacement password' })).status).toBe(200);
});
it('invalidates challenges and hides queue submission errors', async () => {
  app = createApp(); await seed('client@example.test', 'client', true);
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>().mockRejectedValue(new Error('E_SENDER_DOMAIN_NOT_AVAILABLE private provider detail'));
  const response = await app.request(`${origin}/api/auth/password/forgot`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'client@example.test' }) }, { ...env(), MAIL_QUEUE: { send } });
  expect(response.status).toBe(503); expect(await response.json()).toEqual({ message: 'Unable to send the verification code. Please try again later.' });
  expect(await db.prepare('SELECT COUNT(*) AS count FROM challenges WHERE consumed=0').first('count')).toBe(0);
});
it('sends a fresh Cloudflare code on resend and rejects the previous challenge', async () => {
  app = createApp(); await seed('client@example.test', 'client', true);
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>().mockResolvedValue({ messageId: 'local-only' });
  const bindingEnv = { ...env(), MAIL_QUEUE: { send: (job: unknown) => deliverMail({ ...env(), EMAIL: { send }, EMAIL_FROM: 'noreply@example.test' }, job) } };
  const recover = () => app.request(`${origin}/api/auth/password/forgot`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'client@example.test' }) }, bindingEnv);
  const first = await (await recover()).json() as { challengeId: string };
  const firstCode = (send.mock.calls[0][0] as EmailMessageBuilder).text!.match(/code is (\d{6})/)![1];
  await db.prepare('UPDATE rate_limits SET window_start=window_start-61').run();
  const secondResponse = await recover(); expect(secondResponse.status).toBe(200); const second = await secondResponse.json() as { challengeId: string };
  expect(second.challengeId).not.toBe(first.challengeId); expect(send).toHaveBeenCalledTimes(2);
  expect((await post('auth/password/verify', { challengeId: first.challengeId, code: firstCode })).status).toBe(400);
  const secondCode = (send.mock.calls[1][0] as EmailMessageBuilder).text!.match(/code is (\d{6})/)![1];
  expect((await post('auth/password/verify', { challengeId: second.challengeId, code: secondCode })).status).toBe(200);
});
it('cleans expired auth data without deleting an unexpired reset authorization', async () => {
  const { cleanupAuthData } = await import('../src/workflows/maintenance');
  await seed('client@example.test', 'client', true); const account = await db.prepare('SELECT id FROM accounts').first<{ id: string }>();
  const time = Math.floor(Date.now()/1000);
  await db.prepare('INSERT INTO challenges(id,account_id,code_hash,expires_at,reset_expires_at) VALUES(?,?,?,?,?)').bind('still-resettable', account!.id, 'hash', time-1, time+600).run();
  await db.prepare('INSERT INTO challenges(id,account_id,code_hash,expires_at) VALUES(?,?,?,?)').bind('expired', account!.id, 'hash', time-1).run();
  await db.prepare('INSERT INTO rate_limits(key,window_start,count) VALUES(?,?,1),(?,?,1)').bind('old', time-86401, 'current', time).run();
  await cleanupAuthData(db, time);
  expect(await db.prepare('SELECT id FROM challenges').first('id')).toBe('still-resettable');
  expect(await db.prepare('SELECT key FROM rate_limits').first('key')).toBe('current');
});
it('requires mailbox verification before creating a domain administrator', async () => {
  const email='owner@ethosailsolutions.org';
  expect(await(await post('auth/signup/check',{email})).json()).toEqual({outcome:'admin_verification_required'});
  const details={email,fullName:'Verified Admin',mobile:'+15555550123',password:'original password'};
  expect((await post('auth/signup',details)).status).toBe(403);
  const started=await post('auth/signup/admin/start',{email});expect(started.status).toBe(200);const {challengeId}=await started.json() as {challengeId:string};
  expect(await db.prepare('SELECT COUNT(*) FROM accounts').first('COUNT(*)')).toBe(0);expect(delivered[0].email).toBe(email);
  expect((await post('auth/signup/admin/verify',{challengeId,code:'invalid'})).status).toBe(400);
  const verified=await post('auth/signup/admin/verify',{challengeId,code:delivered[0].code});expect(verified.status).toBe(200);const {signupToken}=await verified.json() as {signupToken:string};
  expect((await post('auth/password/reset',{resetToken:signupToken,password:'replacement password'})).status).toBe(403);
  expect((await post('auth/signup',{...details,email:'someone-else@ethosailsolutions.org',signupToken})).status).toBe(403);
  const completed=await Promise.all([post('auth/signup',{...details,signupToken}),post('auth/signup',{...details,signupToken})]);expect(completed.map(r=>r.status).sort()).toEqual([200,409]);
  expect(await db.prepare('SELECT role,state FROM accounts WHERE email=?').bind(email).first()).toEqual({role:'admin',state:'active'});
  const response=await post('login',{email,password:'original password'});expect(response.status).toBe(200);expect((await response.json() as {role:string}).role).toBe('admin');
});
it('rejects admin enrollment for lookalike domains and invalidates failed delivery',async()=>{
  for(const email of ['client@example.com','owner@ethosailsolutions.org.evil.test','owner@sub.ethosailsolutions.org'])expect((await post('auth/signup/admin/start',{email})).status).toBe(403);
  app=createApp({async sendCode(){throw new Error('failure');}});
  expect((await post('auth/signup/admin/start',{email:'owner@ethosailsolutions.org'})).status).toBe(503);
  expect(await db.prepare('SELECT COUNT(*) FROM admin_enrollments WHERE consumed=0').first('COUNT(*)')).toBe(0);
});

it.each(['admin', 'client'])('guards %s HTML and scripts with the login cookie', async role => {
  const email = role + '@example.com';
  await seed(email, role, true);
  const response = await post('auth/login', { email, password: 'original password' });
  const cookie = response.headers.get('set-cookie')!;
  expect(cookie).toContain('HttpOnly');
  const get = (path: string, signedIn = true) => app.request(origin + path,
    { headers: signedIn ? { Cookie: cookie.split(';')[0] } : {} },
    { ...env(), ASSETS: { fetch: async (req: Request) => new Response(new URL(req.url).pathname) } });
  const other = role === 'admin' ? 'client' : 'admin';
  for (const suffix of ['', '/assets/main.js']) {
    expect((await get('/' + role + suffix, false)).status).toBe(401);
    expect((await get('/' + other + suffix)).status).toBe(403);
    expect(await (await get('/' + role + suffix)).text()).toBe('/' + role + (suffix || '/index.html'));
  }
  await post('auth/logout', {}, (await response.json() as {token:string}).token);
  expect((await get('/' + role)).status).toBe(401);
});

async function clientGrant(){
  const email='client@example.com';
  const {challengeId}=await(await post('auth/signup/email/start',{email})).json() as {challengeId:string};
  return (await(await post('auth/signup/email/verify',{challengeId,code:delivered[0].code})).json() as {signupToken:string}).signupToken;
}
it('requires proof of the pending client mailbox',async()=>{
  const email='client@example.com';
  expect((await post('auth/signup/email/start',{email})).status).toBe(403);
  await seed(email);
  const details={email,fullName:'A Person',mobile:'+15555550123',password:'original password'};
  expect((await post('auth/signup',details)).status).toBe(403);
  const signupToken=await clientGrant();
  await seed('other@example.com');
  expect((await post('auth/signup',{...details,email:'other@example.com',signupToken})).status).toBe(403);
});

it('rejects malformed signup phone numbers before consuming verification', async () => {
  for (const mobile of ['-------', '123456', '1234567890123456', '123abc4567', '123)4567']) {
    const result = await post('auth/signup', {
      email: 'client@example.com', fullName: 'Test User', mobile, password: 'original password',
    });
    expect(result.status).toBe(400);
  }
});

it('asks for a reset on a legacy bcrypt hash, and the reset restores login', async () => {
  await seed('client@example.com', 'client', true);
  await db.prepare('UPDATE accounts SET password_hash=?').bind('$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW').run();
  const response = await post('auth/login', { email: 'client@example.com', password: 'original password' });
  expect(response.status).toBe(403);
  expect((await response.json() as { message: string }).message).toContain('reset');
  const { challengeId } = await (await post('auth/password/forgot', { email: 'client@example.com' })).json() as { challengeId: string };
  const { resetToken } = await (await post('auth/password/verify', { challengeId, code: delivered[0].code })).json() as { resetToken: string };
  expect((await post('auth/password/reset', { resetToken, password: 'replacement password' })).status).toBe(200);
  expect((await post('auth/login', { email: 'client@example.com', password: 'replacement password' })).status).toBe(200);
});

it('upgrades a pending account to administrator on verified admin signup', async () => {
  const email = 'owner@ethosailsolutions.org';
  await seed(email);
  const { challengeId } = await (await post('auth/signup/admin/start', { email })).json() as { challengeId: string };
  const { signupToken } = await (await post('auth/signup/admin/verify', { challengeId, code: delivered[0].code })).json() as { signupToken: string };
  expect((await post('auth/signup', { email, fullName: 'Promoted', mobile: '+15555550123', password: 'original password', signupToken })).status).toBe(200);
  expect(await db.prepare('SELECT role,state,full_name,version FROM accounts').first()).toEqual({ role: 'admin', state: 'active', full_name: 'Promoted', version: 1 });
  expect(await db.prepare('SELECT COUNT(*) FROM admin_enrollments WHERE consumed=0').first('COUNT(*)')).toBe(0);
});

it('sends a new admin-domain login to sign up, but not unknown outside addresses', async () => {
  const attempt = (email: string) => post('login', { email, password: 'anything at all' });
  const admin = await attempt('new@ethosailsolutions.org');
  expect(admin.status).toBe(403);
  expect(await admin.json()).toMatchObject({ signup: true });
  const outsider = await attempt('new@example.com');
  expect(outsider.status).toBe(401);
  expect(await outsider.json()).not.toHaveProperty('signup');
});

async function adminSession() {
  await seed('admin@example.com', 'admin', true);
  return login('admin@example.com');
}
const listClients = async (token: string) => (await (await app.request(`${origin}/api/admin/clients`, { headers: { Authorization: `Bearer ${token}` } }, env())).json() as { clients: Record<string, unknown>[] }).clients;

it('records a registration, invites the client and confirms to the admin', async () => {
  const admin = await adminSession();
  const response = await post('admin/clients', { email: 'New@example.com' }, admin);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ invited: true });
  expect(queued).toEqual([
    expect.objectContaining({ type: 'notification', to: 'new@example.com', text: expect.stringContaining(`${origin}/signup`) }),
    expect.objectContaining({ type: 'notification', to: 'admin@example.com', text: expect.stringContaining('new@example.com') }),
  ]);
  expect(await listClients(admin)).toEqual([{ email: 'new@example.com', name: null, state: 'pending', registeredBy: 'admin@example.com', registeredAt: expect.any(Number), inviteStatus: 'queued' }]);
});

it('keeps the client when the invitation cannot be queued, and resends it', async () => {
  const admin = await adminSession();
  failQueue = true;
  const response = await post('admin/clients', { email: 'new@example.com' }, admin);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ invited: false });
  expect((await listClients(admin))[0]).toMatchObject({ inviteStatus: 'failed', state: 'pending' });
  failQueue = false;
  expect(await (await post('admin/clients/resend', { email: 'new@example.com' }, admin)).json()).toEqual({ invited: true });
  expect((await listClients(admin))[0]).toMatchObject({ inviteStatus: 'queued' });
  expect(queued).toHaveLength(2);
});

it('limits the client list and resending to administrators and pending clients', async () => {
  const admin = await adminSession();
  await seed('client@example.com', 'client', true);
  const client = await login('client@example.com');
  expect((await app.request(`${origin}/api/admin/clients`, { headers: { Authorization: `Bearer ${client}` } }, env())).status).toBe(403);
  expect((await post('admin/clients/resend', { email: 'client@example.com' }, client)).status).toBe(403);
  expect((await post('admin/clients/resend', { email: 'client@example.com' }, admin)).status).toBe(404);
  expect(queued).toEqual([]);
});

it('refuses to register an admin-domain address as a client', async () => {
  await seed('admin@example.com', 'admin', true);
  const admin = await login('admin@example.com');
  expect((await post('admin/clients', { email: 'staff@ethosailsolutions.org' }, admin)).status).toBe(400);
  expect(queued).toEqual([]);
});
