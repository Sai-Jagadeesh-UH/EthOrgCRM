import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/drizzle/schema.ts',
  out: './migrations',
  dialect: 'sqlite',
  // Timestamp names sort after the hand-written 0001_/0002_ files.
  migrations: { prefix: 'timestamp' },
});
