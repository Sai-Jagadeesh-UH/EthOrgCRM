import { createMiddleware } from 'hono/factory';
import type { Env } from './sessions';

// Type-only: tells hc<AppType> what a route accepts. Handlers still validate the body at runtime.
export const json = <T extends object>() =>
  createMiddleware<Env, string, { in: { json: T }; out: {} }>((_c, next) => next());
