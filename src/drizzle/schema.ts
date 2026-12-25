// Mirrors migrations/. tests/schema.test.ts fails if the two drift.
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  role: text('role', { enum: ['admin', 'client'] }).notNull(),
  state: text('state', { enum: ['pending', 'active'] }).notNull(),
  full_name: text('full_name'),
  mobile: text('mobile'),
  password_hash: text('password_hash'),
  version: integer('version').notNull().default(0),
}, () => [
  check('accounts_role_check', sql`role IN ('admin','client')`),
  check('accounts_state_check', sql`state IN ('pending','active')`),
  check('accounts_password_check', sql`state = 'pending' OR password_hash IS NOT NULL`),
]);

export const sessions = sqliteTable('sessions', {
  token_hash: text('token_hash').primaryKey(),
  account_id: text('account_id').notNull().references(() => accounts.id),
  account_version: integer('account_version').notNull(),
  expires_at: integer('expires_at').notNull(),
}, (t) => [index('sessions_account').on(t.account_id)]);

export const challenges = sqliteTable('challenges', {
  id: text('id').primaryKey(),
  account_id: text('account_id').notNull().references(() => accounts.id),
  code_hash: text('code_hash').notNull(),
  expires_at: integer('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  verified: integer('verified').notNull().default(0),
  reset_hash: text('reset_hash').unique(),
  reset_expires_at: integer('reset_expires_at'),
  consumed: integer('consumed').notNull().default(0),
}, (t) => [index('challenges_account').on(t.account_id)]);

export const rate_limits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  window_start: integer('window_start').notNull(),
  count: integer('count').notNull(),
});

export const admin_enrollments = sqliteTable('admin_enrollments', {
  id: text('id').primaryKey(),
  email: text('email').notNull(),
  code_hash: text('code_hash').notNull(),
  expires_at: integer('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  verified: integer('verified').notNull().default(0),
  token_hash: text('token_hash').unique(),
  consumed: integer('consumed').notNull().default(0),
}, (t) => [index('admin_enrollments_email').on(t.email)]);

// Who registered each client, and whether their invitation email reached the queue.
export const client_registrations = sqliteTable('client_registrations', {
  account_id: text('account_id').primaryKey().references(() => accounts.id),
  registered_by: text('registered_by').notNull(),
  registered_at: integer('registered_at').notNull(),
  invite_status: text('invite_status', { enum: ['queued', 'failed'] }).notNull(),
});
