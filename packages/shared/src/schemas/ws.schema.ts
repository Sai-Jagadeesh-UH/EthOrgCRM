import { z } from 'zod'

/**
 * Messages the AlertHub Durable Object sends to connected clients.
 * Keep this payload light — it carries invalidation hints, not data.
 */
export const CacheInvalidateMessageSchema = z.object({
  kind: z.literal('CACHE_INVALIDATE'),
  /** TanStack Query keys to invalidate, serialized as string arrays. */
  queryKeys: z.array(z.array(z.string())),
})

export const AlertMessageSchema = z.object({
  kind: z.literal('ALERT'),
  title: z.string(),
  body: z.string().optional(),
  level: z.enum(['info', 'warning', 'error']).default('info'),
})

export const WsServerMessageSchema = z.discriminatedUnion('kind', [
  CacheInvalidateMessageSchema,
  AlertMessageSchema,
])
export type WsServerMessage = z.infer<typeof WsServerMessageSchema>
export type CacheInvalidateMessage = z.infer<typeof CacheInvalidateMessageSchema>
