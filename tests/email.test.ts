// @vitest-environment node
import { expect, it, vi } from 'vitest';
import type { EmailMessage, EmailMessageBuilder, EmailSendResult } from '@cloudflare/workers-types';
import { cloudflareMailer } from '../src/api/email';
import { deliverMail } from '../src/workflows/mail';
it('sends a password-reset code through Cloudflare with plain text and HTML', async () => {
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>().mockResolvedValue({ messageId: 'local-message' });
  const mailer = cloudflareMailer({ EMAIL: { send }, EMAIL_FROM: 'no-reply@example.test' });
  expect(mailer).not.toBeNull(); await mailer!.sendCode('client@example.test', '012345');
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ from: { email: 'no-reply@example.test', name: 'EthOrg' }, to: 'client@example.test', subject: 'Your EthOrg password reset code', text: expect.stringContaining('012345'), html: expect.stringContaining('012345') }));
  expect(send.mock.calls[0][0]).toMatchObject({ text: expect.stringContaining('10 minutes') });
});
it('stays unavailable without a binding or valid sender', () => {
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>();
  expect(cloudflareMailer({ EMAIL_FROM: 'no-reply@example.test' })).toBeNull();
  expect(cloudflareMailer({ EMAIL: { send } })).toBeNull();
  expect(cloudflareMailer({ EMAIL: { send }, EMAIL_FROM: 'bad\r\nBcc: other@example.test' })).toBeNull();
});
it('propagates Cloudflare send failures to the recovery handler', async () => {
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>().mockRejectedValue(new Error('E_DELIVERY_FAILED'));
  await expect(cloudflareMailer({ EMAIL: { send }, EMAIL_FROM: 'no-reply@example.test' })!.sendCode('client@example.test', '012345')).rejects.toThrow('E_DELIVERY_FAILED');
});
it('validates and trims queued notifications before sending', async () => {
  const send = vi.fn<(message: EmailMessage | EmailMessageBuilder) => Promise<EmailSendResult>>().mockResolvedValue({ messageId: 'local-message' });
  const env = { EMAIL: { send }, EMAIL_FROM: 'no-reply@example.test' };
  const job = { type: 'notification', to: 'client@example.test', subject: '  Hello  ', text: ' Body ' };
  await deliverMail(env, job);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Hello', text: 'Body' }));
  for (const bad of [{ subject: '   ' }, { subject: 'a\r\nBcc: x' }, { subject: 'a'.repeat(201) }, { text: 'a'.repeat(16001) }, { to: 'not-an-email' }, { type: 'other' }])
    await expect(deliverMail(env, { ...job, ...bad })).rejects.toThrow();
  expect(send).toHaveBeenCalledOnce();
});
