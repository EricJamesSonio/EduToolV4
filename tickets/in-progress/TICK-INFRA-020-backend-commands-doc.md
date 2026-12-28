# TICK-INFRA-020 — Document backend developer commands

Status: blocked
Priority: low
Created: 2026-12-28
Created by: agent
Assigned to: Copilot CLI
Started: 2026-12-28
Worktree: ../EduToolV4-worktrees/TICK-INFRA-020
Branch: agent/TICK-INFRA-020-backend-commands-doc

## Problem

Backend setup and command instructions are incomplete or stale and do not
reflect the pnpm-based workflow, environment wrapper, or current Prisma
migration setup.

## Goal

1. Add `backend/COMMANDS.md` with verified PowerShell-first setup and command
   reference.
2. Document every package script accurately and distinguish local and
   production targets without exposing environment values.
3. Explain pnpm build-script approvals, Prisma CLI environment requirements,
   and the migration-based schema workflow.

## Relevant Areas

- backend/package.json
- backend/scripts/with-env.js
- backend/pnpm-workspace.yaml
- backend/prisma/schema.prisma
- backend/prisma/migrations/
- backend/.env.example
- backend/.env.local (variable names only)
- backend/README.md
- backend/prisma/commands.md

## Acceptance Criteria

- [ ] `backend/COMMANDS.md` documents the actual scripts and setup steps.
- [ ] Every command shown uses pnpm where applicable; no secrets or values
  from environment files are included.
- [ ] Prerequisites, local database creation, environment selection, and
  Prisma migration instructions match repository configuration.

## Confidence

- Score: 98/100 (Requirement clarity 25, Codebase verification 25,
  Architecture fit 20, Edge cases 14, Blast radius 14).
- Gaps: package.json does not pin Node or pnpm; Node 20 is verified from CI,
  and pnpm 10 is the requested developer version.

## Tests

- Targeted: documentation/source cross-check; not applicable
- Full suite: not run (documentation-only)
- Development integration: not run

## Blocker

The pnpm migration and requested workspace settings exist only in three
local-only commits on `main`; `origin/development` does not contain them.
The required feature workflow starts from `development`, so writing
documentation there would describe the old npm setup instead of the
requested pnpm setup. Waiting for the migration to land in `development`.

## Activity Log

2026-12-28 — Claimed after fetching and refreshing ticket-state. Read
backend package scripts, env wrapper, workspace config, Prisma schema and
migrations, environment variable names, README, and existing command notes.
Confidence: 98/100 (Requirement clarity 25, Codebase verification 25,
Architecture fit 20, Edge cases 14, Blast radius 14). Node 20 comes from
CI; pnpm 10 is specified by the task; the package manifest does not pin
either.
2026-12-28 — Blocked before implementation: the latest development base
does not include the local-only pnpm migration currently present on main.

## Commits

(none yet)

## Notes

The backend README is empty. `with-env.js` accepts `local` and `prod` as
positional targets; it does not read a `TARGET` variable from `.env.local`.
