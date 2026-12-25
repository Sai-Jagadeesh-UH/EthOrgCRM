import { bindings, defineConfig, triggers } from 'cf/config';
const liveEmail = process.env.ETHORG_EMAIL_REMOTE === '1';
const testRecipient = process.env.ETHORG_EMAIL_TEST_TO;
if (liveEmail && !testRecipient) throw new Error('Set ETHORG_EMAIL_TEST_TO to an inbox you control for live local email testing.');
// Production IDs apply only to production builds (`vite build`). Every other mode keeps the
// placeholder IDs, which key the local D1 and KV data.
export default defineConfig(({ mode }) => {
  const live = mode === 'production';
  return {
  worker: {
    name: 'ethorg-access',
    domains: live ? ['crm.ethorg.com'] : [],
    workersDev: false,
    limits: { cpuMs: 1000 },
    triggers: [triggers.queue({ name: 'ethorg-mail', maxBatchSize: 5, maxBatchTimeout: 1, maxRetries: 5, deadLetterQueue: 'ethorg-mail-failed' }), triggers.scheduled({ schedule: '0 * * * *' })],
    entrypoint: './src/api/worker.ts',
    compatibilityDate: '2026-12-10',
    env: { MAIL_QUEUE: bindings.queue({ name: 'ethorg-mail' }), ASSETS: bindings.assets(), DB: bindings.d1(live ? { name: 'ethorg-access-production', id: '795e0d34-4b34-4903-88a9-2f39ccc3bc1d' } : { name: 'ethorgcrm-local', id: '00000000-0000-4000-8000-000000000001' }), SESSIONS: bindings.kv({ id: live ? 'c10b15beaf544d39870d341adeedc255' : '00000000000000000000000000000001' }), JWT_SECRET: bindings.secret(), EMAIL: liveEmail ? bindings.sendEmail({ allowedSenderAddresses: ['welcome@crm.ethorg.com'], allowedDestinationAddresses: [testRecipient!], dev: { remote: true } }) : bindings.sendEmail({ allowedSenderAddresses: ['welcome@crm.ethorg.com'], dev: { remote: false } }), EMAIL_FROM: bindings.text('welcome@crm.ethorg.com') },
    assets: { htmlHandling: 'none', notFoundHandling: 'none', runWorkerFirst: true },
    observability: { enabled: true, traces: { enabled: true } },
  },
  };
});
