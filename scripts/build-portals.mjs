import { build } from 'vite';
import { resolve } from 'node:path';

for (const role of ['client', 'admin']) {
  if (process.argv[2] && process.argv[2] !== role) continue;
  await build({
    configFile: false,
    root: resolve('src/web', role),
    base: '/' + role + '/',
    build: { outDir: resolve('public', role), emptyOutDir: true },
  });
}
