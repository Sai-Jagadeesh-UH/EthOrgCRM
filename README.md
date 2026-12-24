# EthORGCRM

Use Node 26 and npm from this directory. For a fresh checkout run

```sh
npm ci
npm run setup:local
npm run db:migrate
npm run dev
```

Open /login on the printed origin. Setup preserves an existing .dev.vars. Local email is simulated by default. D1 and KV IDs are placeholders. Provision separate bindings and JWT_SECRET and review email settings before any deployment.

## Source layout

- src/api/worker.ts runs Hono and LoginCF account, verification, password and session flows. The Worker runs before assets. The HttpOnly portal cookie lets Hono verify the session and role for HTML and chunks under /admin and /client.
- src/web holds the public sign-in app. src/web/admin and src/web/client are independent Vite entry points. src/web/portal contains shared UI2 pages with hash navigation and sample data. Treat browser navigation as presentation only. Authorize every future data endpoint in Hono.
- src/workflows/maintenance.ts handles hourly cleanup.
- packages/shared/src/import-rows.ts describes UI1 source rows. No UI1 runtime or record import is included. The inherited cf schemas are reference types. Use LoginCF migrations and policy for current accounts.

Run npm run build:admin or npm run build:client after editing that portal and reload the page. Both build automatically before dev and build. Run npm test and npm run build before review. Run npm run preview to check the built Worker.

The cf scaffold is adapted to a single Worker. Storage, WebSockets and notification services are not mounted. Revisit TanStack Query when CRM pages share live requests or need cache invalidation.

## Database migrations

D1 applies `migrations/*.sql` in name order (`npm run db:migrate`). To change the schema, edit `src/drizzle/schema.ts`, run `npm run db:generate`, review the SQL, then run `npm test` and `npm run db:migrate`. The `_baseline` migration is intentionally a no-op.
