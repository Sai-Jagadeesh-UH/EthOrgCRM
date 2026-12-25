import { hc } from 'hono/client';
import type { AppType } from '../api/worker';

export interface Identity { name: string; email: string; role: 'admin' | 'client'; }
const tokenKey = 'ethorg_token';
export const saveToken = (token: string) => sessionStorage.setItem(tokenKey, token);
export const clearToken = () => sessionStorage.removeItem(tokenKey);

async function send(input: RequestInfo | URL, init?: RequestInit) {
  const path = new URL(String(input), location.origin).pathname;
  const protectedCall = path === '/api/auth/me' || path === '/api/auth/logout' || path.startsWith('/api/admin/');
  const token = protectedCall ? sessionStorage.getItem(tokenKey) : null;
  let response: Response;
  try {
    response = await fetch(input, {
      ...init, credentials: 'same-origin',
      headers: { ...Object.fromEntries(new Headers(init?.headers)), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch { throw new Error('Unable to connect. Please try again.'); }
  if (response.status === 401 && protectedCall && sessionStorage.getItem(tokenKey) === token) { clearToken(); window.dispatchEvent(new Event('ethorg:session-ended')); }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw Object.assign(new Error(data.message || 'Something went wrong. Please try again.'), { signup: data.signup === true });
  }
  return response;
}
export const api = hc<AppType>('/', { fetch: send }).api;

// send() throws on error statuses, so the { message } response shapes never reach callers.
type Success<R extends { json(): Promise<unknown> }> = Exclude<Awaited<ReturnType<R['json']>>, { message: string }>;
export async function data<R extends { json(): Promise<unknown> }>(call: Promise<R>): Promise<Success<R>> {
  return (await call).json().catch(() => ({})) as Promise<Success<R>>;
}
