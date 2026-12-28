# Backend Commands

Run these commands from the `backend/` directory. Install dependencies first:

```sh
pnpm install
```

## Environment

Local commands that use the environment runner require `.env.local`
with a `DATABASE_URL` pointing to a local PostgreSQL instance. The runner loads
that file and rejects a non-local database host for local-target commands.
Production database commands load `.env` and require confirmation of
the database name. Keep both files private and out of version control.

Check the selected local database and Node.js version:

```sh
pnpm run env:which
```

## Development and checks

```sh
pnpm run dev
pnpm run start:debug
pnpm run build
pnpm run lint
pnpm run test
pnpm run test:e2e
pnpm run test:tz-invariant
pnpm run test:watch
pnpm run test:cov
```

`lint` runs ESLint with automatic fixes. `test` runs the unit and end-to-end
Jest suites. `test:tz-invariant` runs the timezone-sensitive test set in the
current timezone.

## Prisma and database

The Prisma commands use the environment runner to load the selected env file.
Local database operations verify that `DATABASE_URL` points to localhost;
operations that may change data ask for confirmation.

```sh
pnpm run db:generate
pnpm run migrate:new
pnpm run migrate
pnpm run migrate:status
```

`migrate:new` creates a local development migration. `migrate` applies pending
migrations to the local database, and `migrate:status` checks its migration
state. `db:generate` regenerates the Prisma client without applying migrations.

Production migration commands use `.env` and require interactive
database-name confirmation. Review the target carefully before running either:

```sh
pnpm run migrate:status:prod
pnpm run migrate:prod
```

## Local seed and maintenance scripts

These scripts target the local database. Review their effects before running
them; the local host check does not replace a backup.

```sh
pnpm run seed:platform
pnpm run seed:domain
pnpm run seed:bscs
pnpm run seed:bscs:extended
pnpm run test:play
pnpm run check:orphans
pnpm run check:class-duplicates
pnpm run check:catb-midnight
pnpm run check:attendance-drift
```

`db:reset` deletes and recreates the local database. Use it only when the
local database can be discarded:

```sh
pnpm run db:reset
```

Do not run production seed or reset scripts without explicit authorization.
