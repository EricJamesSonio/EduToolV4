# EduToolV4 Cleanup Audit

The initial audit recorded the pre-cleanup state. After the user authorized the Quick Wins, the seven tracked files listed below were removed. Other working-tree changes are unrelated and were left untouched.

## Summary

Candidate counts describe the pre-cleanup audit snapshot and are counted by individual file or directory, not table row. Grouped docs/assets are counted individually.

| Category | Candidates |
|---|---:|
| Build/output artifacts | 9 |
| Backup/broken files | 2 |
| Stale documentation/planning | 16 |
| Unreferenced public image assets | 4 |
| Suspicious migration names (investigation only) | 6 |
| Docker config candidate | 1 |
| **Total candidates** | **38** |

| Confidence | Candidate count |
|---|---:|
| HIGH | 11 |
| MEDIUM | 14 |
| LOW | 13 |

Additional checks: 123 tracked `*.spec.ts` files were considered; excluding e2e/setup, no confirmed orphan specs were found after checking source imports and test purpose. There are 107 tracked Prisma migration SQL files, none empty or comments-only. No tracked files match the repository's effective `.gitignore` patterns. No truly empty directories or tracked `.gitkeep` files were found outside generated/vendor trees. No project-level `.idea`, `.DS_Store`, `Thumbs.db`, `.history`, `.sass-cache`, `.eslintcache`, `.prettiercache`, or `*.tsbuildinfo` candidates were found; the only observed swap file was inside `.git`.

## Findings

| Path | Category | Reason | Confidence | Suggested Action |
|------|----------|--------|------------|------------------|
| `backend\dist\`, `backend\node_modules\`, `frontend\.next\`, `frontend\node_modules\` | Build/Output Artifacts | Present generated/dependency directories. Backend and frontend ignore rules cover these paths; none of their contents are tracked. No generated Prisma client output is tracked. | HIGH | Safe to remove locally and regenerate as needed. No `git rm` needed because these are untracked/ignored. |
| `frontend\build.log`, `frontend\build2.log`, `frontend\build3.log`, `frontend\run-phase7b.log` | Build/Output Artifacts | Tracked runtime/build logs. No source imports, `require()` calls, or scripts depend on them. They are mentioned only as historical evidence in `.perf` docs; the current implementation plan says to delete or ignore stale logs. | HIGH | Removed from version control after the audit. Historical prose references remain. |
| `build-out.txt` | Build/Output Artifacts | Tracked zero-byte file; no references found. | HIGH | Removed from version control after the audit. |
| `backend\src\modules\class\class.service.ts.broken.bak` | Backup/Broken/Dead Files | Specifically requested for review. Contains a detached code fragment, is not a source module, and has zero repository references. | HIGH | Removed from version control after the audit. |
| `frontend\src\types\admin\class.types.ts.broken.bak` | Backup/Broken/Dead Files | Contains a detached interface fragment, is not a source module, and has zero repository references. | HIGH | Removed from version control after the audit. |
| `frontend\public\desktop-2.png`, `frontend\public\desktop-3.1.png`, `frontend\public\mobile-2.png`, `frontend\public\mobile-3.1.png` | Stale/Unused Assets | Zero repository references found. Nearby `desktop-3.png` and `mobile-3.png` are actively used by `HeroSection`; these four appear to be unused iterations. | MEDIUM | Check external URLs, embeds, and release/design usage before removing. |
| `.Build\academic-history\phase-0.md` through `phase-7.md` | Stale Documentation/Planning | Current code includes academic-history services and admin/student surfaces, plus educator teaching-history support; no references to these phase paths were found outside the planning folder. The files may be historical, but their acceptance criteria have not been audited line by line. | MEDIUM | Reconcile every phase's acceptance criteria with shipped code/tests, then archive or remove as a group. |
| `.Build\ci-rules\configure-mode\phase0.md`, `phase1.md`, `phase2.md`, `phase4.md`, `phase5.md`, `phase6.md` | Stale Documentation/Planning | School Profile/Configuration Mode code, tests, and frontend e2e phase modules exist. The phase docs still describe investigation/verification tasks, have no explicit completion markers, and have zero path references outside their planning folder. Phase 3 is not present. | LOW | Confirm the checklist and e2e coverage are complete; decide whether to mark complete, archive, or remove. |
| `PERF-WORK-SUMMARY.md` | Stale Documentation/Planning | `.perf\frontend\IMPLEMENTATION_PLAN.md` explicitly supersedes it. No code references found; its historical record may still be useful. | MEDIUM | Retain only if its implementation history is useful; otherwise archive/remove after preserving any needed evidence. |
| `REMAINING-PHASES-ANALYSIS.md` | Stale Documentation/Planning | `.perf\frontend\IMPLEMENTATION_PLAN.md` explicitly supersedes it. No code references found; its historic analysis may still be useful. | MEDIUM | Retain only if its analysis is useful; otherwise archive/remove after preserving any needed evidence. |
| `.perf\frontend\PHASE-00-BASELINE-AND-AUDIT.md` through `PHASE-06-VERIFY-AND-REGRESSION.md` | Stale Documentation/Planning | These phases are not safe removal candidates: `.perf\frontend\IMPLEMENTATION_PLAN.md` explicitly says they are retained as historical evidence and says not to delete them. | KEEP | Keep as historical evidence. |
| `backend\prisma\migrations\20260323114801_add\` | Suspicious Migration | Generic name, but `migration.sql` creates the `GradingScale` table. It is substantive, not a no-op. | LOW | Investigate naming/squash history only. Do not delete if applied; never remove based on its name. |
| `backend\prisma\migrations\20260323115553_add\` | Suspicious Migration | Generic name, but `migration.sql` creates the `Rubric` table. It is substantive, not a no-op. | LOW | Investigate naming/squash history only. Do not delete if applied; never remove based on its name. |
| `backend\prisma\migrations\20260324145741_add_grade_lock2\` | Suspicious Migration | Name looks like a duplicate, but `migration.sql` adds a `GradeLock` foreign key. | LOW | Verify relation to the preceding grade-lock migration and deployment history. Do not delete if applied. |
| `backend\prisma\migrations\20260324153521_added_fix\` | Suspicious Migration | Vague name, but `migration.sql` creates a unique index on `Grade`. | LOW | Confirm intended schema history; do not delete if applied. |
| `backend\prisma\migrations\20260516074654_init\` | Suspicious Migration | A second `init` name, but `migration.sql` creates `ProgramCalendar`; it is not an empty reset. | LOW | Verify naming/history only. Do not delete if applied. |
| `backend\prisma\migrations\20261130091602_added_new_stuff\` | Suspicious Migration | Non-descriptive name, but `migration.sql` adds two class-assignment request columns. | LOW | Verify intended schema history; do not delete if applied. |
| `.dockerignore` (repository root) | Config Duplication | Compose builds with `backend` and `frontend` contexts, each of which has its own `.dockerignore`; there is no root Dockerfile or root build context in checked-in configuration. Root `.dockerignore` has no explicit reference, but external build automation may use it. | LOW | Confirm no external build uses the repository root as context before removing. |

## Quick Wins

Applied after user authorization to these seven tracked files:

```powershell
git rm -- build-out.txt `
  frontend/build.log frontend/build2.log frontend/build3.log frontend/run-phase7b.log `
  backend/src/modules/class/class.service.ts.broken.bak `
  frontend/src/types/admin/class.types.ts.broken.bak
```

