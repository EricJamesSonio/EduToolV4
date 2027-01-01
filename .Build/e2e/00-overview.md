# E2E test plan: overview

Source: backend and frontend code reviewed on 2027-01-01, plus `.Build/flow`. Nothing here has been run.

## Files
- `01-admin-setup.md`: builds a ready school. Everything else depends on it.
- `02-educator.md`: educator tests.
- `03-student.md`: student tests.

## Rules for every test
1. A test lists what it **needs**. If a needed test did not pass, report `blocked`, not `failed`.
2. Check before creating. If the data exists, skip creating and still check the pass condition.
3. Pass means the result is visible in the UI after a page reload, not only a success toast.
4. Create and change data through the UI only.
5. Each role acts only as itself.
6. Running one test also runs the tests it needs.

## Statuses
- `passed`: the pass condition is true.
- `failed`: its needs passed, but the pass condition is false.
- `blocked`: a needed test did not pass. Name that test.

## Run order
Roles take turns, so the order follows needs, not tabs.

1. Admin setup: A01 to A22
2. Educator prepares content: E01 to E06
3. Student uses it: S01 to S06
4. Educator grades: E07 to E09
5. Student sees results: S07, S08
6. Admin closes the year: A30 (only on request)

## Minimal test school
Keep it small so one educator can cover every class.

| Item | Value |
| --- | --- |
| Department | Junior High School |
| Level | 1 |
| Section | 1 |
| Subjects | 2 |
| Educators | 1 |
| Students | 1 |

Readiness requires a class for every subject and every section. Extra default levels or subjects make the year not ready.

## Dates
- School year start: today. Activation is refused before the start date, and a past start date cannot be entered.
- School year end: at least 10 months later, otherwise a warning dialog appears.
- Term dates must include today, so classes count as current.
- The backend runs in UTC. Before 8:00 AM Manila time, "today" in the browser is still tomorrow for the server, so activation fails.
- Holidays block attendance sessions. 1 January is a holiday, so attendance tests need a scheduled day that is not one.
- School years cannot overlap. Reuse the existing one. If it starts in the future, use New test admin.

## Corrections to the draft flow
| Draft or older doc | What the code does |
| --- | --- |
| A pending year cannot enroll students | It can, once the year is ready. Activation is separate. |
| Readiness checks that all schedules are complete | It checks that every subject and section has a class. |
| Grade lock is part of readiness | It is not. |
| Semester settings can be set before the calendar | A template can only be assigned after the department has a calendar, and the number of calendar breaks must equal the number of semesters. |
| The school year list shows readiness | The list is an estimate. Only the year detail page runs the full check. |

## Possible defects to confirm
Record these as findings. Do not make tests pass around them.

| Finding | Source |
| --- | --- |
| The enroll page checks for program type `shs`, while readiness uses `senior_high` | `enrollment/enroll/page.tsx` |
| `/notifications/summary` errors for an admin with no organization | run log |
| Deleting a calendar event may not be limited to the organization | `.Build/flow/admin-verification.md`, not rechecked |
| Any educator may edit any class's attendance | same |
| Ending a year does not finalize grades or outcomes | same |
| Manual class creation does not check that the educator can teach the subject | `class.service.ts` |

## Old step ids
A01 to A03 keep their meaning. Old A04 is A05, old A05 is A06, old A06 is A09, old A07 is A10, old A08 is A13.

## Read before writing the tests (verify)
- `components/admin/data-seeder/SeederCard.tsx`
- `lib/school-year-dates.ts`
- `components/admin/grading-scale/GradingScaleAssignmentSection.tsx`
- `components/admin/grading-scheme-template/TemplateAssignmentPanel.tsx`
- The educator and student class pages and their components