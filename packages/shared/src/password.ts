// PBKDF2 on native Web Crypto. 100k iterations is the most Cloudflare Workers allows.
// Stored format: pbkdf2:<iterations>:<salt hex>:<hash hex>
const ITERATIONS = 100_000;
const FORMAT = /^pbkdf2:(\d{1,6}):([0-9a-f]{32}):([0-9a-f]{64})$/;
const toHex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!, b => parseInt(b, 16));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2:${ITERATIONS}:${toHex(salt)}:${toHex(await derive(password, salt, ITERATIONS))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, count, salt, hash] = FORMAT.exec(stored) ?? [];
  const iterations = Number(count);
  if (!hash || iterations < 1 || iterations > ITERATIONS) return false;
  // timingSafeEqual is a workerd extension, missing from the DOM typings.
  const subtle = crypto.subtle as typeof crypto.subtle & { timingSafeEqual(a: ArrayBufferView, b: ArrayBufferView): boolean };
  return subtle.timingSafeEqual(await derive(password, fromHex(salt), iterations), fromHex(hash));
}
