// @vitest-environment node
import { readdir, readFile } from 'node:fs/promises';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { Miniflare } from 'miniflare';
import { expect, it } from 'vitest';
import * as schema from '../src/drizzle/schema';

// ponytail: compares columns and named indexes, not CHECK/UNIQUE/FK clauses.
it('drizzle schema matches migrations/', async () => {
  const mf = new Miniflare({ workers: [{ config: { name: 'schema-test', compatibilityDate: '2026-12-10', env: { DB: { type: 'd1', name: 'schema-test' } }, manifest: { mainModule: 'index.js', modulesRoot: process.cwd(), modules: { 'index.js': { type: 'esm', contents: 'export default {}' } } } } }] });
  try {
    const db = await mf.getD1Database('DB');
    const dir = new URL('../migrations/', import.meta.url);
    for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      const sql = (await readFile(new URL(file, dir), 'utf8')).replace(/^--.*$/gm, '');
      await db.exec(sql.replaceAll('\n', ' '));
    }
    for (const table of Object.values(schema)) {
      const { name, columns, indexes } = getTableConfig(table);
      const info = await db.prepare(`PRAGMA table_info(${name})`).all<{ name: string; type: string; notnull: number; pk: number }>();
      // SQLite reports TEXT PRIMARY KEY as nullable, so primary keys count as not-null.
      expect(info.results.map((c) => [c.name, c.type.toLowerCase(), Boolean(c.notnull || c.pk)]), name)
        .toEqual(columns.map((c) => [c.name, c.getSQLType(), c.notNull]));
      const found = await db.prepare(`SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL`).bind(name).all<{ name: string }>();
      expect(found.results.map((i) => i.name).sort(), name).toEqual(indexes.map((i) => i.config.name).filter((n) => !n.endsWith('_unique')).sort());
    }
  } finally {
    await mf.dispose();
  }
});
