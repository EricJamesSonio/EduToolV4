# TICK-INFRA-021 — Fix Keyv runtime constructor import

Status: completed
Priority: medium
Created: 2026-12-31
Created by: Copilot CLI
Assigned to: Copilot CLI
Started: 2026-12-31
Worktree: ../EduToolV4-worktrees/TICK-INFRA-021
Branch: agent/TICK-INFRA-021-keyv-cjs-import

## Problem

The NestJS cache module imports `Keyv` as a named export, but the resolved
`keyv@5.6.0` package export map provides its CommonJS entry as a default
export. SWC emits a CommonJS named-property lookup, causing startup to fail
with `TypeError: _keyv.Keyv is not a constructor`.

## Goal

1. Use the Keyv import form compatible with the resolved package and SWC
   CommonJS output.
2. Leave cache behavior, dependencies, and build configuration unchanged.
3. Verify compilation and startup/runtime construction when dependencies are
   available.

## Relevant Areas

- backend/src/core/cache/app-cache.module.ts
- backend/package.json and backend/package-lock.json
- backend/tsconfig.json and backend/.swcrc

## Acceptance Criteria

- [x] Keyv resolves as a constructor in the SWC/CommonJS runtime.
- [ ] Backend starts without the constructor TypeError; full listen check is
  environment-blocked by missing worktree `.env.local`/DB setup.
- [x] No unrelated dependency or frontend changes.

## Confidence

- Score: 96/100 (Requirement clarity 25, Codebase verification 24,
  Architecture fit 20, Edge cases 14, Blast radius 13).
- Gap: current node_modules cannot resolve Keyv, so the package runtime shape
  still needs verification from the exact locked package during validation.

## Tests

- Targeted: `pnpm exec jest src/core/cache/__TEST__/app-cache.service.spec.ts --runInBand` — 4/4 passed
- Full suite: not run
- Development integration: passed on development merge commit c6636c7b

## Completion\n\nMerged to `development` at `c6636c7b`; feature branch and worktree removed.\n\n## Blocker

None.

## Activity Log

2026-12-31 — Claimed after fetching ticket-state and confirming INFRA counter
20. Root cause evidence: module uses a named import; the package lock pins
keyv@5.6.0 and its package export metadata exposes the CommonJS entry via
`default`; tsconfig and SWC both emit CommonJS. User approved using the
current local development tip as the feature-worktree baseline because
origin/development does not contain this Keyv migration. Confidence:
96/100 (Requirement clarity 25, Codebase verification 24, Architecture fit
20, Edge cases 14, Blast radius 13). Residual uncertainty: Keyv is absent
from this checkout's node_modules, so validate against the exact locked
package before implementation is considered complete.
2026-12-31 — Changed `app-cache.module.ts` from a named `Keyv` import to the
default export compatible with Keyv 5.6.0 and SWC CJS output.
2026-12-31 — Verified with `pnpm list keyv`: keyv@5.6.0. Node CJS export
has `Keyv`, `default`, and `KeyvHooks`. Direct constructor and cache set/get
smoke test passed. Nest SWC build compiled 687 files.
2026-12-31 — Targeted AppCache unit spec passed 4/4 tests.
2026-12-31 — Full backend startup could not complete in this isolated
worktree: watch mode lacked `.env.local`; direct start passed compilation
but did not reach a listening port without the worktree-local env/DB setup.
Prisma generate succeeded. No Keyv constructor error recurred.

## Commits

- 5ee986e4fce1d3d4cf73d31114c43b3f52809d70

## Notes

This checkout has a backend npm lockfile and no root pnpm lockfile; preserve
the existing package manifest and lockfile rather than changing package
manager metadata for this import-only fix.
