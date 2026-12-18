# TICK-INFRA-019 — Dev compile latency: fast compilers + persistent cache

Status: ready-for-review
Priority: medium
Created: 2026-12-18
Created by: agent
Assigned to: agent
Started: 2026-12-18
Worktree: ../EduToolV4-worktrees/TICK-INFRA-019-dev-fast-compilers-caching
Branch: agent/TICK-INFRA-019-dev-fast-compilers-caching

## Problem

Developer reports slow dev compilation (cold start, rebuild, watch) in the
Next.js frontend and NestJS backend.

Audit found most fast paths were already in place: Next 16.2.1 (Turbopack is
the default when no bundler flag is passed; no `--webpack`, no custom
`webpack()` in `next.config.ts`), and Nest SWC builder already enabled
(`@swc/cli`/`@swc/core` installed, `.swcrc` with decorators/metadata).
Missing pieces: persistent Turbopack filesystem cache for builds was off, and
Nest `typeCheck` was not set.

## Goal

1. Enable Turbopack filesystem cache for dev and build (`next.config.ts`).
2. Enable SWC builder type-checking in `nest-cli.json` without blocking watch
   startup.
3. Verify builds and dev servers boot; record timings.

## Relevant Areas

- frontend/next.config.ts
- backend/nest-cli.json
- backend/tsconfig.json, backend/.swcrc (read-only compatibility check)

## Acceptance Criteria

- [x] `turbopackFileSystemCacheForDev` and `turbopackFileSystemCacheForBuild` set true
- [x] `nest-cli.json` `compilerOptions.typeCheck: true` with `builder: swc`
- [x] Frontend `next build` exits 0
- [x] Backend `nest build` exits 0 (0 type issues)
- [x] Frontend dev server ready and serves `/login`
- [x] Backend dev server boots to `Nest application successfully started`
- [x] Watch-mode incremental compile verified (SWC ~24.6ms; type check async)

## Confidence

- Score: 92/100. Config-only changes; versions and flags verified directly in
  installed Next/Nest sources. Verification ran in the main checkout before the
  identical diff was moved to the ticket worktree. Residual gap: no browser
  click-through hot-reload check beyond server readiness/request timing.

## Tests

- Targeted:
  - Frontend `npm run build` exit 0; warm compile 14.1s (cold 110s).
  - Backend `npm run build` exit 0; TSC 0 issues; SWC 680 files 23ms.
- Dev:
  - Frontend ready 567–747ms; first `/login` cold 30.8s, cached 985ms.
  - Backend cold start 26.8–31.7s; watch restart ~13.5s dominated by Nest
    shutdown/bootstrap (SWC incremental 24.6ms).
- Full suite: not run (config-only; existing suites unaffected).

## Blocker

None. Note: `nest build` with `typeCheck: true` is slow (~287s full tsc);
watch mode runs the type checker asynchronously in a forked process.

## Activity Log

2026-12-18 — Claimed INFRA counter 18 -> 19. Applied and verified config diff
in main checkout, then moved to worktree.
2026-12-18 — Diagnostic: `next build` failed on a stale generated
`frontend/.next/dev/types/validator.ts`; removed `.next/dev` only, rebuild green.
2026-12-18 — Committed 0e1dd600 in worktree, pushed branch. Ticket moved to ready-for-review.

## Commits

- 0e1dd600 — perf(infra): enable Turbopack fs cache and Nest SWC typeCheck
- Branch: agent/TICK-INFRA-019-dev-fast-compilers-caching (from origin/development c800b015, pushed)

## Notes

Pre-existing project state: Next 16 default Turbopack and Nest SWC were already
configured; no webpack customization, no predev wipe, React Compiler disabled.
