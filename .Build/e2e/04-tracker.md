# E2E build tracker

Updated 2027-01-01. Ids are tree ids, with the console id in brackets.

## Completed (passed in the console)
- [x] A01, A02, A03
- [x] A05 school profile (A04), default data only
- [x] A06 school year (A05), starts next month in the passed run
- [x] A09 educator (A06), A10 student (A07)
- [x] A13 grading scale (A08)
- [x] ME educator menu pages load

## Built, not confirmed
- [ ] A15 grading scheme template (A09)
- [ ] A11 semester template (A10)
- [ ] A07 seed the school year (A11)
- [ ] A25 default grading scheme (A12)
- [ ] MS student menu pages load
- [ ] Hierarchy tab

## Next to build
| Tests | File needed first |
| --- | --- |
| A08, A12, A14 | `frontend/src/components/shared/SchoolYearSelector.tsx` |
| A16 | `frontend/src/components/admin/educator/EducatorTable.tsx` |
| A17, A20, A21, A22 | `frontend/src/components/admin/school-years/SchoolYearCard.tsx` |
| A04 | `frontend/src/components/admin/organization/OrgDetailsCard.tsx` |
| A05 small school (1 level, 1 section, 2 subjects) | `frontend/src/components/admin/school-profile/DepartmentSection.tsx` |

## Pending
- A18, A19, C01, A23, A24, A30
- E01 to E09
- S01 to S08