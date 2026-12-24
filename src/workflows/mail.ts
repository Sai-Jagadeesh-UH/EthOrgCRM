import type { MessageBatch } from '@cloudflare/workers-types';
import { and, eq, gt, lt } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import * as z from 'zod/v4-mini';
import type { Env } from '../api/sessions';
import { cloudflareMailer } from '../api/email';
import { digest, validEmail } from '../api/security';
import { accounts, admin_enrollments, challenges } from '../drizzle/schema';

const mail = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('verification'),
    purpose: z.enum(['password_reset', 'admin_signup', 'client_signup']),
    id: z.string().check(z.length(64)),
  }),
  z.object({
    type: z.literal('notification'),
    to: z.string().check(z.refine(validEmail)),
    subject: z.string().check(z.trim(), z.minLength(1), z.maxLength(200), z.regex(/^[^\r\n]+$/)),
    text: z.string().check(z.trim(), z.minLength(1), z.maxLength(16000)),
  }),
]);
export type MailJob = z.infer<typeof mail>;
type Bindings = Env['Bindings'];

export async function enqueueMail(env: Bindings, job: MailJob) {
  if (!env.MAIL_QUEUE) throw new Error('MAIL_QUEUE unavailable');
  await env.MAIL_QUEUE.send(mail.parse(job));
}

// Reproduce the same code on retries without putting a bearer code in the queue.
export async function challengeCode(secret: string, id: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode('ethorg:otp:v1:' + id));
  return String(new DataView(bytes).getUint32(0) % 1000000).padStart(6, '0');
}

export async function deliverMail(env: Bindings, body: unknown) {
  const job = mail.parse(body);
  const provider = cloudflareMailer(env);
  if (!provider) throw new Error('Email unavailable');
  if (job.type === 'notification') {
    await env.EMAIL!.send({
      from: { name: 'EthOrg', email: env.EMAIL_FROM!.trim() },
      to: job.to, subject: job.subject, text: job.text,
    });
    return;
  }
  if (!env.DB || !env.JWT_SECRET) throw new Error('Auth unavailable');
  const orm = drizzle(env.DB), time = Math.floor(Date.now()/1000);
  const usable = (t: typeof challenges | typeof admin_enrollments) =>
    and(eq(t.id, job.id), eq(t.verified, 0), eq(t.consumed, 0), lt(t.attempts, 5), gt(t.expires_at, time));
  const current = job.purpose === 'password_reset'
    ? await orm.select({ email: accounts.email, code_hash: challenges.code_hash }).from(challenges)
      .innerJoin(accounts, eq(accounts.id, challenges.account_id))
      .where(and(eq(accounts.state, 'active'), usable(challenges))).get()
    : await orm.select({ email: admin_enrollments.email, code_hash: admin_enrollments.code_hash }).from(admin_enrollments)
      .where(usable(admin_enrollments)).get();
  if (!current) return;
  const code = await challengeCode(env.JWT_SECRET, job.id);
  if (current.code_hash !== await digest(job.id + ':' + code)) throw new Error('Challenge mismatch');
  await provider.sendCode(current.email, code, job.purpose);
}

export async function consumeMail(batch: MessageBatch<unknown>, env: Bindings) {
  await Promise.all(batch.messages.map(async message => {
    try {
      await deliverMail(env, message.body);
      message.ack();
    } catch {
      console.error('Mail job failed', { id: message.id, attempt: message.attempts });
      message.retry({ delaySeconds: Math.min(60, 5 * 2 ** (message.attempts - 1)) });
    }
  }));
}
