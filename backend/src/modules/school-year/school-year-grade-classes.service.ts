import { Injectable, NotFoundException } from '@nestjs/common';
import { ProgramEnrollmentStatus } from '@prisma/client';
import { DatabaseService } from '@/core/database/database.provider';
import {
  ClassGradeCell,
  ClassGradeStudent,
  ClassGradeTerm,
  ClassGradesResponse,
  ClassMark,
  GradeClassesResponse,
  GradeClassSummary,
  SchoolYearGradeClassesQueryDto,
} from './dto/school-year-grades.dto';
import { resolvePassFail } from './school-year-grade-mark.util';

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function unique<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}

interface TermSource {
  semester_id: string;
  subject: {
    program_id: string | null;
    level: { program_id: string } | null;
    course: { program_id: string } | null;
    strand: { program_id: string } | null;
  };
}

@Injectable()
export class SchoolYearGradeClassesService {
  constructor(private readonly db: DatabaseService) {}

  private async assertSchoolYear(
    orgId: string,
    schoolYearId: string,
  ): Promise<void> {
    const schoolYear = await this.db.schoolYear.findFirst({
      where: { id: schoolYearId, org_id: orgId },
      select: { id: true },
    });
    if (!schoolYear) throw new NotFoundException('School year not found.');
  }

