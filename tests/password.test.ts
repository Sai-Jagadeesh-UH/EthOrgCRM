// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, expect, it } from 'vitest';

// Runs password.ts inside workerd, so the real crypto.subtle.timingSafeEqual and iteration cap apply.
let mf: Miniflare;
beforeAll(async () => {
  const source = await readFile(new URL('../packages/shared/src/password.ts', import.meta.url), 'utf8');
  const contents = stripTypeScriptTypes(source) + `
    export default { async fetch(request) {
      const { password, stored } = await request.json();
      return Response.json(stored === undefined ? await hashPassword(password) : await verifyPassword(password, stored));
    } };`;
  mf = new Miniflare({ workers: [{ config: { name: 'password-test', compatibilityDate: '2026-12-10', manifest: { mainModule: 'index.js', modulesRoot: process.cwd(), modules: { 'index.js': { type: 'esm', contents } } } } }] });
});
afterAll(async () => { await mf?.dispose(); });

async function call<T>(password: string, stored?: string) {
  const response = await mf.dispatchFetch('http://test/', { method: 'POST', body: JSON.stringify({ password, stored }) });
  expect(response.status).toBe(200);
  return await response.json() as T;
}

it('hashes with a random salt and verifies only the right password', async () => {
  const stored = await call<string>('original password');
  expect(stored).toMatch(/^pbkdf2:100000:[0-9a-f]{32}:[0-9a-f]{64}$/);
  expect(await call<string>('original password')).not.toBe(stored);
  expect(await call<boolean>('original password', stored)).toBe(true);
  expect(await call<boolean>('wrong password', stored)).toBe(false);
});

it('rejects tampered, malformed and legacy hashes', async () => {
  const stored = await call<string>('original password');
  const flipped = stored.slice(0, -1) + (stored.endsWith('0') ? '1' : '0');
  for (const bad of [flipped, stored.slice(0, -2), stored.replace(':100000:', ':99999:'), stored.replace(':100000:', ':100001:'), '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW', ''])
    expect(await call<boolean>('original password', bad)).toBe(false);
});
