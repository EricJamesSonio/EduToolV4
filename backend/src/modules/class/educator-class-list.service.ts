import { Injectable } from '@nestjs/common';
import { DatabaseService } from '@/core/database/database.provider';
import { EnrollmentService } from '../enrollment/enrollment.service';

/**
 * Read model for the educator portal: everything the class cards, class
 * overview and students header need, resolved with a fixed number of queries.
 */
@Injectable()
export class EducatorClassListService {
  constructor(
    private readonly db: DatabaseService,
    private readonly enrollmentService: EnrollmentService,
  ) {}

  async list(educatorId: string, orgId: string) {
    const classes = await this.db.class.findMany({
      where: {
        org_id: orgId,
        educator_id: educatorId,
        deleted_at: null,
      },
      include: {
        schoolYear: { select: { name: true } },
        subject: {
          select: {
            name: true,
            program: { select: { name: true } },
            course: {
              select: {
                name: true,
                code: true,
                program: { select: { name: true } },
              },
            },
            strand: {
              select: { name: true, program: { select: { name: true } } },
            },
            level: { select: { name: true } },
          },
        },
      },
      orderBy: { created_at: 'asc' },
    });

    if (classes.length === 0) return [];

    const classIds = classes.map((cls) => cls.id);
    const sectionIds = [
      ...new Set(
        classes
          .map((cls) => cls.section_id)
          .filter((id): id is string => !!id),
      ),
    ];
    const semesterIds = [...new Set(classes.map((cls) => cls.semester_id))];

    const [counts, sections, semesters] = await Promise.all([
      this.enrollmentService.countActiveMany(classIds, orgId),
      this.db.section.findMany({
        where: { id: { in: sectionIds }, org_id: orgId },
        select: { id: true, name: true },
      }),
      this.db.semester.findMany({
        where: { id: { in: semesterIds }, org_id: orgId },
        select: { id: true, name: true },
      }),
    ]);

    const sectionNames = new Map(sections.map((s) => [s.id, s.name]));
    const semesterNames = new Map(semesters.map((s) => [s.id, s.name]));

    return classes.map(({ subject, schoolYear, ...cls }) => ({
      ...cls,
      enrolled_count: counts.get(cls.id) ?? 0,
      subject_name: subject?.name ?? null,
      section_name: cls.section_id
        ? (sectionNames.get(cls.section_id) ?? null)
        : null,
      semester_name: semesterNames.get(cls.semester_id) ?? null,
      school_year_name: schoolYear?.name ?? null,
      program_name:
        subject?.program?.name ??
        subject?.course?.program?.name ??
        subject?.strand?.program?.name ??
        null,
      course_name: subject?.course?.code ?? subject?.course?.name ?? null,
      strand_name: subject?.strand?.name ?? null,
      level_name: subject?.level?.name ?? null,
    }));
  }
}