  async listClasses(
    orgId: string,
    schoolYearId: string,
    query: SchoolYearGradeClassesQueryDto,
  ): Promise<GradeClassesResponse> {
    await this.assertSchoolYear(orgId, schoolYearId);

    const sections = await this.db.section.findMany({
      where: {
        org_id: orgId,
        school_year_id: schoolYearId,
        level_id: query.levelId,
        deleted_at: null,
      },
      select: { id: true, name: true },
    });
    const sectionById = new Map(sections.map((s) => [s.id, s.name]));

    const classes = await this.db.class.findMany({
      where: {
        org_id: orgId,
        school_year_id: schoolYearId,
        deleted_at: null,
        OR: [
          { section_id: { in: Array.from(sectionById.keys()) } },
          { subject: { level_id: query.levelId } },
        ],
      },
      select: {
        id: true,
        section_id: true,
        educator_id: true,
        semester_id: true,
        subject: { select: { name: true, code: true } },
      },
    });

    if (classes.length === 0) return { classes: [] };

    const classIds = classes.map((c) => c.id);
    const extraSectionIds = unique(
      classes
        .map((c) => c.section_id)
        .filter((id): id is string => !!id && !sectionById.has(id)),
    );
    const educatorIds = unique(classes.map((c) => c.educator_id));
    const semesterIds = unique(classes.map((c) => c.semester_id));

    const [extraSections, counts, educators, semesters] = await Promise.all([
      extraSectionIds.length > 0
        ? this.db.section.findMany({
            where: { id: { in: extraSectionIds }, org_id: orgId },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),
      this.db.enrollment.groupBy({
        by: ['class_id'],
        where: {
          org_id: orgId,
          class_id: { in: classIds },
          status: 'active',
        },
        _count: { _all: true },
      }),
      this.db.account.findMany({
        where: { id: { in: educatorIds }, org_id: orgId },
        select: { id: true, profile: { select: { full_name: true } } },
      }),
      this.db.semester.findMany({
        where: { id: { in: semesterIds } },
        select: { id: true, name: true },
      }),
    ]);

    for (const s of extraSections) sectionById.set(s.id, s.name);
    const countByClass = new Map(
      counts.map((c) => [c.class_id, c._count._all]),
    );
    const educatorById = new Map(
      educators.map((e) => [e.id, e.profile?.full_name ?? null]),
    );
    const semesterById = new Map(semesters.map((s) => [s.id, s.name]));

    const summaries: GradeClassSummary[] = classes.map((c) => ({
      id: c.id,
      subjectName: c.subject.name,
      subjectCode: c.subject.code,
      sectionId: c.section_id,
      sectionName: c.section_id ? (sectionById.get(c.section_id) ?? null) : null,
      educatorName: educatorById.get(c.educator_id) ?? null,
      semesterName: semesterById.get(c.semester_id) ?? null,
      studentCount: countByClass.get(c.id) ?? 0,
    }));

    summaries.sort((a, b) => {
      const bySubject = a.subjectName.localeCompare(b.subjectName);
      if (bySubject !== 0) return bySubject;
      return (a.sectionName ?? '').localeCompare(b.sectionName ?? '', undefined, {
        numeric: true,
      });
    });

    return { classes: summaries };
  }

  async getClassGrades(
    orgId: string,
    schoolYearId: string,
    classId: string,
  ): Promise<ClassGradesResponse> {
    await this.assertSchoolYear(orgId, schoolYearId);

    const cls = await this.db.class.findFirst({
      where: {
        id: classId,
        org_id: orgId,
        school_year_id: schoolYearId,
        deleted_at: null,
      },
      select: {
        id: true,
        section_id: true,
        educator_id: true,
        semester_id: true,
        subject: {
          select: {
            name: true,
            code: true,
            program_id: true,
            level_id: true,
            level: { select: { program_id: true } },
            course: { select: { program_id: true } },
            strand: { select: { program_id: true } },
          },
        },
      },
    });
    if (!cls) throw new NotFoundException('Class not found.');

    const [
      enrollments,
      gradeRows,
      educator,
      semester,
      classSection,
      templateTerms,
      gradeLock,
    ] = await Promise.all([
      this.db.enrollment.findMany({
        where: { org_id: orgId, class_id: classId, status: 'active' },
        select: { student_id: true, outcome: true },
      }),
      this.db.grade.findMany({
        where: { org_id: orgId, class_id: classId },
        select: {
          student_id: true,
          term_id: true,
          final_score: true,
          final_grade: true,
          is_locked: true,
        },
      }),
      this.db.account.findFirst({
        where: { id: cls.educator_id, org_id: orgId },
        select: { profile: { select: { full_name: true } } },
      }),
      this.db.semester.findUnique({
        where: { id: cls.semester_id },
        select: { name: true },
      }),
      cls.section_id
        ? this.db.section.findFirst({
            where: { id: cls.section_id, org_id: orgId },
            select: { id: true, name: true },
          })
        : Promise.resolve(null),
      this.resolveTerms(cls),
      this.db.gradeLock.findUnique({
        where: { class_id: classId },
        select: { is_locked: true },
      }),
    ]);

    const studentIds = unique([
      ...enrollments.map((e) => e.student_id),
      ...gradeRows.map((g) => g.student_id),
    ]);
    const tookIds = new Set(studentIds);
    const outcomeByStudent = new Map<string, string | null>();
    for (const e of enrollments) outcomeByStudent.set(e.student_id, e.outcome);

    const terms: ClassGradeTerm[] = [...templateTerms];
    const knownTermIds = new Set(terms.map((t) => t.termId));
    let otherCount = 0;
    for (const row of gradeRows) {
      if (knownTermIds.has(row.term_id)) continue;
      otherCount += 1;
      knownTermIds.add(row.term_id);
      terms.push({
        termId: row.term_id,
        termName: `Other term ${otherCount}`,
        semesterName: '',
      });
    }

    const gradesByStudent = new Map<string, Map<string, ClassGradeCell>>();
    for (const row of gradeRows) {
      let cells = gradesByStudent.get(row.student_id);
      if (!cells) {
        cells = new Map();
        gradesByStudent.set(row.student_id, cells);
      }
      cells.set(row.term_id, {
        finalScore: row.final_score,
        finalGrade: row.final_grade,
        isLocked: row.is_locked,
      });
    }

    const allLocked =
      studentIds.length > 0 &&
      terms.length > 0 &&
      studentIds.every((id) =>
        terms.every(
          (t) => gradesByStudent.get(id)?.get(t.termId)?.isLocked === true,
        ),
      );
    const isFinalized = gradeLock?.is_locked === true || allLocked;

    const levelId = cls.subject.level_id;
    const extraEnrollments =
      isFinalized && (cls.section_id || levelId)
        ? await this.db.studentProgramEnrollment.findMany({
            where: {
              org_id: orgId,
              status: ProgramEnrollmentStatus.active,
              ...(cls.section_id
                ? { section_id: cls.section_id }
                : { level_id: levelId ?? undefined }),
              studentSchoolYear: {
                school_year_id: schoolYearId,
                student_id: { notIn: studentIds },
              },
            },
            select: { studentSchoolYear: { select: { student_id: true } } },
          })
        : [];
    const extraIds = unique(
      extraEnrollments.map((e) => e.studentSchoolYear.student_id),
    );
    const allIds = [...studentIds, ...extraIds];

    const [accounts, programEnrollments] =
      allIds.length > 0
        ? await Promise.all([
            this.db.account.findMany({
              where: { id: { in: allIds }, org_id: orgId },
              select: {
                id: true,
                profile: { select: { full_name: true, metadata: true } },
              },
            }),
            this.db.studentProgramEnrollment.findMany({
              where: {
                org_id: orgId,
                status: ProgramEnrollmentStatus.active,
                studentSchoolYear: {
                  school_year_id: schoolYearId,
                  student_id: { in: allIds },
                },
              },
              select: {
                is_regular: true,
                section: { select: { id: true, name: true } },
                studentSchoolYear: { select: { student_id: true } },
              },
            }),
          ])
        : [[], []];

    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const enrollmentByStudent = new Map<
      string,
      (typeof programEnrollments)[number]
    >();
    for (const pe of programEnrollments) {
      const studentId = pe.studentSchoolYear.student_id;
      if (!enrollmentByStudent.has(studentId)) {
        enrollmentByStudent.set(studentId, pe);
      }
    }

    const students: ClassGradeStudent[] = allIds.map((studentId) => {
      const account = accountById.get(studentId);
      const meta = (account?.profile?.metadata ?? {}) as Record<
        string,
        unknown
      >;
      const pe = enrollmentByStudent.get(studentId);
      const section = pe?.section ?? classSection;
      const cells = gradesByStudent.get(studentId) ?? new Map();
      const grades: Record<string, ClassGradeCell> = {};
      for (const [termId, cell] of cells) grades[termId] = cell;
      const scores = Array.from(cells.values()).map(
        (c: ClassGradeCell) => c.finalScore,
      );
      const isRegular = pe?.is_regular ?? false;
      const tookClass = tookIds.has(studentId);

      let mark: ClassMark | null = null;
      if (isFinalized) {
        if (tookClass) {
          let lastGrade: string | null = null;
          for (let i = terms.length - 1; i >= 0; i -= 1) {
            const cell = cells.get(terms[i].termId);
            if (cell) {
              lastGrade = cell.finalGrade;
              break;
            }
          }
          mark = resolvePassFail(
            lastGrade,
            outcomeByStudent.get(studentId) ?? null,
          );
        } else {
          mark = isRegular ? 'not_applicable' : 'irregular';
        }
      }

      return {
        studentId,
        studentName: account?.profile?.full_name ?? 'Unknown',
        studentCode: typeof meta.studentId === 'string' ? meta.studentId : '',
        sectionId: section?.id ?? null,
        sectionName: section?.name ?? null,
        isRegular,
        tookClass,
        mark,
        grades,
        average: scores.length > 0 ? round2(mean(scores)) : null,
      };
    });

    students.sort((a, b) =>
      a.studentName.localeCompare(b.studentName, undefined, {
        sensitivity: 'base',
      }),
    );

    const termAverages: Record<string, number | null> = {};
    for (const term of terms) {
      const scores = students
        .map((s) => s.grades[term.termId]?.finalScore)
        .filter((v): v is number => typeof v === 'number');
      termAverages[term.termId] = scores.length > 0 ? round2(mean(scores)) : null;
    }

    const averages = students
      .map((s) => s.average)
      .filter((v): v is number => v !== null);

    return {
      classInfo: {
        id: cls.id,
        subjectName: cls.subject.name,
        subjectCode: cls.subject.code,
        sectionName: classSection?.name ?? null,
        educatorName: educator?.profile?.full_name ?? null,
        semesterName: semester?.name ?? null,
      },
      isFinalized,
      terms,
      students,
      termAverages,
      overallAverage: averages.length > 0 ? round2(mean(averages)) : null,
    };
  }

  private async resolveTerms(cls: TermSource): Promise<ClassGradeTerm[]> {
    const { subject } = cls;
    const programId =
      subject.program_id ??
      subject.level?.program_id ??
      subject.course?.program_id ??
      subject.strand?.program_id ??
      null;
    if (!programId) return [];

    const assignment = await this.db.programSemesterAssignment.findUnique({
      where: { program_id: programId },
      include: {
        template: {
          include: {
            semesters: {
              orderBy: { order_index: 'asc' },
              include: { terms: { orderBy: { order_index: 'asc' } } },
            },
          },
        },
        termDates: true,
      },
    });
    if (!assignment) return [];

    const classSemester = await this.db.semester.findUnique({
      where: { id: cls.semester_id },
      select: { start_date: true, end_date: true },
    });

    const termDates = new Map<string, { start: Date; end: Date }>();
    for (const td of assignment.termDates) {
      termDates.set(td.term_id, {
        start: new Date(td.start_date),
        end: new Date(td.end_date),
      });
    }

    const result: ClassGradeTerm[] = [];
    for (const sem of assignment.template.semesters) {
      if (classSemester) {
        const dates = sem.terms
          .map((t) => termDates.get(t.id))
          .filter((d): d is { start: Date; end: Date } => !!d);
        if (dates.length === 0) continue;
        const semStart = Math.min(...dates.map((d) => d.start.getTime()));
        const semEnd = Math.max(...dates.map((d) => d.end.getTime()));
        if (
          semEnd < classSemester.start_date.getTime() ||
          semStart > classSemester.end_date.getTime()
        ) {
          continue;
        }
      }
      for (const term of sem.terms) {
        result.push({
          termId: term.id,
          termName: term.name,
          semesterName: sem.name,
        });
      }
    }
    return result;
  }
}