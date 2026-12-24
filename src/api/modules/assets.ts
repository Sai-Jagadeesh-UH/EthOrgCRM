import type { Hono, Context } from 'hono';
import { authenticate, type Env } from '../sessions';

async function asset(c: Context<Env>, path: string, cache = 'private, no-store') {
  if (!c.env?.ASSETS) return c.notFound();
  const response = await c.env.ASSETS.fetch(new Request(new URL(path, c.req.url)));
  const headers = new Headers(response.headers);
  if (response.ok) headers.set('Cache-Control', cache);
  return new Response(response.body, { status: response.status, headers });
}

export function mountAssets(app: Hono<Env>) {
  // Worker-first routing also intercepts Vite's development module requests.
  if (import.meta.env.DEV) {
    for (const path of ['/@vite/*', '/@react-refresh', '/@id/*', '/src/web/*', '/node_modules/.vite/*', '/node_modules/vite/dist/client/*', '/packages/shared/src/*'])
      app.get(path, c => asset(c, c.req.url));
  }
  for (const role of ['client', 'admin'] as const) {
    app.get('/' + role + '/*', authenticate, c => {
      if (c.get('account').role !== role) return c.text('Forbidden', 403);
      const path = c.req.path;
      if ([`/${role}`, `/${role}/`, `/${role}/index.html`].includes(path))
        return asset(c, `/${role}/index.html`);
      if (!/^\/(admin|client)\/assets\/[\w.-]+$/.test(path)) return c.notFound();
      return asset(c, path);
    });
  }
  // Unhashed filename, so cache for a week rather than forever.
  app.get('/fonts/inter-var-latin.woff2', c => asset(c, '/fonts/inter-var-latin.woff2', 'public, max-age=604800'));
  app.get('/assets/:file', c => /^[\w.-]+$/.test(c.req.param('file')) ?
    asset(c, '/assets/' + c.req.param('file')) : c.notFound());
  for (const path of ['/', '/index.html', '/login', '/signup', '/forgot-password', '/verify-code', '/reset-password'])
    app.get(path, c => asset(c, '/index.html'));
}
