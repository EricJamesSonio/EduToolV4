# E2E test console: handoff

## Goal
- End-to-end tests for Relief-ED (EduToolV4) that drive the real frontend with Playwright.
- `npm run test:e2e:ui` (in `frontend`) opens a web console, not a terminal UI.
- The console runs the full flow or single steps, and keeps history, status, logs, screenshots and videos.
- Three suites: admin first, then educator, then student.

## Owner requirements
- No API or database shortcuts in tests. Every action goes through the UI.
- Keep roles strict: admin actions as admin, platform actions as platform owner.
- Browser runs full screen.
- Seeded test accounts are checked for, reused, and created only if missing.
- Student and educator counts are typed by the user.
- The console manages test accounts: list, reset, delete, and new test admin.
- The console matches the app theme (`frontend/src/styles/theme.css`).
- Backend (NestJS) and frontend (Next.js) are built and ready before tests start.

## Files (in `frontend`)
- `e2e-ui/server.mjs`: console server, app build and start, run history.
- `e2e-ui/index.html`: console page.
- `e2e-ui/admin.e2e.ts`: admin steps and account actions.
- `e2e-ui/state.ts`: account registry.
- `e2e-ui/reporter.ts`: writes `result.json` for each run.
- `e2e-ui/steps.json`: step ids and titles shown in the console.
- `playwright.flows.config.ts`: config used only by the console.
- `e2e-ui/.data/`: accounts and run history. Git ignored. Holds test passwords in plain text.

The older suite (`playwright.config.ts`, `e2e/`) is unchanged and still used by CI.
It creates data through the API in places, and its 2026 school year dates are now in the past.

## Steps
- A01 seed or reuse the test admin (`e2e.adminN@test.local`)
- A02 organization
- A03 email extension
- A04 school profile (Junior High School with default data)
- A05 school year
- A06 seed educators
- A07 seed students
- A08 grading scale
- R01 reset a test account, D01 delete or remove it

Each step skips work that already exists.

## Account removal
- Educator: deleted in the app (blocked by the app if it has linked records).
- Admin: no delete exists, so it is blocked and removed from the list.
- Student: no delete exists, so it is only removed from the list.

## Status
- The console opens and lists the steps.
- No complete test run has been confirmed yet. Treat every selector as unverified.
- The build and start sequence is also unverified on the owner's Windows machine.

## Next
1. Run the full flow with 1 educator and 1 student. Fix failures using the run log and screenshot.
2. Add admin steps: seed the school year, academic calendar, semester settings, grading schemes, classes, readiness, enrollment.
3. Add the educator suite, then the student suite, using the seeded accounts.

## Adding a step
1. Add the id and title to `e2e-ui/steps.json`.
2. Add a test in `admin.e2e.ts` titled with `title("A09")`.
3. Check whether the data exists first, so a rerun is safe.

## Pitfalls
- Backend limit is 100 requests per minute per IP.
- A school year cannot start in the past.
- Flow details and readiness rules: `.Build/flow/admin-verification.md`.
- Read the real component before writing a selector.

## How the owner works
- Never guess file contents. Request the files first.
- Replies use the owner's code-output-strict marker format.
- No TypeScript `any`.