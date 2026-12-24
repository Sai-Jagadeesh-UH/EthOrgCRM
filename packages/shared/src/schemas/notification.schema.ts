import { z } from 'zod'

/**
 * Discriminated union of every async email event published to the
 * notification queue. Adding a variant here forces a matching template
 * registration in apps/api/src/notifications/templates/index.ts (the
 * template registry is typed as Record<NotificationEvent['type'], ...>).
 *
 * eventId doubles as the KV idempotency key: publishers generate it with
 * nanoid() and the consumer dedupes on it, so queue retries never
 * double-send an email.
 */
export const AuthOtpEventSchema = z.object({
  type: z.literal('AUTH_OTP'),
  eventId: z.string(),
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/),
  purpose: z.enum(['login', 'password_reset']),
})

export const WelcomeEventSchema = z.object({
  type: z.literal('WELCOME'),
  eventId: z.string(),
  email: z.string().email(),
  username: z.string(),
})

export const AccountStatusEventSchema = z.object({
  type: z.literal('ACCOUNT_STATUS_CHANGED'),
  eventId: z.string(),
  email: z.string().email(),
  status: z.enum(['active', 'suspended']),
})

export const NotificationEventSchema = z.discriminatedUnion('type', [
  AuthOtpEventSchema,
  WelcomeEventSchema,
  AccountStatusEventSchema,
])
export type NotificationEvent = z.infer<typeof NotificationEventSchema>
export type AuthOtpEvent = z.infer<typeof AuthOtpEventSchema>
export type WelcomeEvent = z.infer<typeof WelcomeEventSchema>
export type AccountStatusEvent = z.infer<typeof AccountStatusEventSchema>
