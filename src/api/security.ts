import { compare, hash } from 'bcryptjs';
export { PASSWORD_MESSAGE } from '../../packages/shared/src/policy.ts';
export function validPassword(value: string) { return value.length >= 12 && value.length <= 64 && new TextEncoder().encode(value).length <= 72; }
export const hashPassword = (password: string) => hash(password, 12);
export const checkPassword = (password: string, encoded: string) => compare(password, encoded);
export function token() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join(''); }
export async function digest(value: string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join(''); }
export function canonicalEmail(value: string) { return value.trim().toLowerCase(); }
export function validEmail(value: string) { return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