Generated directories are ignored/untracked and were not included in this `git rm` command.

## Needs Human Review

- **Academic-history phases:** The backend module, admin/student endpoints and UI, and educator teaching-history endpoint are present. Are all remaining acceptance criteria shipped, including those not obvious from the module directory? If yes, archive/remove `.Build\academic-history\phase-0.md`–`phase-7.md`.
- **Configuration Mode phases:** Code, unit tests, and e2e modules are present, but phase files still contain verification tasks. Have all of those checks passed and been recorded? If yes, mark complete or archive/remove the six existing phase docs.
- **Performance summaries:** The implementation plan supersedes `PERF-WORK-SUMMARY.md` and `REMAINING-PHASES-ANALYSIS.md`. Is their historical evidence still needed?
- **Numbered image variants:** Are the four zero-reference public images embedded by external consumers or release/design materials?
- **Root `.dockerignore`:** Does any external CI/deployment build use the repository root as Docker context?
- **Migrations:** Do not delete or rewrite any of the six named migrations without checking deployment/application history and following the repository's migration/squash process. All six contain substantive SQL.

## Do Not Remove

- `backend\src\commons\**\__TEST__\`, `backend\src\modules\**\__TEST__\`, and `backend\prisma\__TEST__\`: these contain actual tests, not scratch/debug-only specs. The apparent exact-name mismatches were not confirmed orphans:
  - `backend\prisma\__TEST__\perf-indexes-phase3.spec.ts` verifies migration/schema/index drift from files.
  - `backend\src\core\scheduler\__TEST__\sweep-boundaries.spec.ts` tests scheduler boundary behavior using existing repositories and date utilities.
  - `backend\src\modules\groupy\__TEST__\groupy-read-throttle.spec.ts` imports `GroupyService`.
  - `backend\src\modules\meeting\__TEST__\meeting-gateway-rate-limit.spec.ts` imports `MeetingGateway`.
  - `backend\src\modules\submission\__TEST__\phase1-native-upsert-concurrency.spec.ts` imports existing repositories.
- `frontend\e2e\admin-setup\phase-*.ts`: these are imported by `frontend\e2e\admin-setup-.spec.ts`, so they are live e2e test modules.
- `frontend\public\desktop-3.png` and `frontend\public\mobile-3.png`: both are used by `frontend\src\components\landing\HeroSection.tsx`.
- `.vscode\settings.json`: tracked shared editor formatting settings, not private workspace state.
- `.gitignore`, `backend\.gitignore`, `frontend\.gitignore`: each applies at its own scope; an audit of tracked files found zero currently ignored by these rules.
- `backend\.dockerignore` and `frontend\.dockerignore`: each matches its respective Compose build context. The root `.dockerignore` is the only config candidate.
- `AGENTS.md`, `.ai\INDEX.md`, and `.ai\shared\README.md`: complementary project instructions, local project index, and shared submodule documentation; not duplicates.
- Root, backend, and frontend `README.md` files: distinct scopes; no duplicate README/INDEX removal candidate identified.
- `.Tests\commands.md`, `.Tests\clear-cache.md`, `FOLLOW_UPS.md`, and `.Images\home\`: test references, project follow-ups, and image assets. `.Images\home\` contains six image files and is not empty.
- All 107 Prisma migrations: every tracked migration has a substantive `migration.sql`; none is empty or comments-only. Applied migration history must remain intact.
- Empty-directory scan: no empty directories or tracked `.gitkeep` placeholders were found outside generated/vendor trees.
- `.git\.COMMIT_EDITMSG.swp` was observed only inside Git's private metadata directory; it is not a tracked repository cleanup candidate.
