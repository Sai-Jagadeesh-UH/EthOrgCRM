import { beforeEach, expect, it, vi } from 'vitest';
import { request, saveToken, clearToken } from '../src/web/api';
beforeEach(() => { sessionStorage.clear(); vi.restoreAllMocks(); });
it('sends saved JWT in authorization headers on protected calls', async () => {
  saveToken('test.jwt.token'); const fetcher = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
  await request('auth/me'); expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer test.jwt.token' });
});
it('clears saved JWT on an unauthorized protected request', async () => {
  saveToken('test.jwt.token'); vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"message":"Session ended. Please log in again."}', { status: 401 }));
  await expect(request('auth/me')).rejects.toThrow('Session ended'); expect(sessionStorage.getItem('ethorg_token')).toBeNull();
});
it('clears the token explicitly on logout', () => { saveToken('test.jwt.token'); clearToken(); expect(sessionStorage.getItem('ethorg_token')).toBeNull(); });
it('does not clear a newer login when an older request returns 401', async () => {
  saveToken('old.jwt.token'); let complete!: (response: Response) => void;
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(resolve => { complete = resolve; }));
  const pending = request('auth/me'); saveToken('new.jwt.token'); complete(new Response('{}', { status: 401 }));
  await expect(pending).rejects.toThrow(); expect(sessionStorage.getItem('ethorg_token')).toBe('new.jwt.token');
});
it('sends same-origin Cloudflare clearance cookies alongside the bearer token',async()=>{
  saveToken('test.jwt.token');const fetcher=vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('{}'));
  await request('auth/me');expect(fetcher.mock.calls[0][1]?.credentials).toBe('same-origin');
});
