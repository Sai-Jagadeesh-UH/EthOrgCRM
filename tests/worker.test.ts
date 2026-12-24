import { describe, expect, it } from 'vitest';
import { app } from '../src/api/worker';
describe('Worker boundaries', () => {
  it('reports health without claiming authentication is ready', async () => {
    const response = await app.request('/api/health');
    expect(await response.json()).toEqual({ status: 'ok', authentication: 'not_configured', email: 'not_configured' });
  });
  it.each(['/api/auth/login', '/api/auth/signup', '/api/auth/password/reset', '/api/admin/clients'])('fails closed for %s', async (path) => {
    const response = await app.request(path, { method: 'POST' });
    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('does not report unknown API routes as successful', async () => {
    expect((await app.request('/api/unknown')).status).toBe(404);
  });
});
