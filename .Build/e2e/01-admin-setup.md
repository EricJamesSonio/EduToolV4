# Admin setup tests

Goal: one active school year with classes assigned to the test educator and the test student enrolled in them.

## Foundation
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A01 | none | Reuse the test admin, or create it as platform owner | The admin reaches `/admin/dashboard` |
| A02 | A01 | Create the organization | The Organization page shows the school details |
| A03 | A02 | Set the email extension | The extension is shown |
| A04 | A02 | Check the Schedule tab: hours, slot length, weekdays, breaks | Saved values show after reload and include the days the classes will use |
| A05 | A02 | School Profile: Junior High School with 1 level, 1 section, 2 subjects, then save | View mode shows exactly those |

## School year
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A06 | A05 | Create the school year starting today | The year is listed as pending |
| A07 | A06 | School Profile, Seed a School Year, for that year (verify the steps) | The year shows the department, level, section and 2 subjects, and nothing extra |
| A08 | A07 | Academic Calendar: set the department calendar, with one break per semester. A break here is a teaching period | The calendar is saved and the first period includes today |

## People
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A09 | A03 | Create the test educator | The educator is listed and can sign in |
| A10 | A03 | Create the test student | The student is listed and can sign in |

## Semester and grading
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A11 | A08 | Semester Settings: create or reuse a Junior High template with as many semesters as calendar breaks | The template is listed |
| A12 | A11 | Assign the template to the department and fill every term date | The department shows the template with no missing dates |
| A13 | A07 | Create or reuse a grading scale covering 0 to 100 with a passing range | The scale is listed |
| A14 | A13 | Assign the scale to the department for this year | The assignment shows after reload |
| A15 | A07 | Create a grading scheme template whose required weights total 100 | The template is listed |

## Classes
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A16 | A07, A09 | Educator page: tick both subjects as teachable, pick the section and every weekly slot | Both subjects show the section for this year |
| A17 | A12, A16 | Auto-generate classes: preview, then create | Preview has 0 unplaced, and 2 classes are listed with the test educator and schedules |
| A18 | A15, A17 | Apply the grading scheme to both classes, if not applied automatically | Each class page shows a grading scheme |

## Open the year
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A19 | A08, A12, A14, A18 | Open the school year detail page | It says the year is ready to use |
| A20 | A10, A19 | Enrollment: add the student to the year, department and level, then assign the section | The student is listed with the section, not under Pending |
| A21 | A20 | Classes tab: enroll the student in both classes | Each class lists the student |
| A22 | A19 | Activate the year | Status is active |

## Readiness checklist (A19)
When A19 fails, copy the listed issues into the result. The year needs:

- A start date
- At least one department, each with levels
- Sections and subjects in every level
- A class for every subject and every section
- A calendar, a grading scale and a semester template with term dates for every department
- A grading scheme on every class

## Schedule conflict checks
Each test tries something that must be refused. It passes when the app shows the reason and nothing is saved.

| ID | Needs | Attempt | Expected reason |
| --- | --- | --- | --- |
| C01 | A17 | A second class for the same section, subject and semester | The section already has a class for this subject |
| C02 | A17 | Book the educator at an overlapping time | The educator already has a class |
| C03 | A17 | Book the section at an overlapping time | The section already has a class |
| C04 | A17 | Book a used room at an overlapping time | The room is already booked |
| C05 | A17 | Book during a break | The range overlaps the break |
| C06 | A17 | Book on an inactive weekday | The school does not hold classes that day |

The form may block these before saving. A disabled slot or button with the reason also passes. C01 to C04 may need an extra subject, section or room. Remove it afterwards, because an extra subject or section without a class makes the year not ready.

## Later admin tests
| ID | Needs | Action | Passes when |
| --- | --- | --- | --- |
| A23 | A17 | Grade Lock: create a setting with a deadline on or after the year end, apply it to the classes | Both classes show the setting |
| A24 | A17 | Create a room and assign it to a class slot | The room shows the booking |
| A30 | all others | End the school year. Only on request, because it removes the enrollments | Status is ended and the enrollments are removed |