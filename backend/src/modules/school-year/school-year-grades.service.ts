import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  ProgramEnrollmentEndReason,
  ProgramEnrollmentStatus,
} from '@prisma/client';
import { DatabaseService } from '@/core/database/database.provider';
import {
  GradeSectionOption,
  GradeStudentRow,
  GradeSubjectEntry,
  GradeTermEntry,
  SchoolYearGradesQueryDto,
  SchoolYearGradesResponse,
} from './dto/school-year-grades.dto';

interface Candidate {
  studentId: string;
  studentName: string;
  studentCode: string;
  programEnrollmentId: string;
  isRegular: boolean;
  level: { id: string; name: string } | null;
  course: { id: string; name: string; code: string | null } | null;
  strand: { id: string; name: string } | null;
  section: { id: string; name: string; orderIndex: number } | null;
}

interface GradeRecord {
  student_id: string;
  class_id: string;
  term_id: string;
  final_score: number;
  final_grade: string;
  is_locked: boolean;
}

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function studentAverage(rows: GradeRecord[]): number | null {
  const byClass = new Map<string, number[]>();
  for (const row of rows) {
    const list = byClass.get(row.class_id);
    if (list) list.push(row.final_score);
    else byClass.set(row.class_id, [row.final_score]);
  }
  if (byClass.size === 0) return null;
  const classAverages = Array.from(byClass.values()).map((scores) =>
    mean(scores),
  );
  return round2(mean(classAverages));
}

@Injectable()
export class SchoolYearGradesService {
  constructor(private readonly db: DatabaseService) {}

  async getRoster(
    orgId: string,
    schoolYearId: string,
    query: SchoolYearGradesQueryDto,
  ): Promise<SchoolYearGradesResponse> {
    const schoolYear = await this.db.schoolYear.findFirst({
      where: { id: schoolYearId, org_id: orgId },
      select: { id: true },
    });
    if (!schoolYear) throw new NotFoundException('School year not found.');

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const sort = query.sort ?? 'name_asc';

    const where: Prisma.StudentProgramEnrollmentWhereInput = {
      org_id: orgId,
      program_id: query.programId,
      program: { school_year_id: schoolYearId },
      studentSchoolYear: { school_year_id: schoolYearId },
      NOT: {
        status: ProgramEnrollmentStatus.ended,
        end_reason: {
          in: [
            ProgramEnrollmentEndReason.shifted,
            ProgramEnrollmentEndReason.admin_correction,
          ],
        },
      },
      ...(query.courseId ? { course_id: query.courseId } : {}),
      ...(query.strandId ? { strand_id: query.strandId } : {}),
      ...(query.levelId ? { level_id: query.levelId } : {}),
    };

    const enrollments = await this.db.studentProgramEnrollment.findMany({
      where,
      select: {
        id: true,
        is_regular: true,
        studentSchoolYear: { select: { student_id: true } },
        level: { select: { id: true, name: true } },
        course: { select: { id: true, name: true, code: true } },
        strand: { select: { id: true, name: true } },
        section: { select: { id: true, name: true, order_index: true } },
      },
    });

    const byStudent = new Map<string, (typeof enrollments)[number]>();
    for (const e of enrollments) {
      const studentId = e.studentSchoolYear.student_id;
      if (!byStudent.has(studentId)) byStudent.set(studentId, e);
    }

    const studentIds = Array.from(byStudent.keys());
    const accounts =
      studentIds.length > 0
        ? await this.db.account.findMany({
            where: { id: { in: studentIds }, org_id: orgId },
            select: {
              id: true,
              profile: { select: { full_name: true, metadata: true } },
            },
          })
        : [];
    const accountById = new Map(accounts.map((a) => [a.id, a]));

    const candidates: Candidate[] = studentIds.map((studentId) => {
      const e = byStudent.get(studentId)!;
      const account = accountById.get(studentId);
      const meta = (account?.profile?.metadata ?? {}) as Record<
        string,
        unknown
      >;
      return {
        studentId,
        studentName: account?.profile?.full_name ?? 'Unknown',
        studentCode: typeof meta.studentId === 'string' ? meta.studentId : '',
        programEnrollmentId: e.id,
        isRegular: e.is_regular,
        level: e.level,
        course: e.course,
        strand: e.strand,
        section: e.section
          ? {
              id: e.section.id,
              name: e.section.name,
              orderIndex: e.section.order_index,
            }
          : null,
      };
    });

    const sectionCounts = new Map<string, GradeSectionOption>();
    let noSectionCount = 0;
    let regularCount = 0;
    for (const c of candidates) {
      if (c.isRegular) regularCount += 1;
      if (!c.section) {
        noSectionCount += 1;
        continue;
      }
      const existing = sectionCounts.get(c.section.id);
      if (existing) existing.count += 1;
      else
        sectionCounts.set(c.section.id, {
          id: c.section.id,
          name: c.section.name,
          count: 1,
        });
    }
    const sectionOptions = Array.from(sectionCounts.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );

    const needle = (query.search ?? '').trim().toLowerCase();
    const filtered = candidates.filter((c) => {
      if (query.sectionId === 'none' && c.section) return false;
      if (
        query.sectionId &&
        query.sectionId !== 'none' &&
        c.section?.id !== query.sectionId
      ) {
        return false;
      }
      if (query.studentType === 'regular' && !c.isRegular) return false;
      if (query.studentType === 'irregular' && c.isRegular) return false;
      if (needle) {
        const haystack = `${c.studentName} ${c.studentCode}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

    const filteredIds = filtered.map((c) => c.studentId);
    const gradeRows: GradeRecord[] =
      filteredIds.length > 0
        ? await this.db.grade.findMany({
            where: {
              org_id: orgId,
              student_id: { in: filteredIds },
              class: { school_year_id: schoolYearId, deleted_at: null },
            },
            select: {
              student_id: true,
              class_id: true,
              term_id: true,
              final_score: true,
              final_grade: true,
              is_locked: true,
            },
          })
        : [];

    const gradesByStudent = new Map<string, GradeRecord[]>();
    for (const row of gradeRows) {
      const list = gradesByStudent.get(row.student_id);
      if (list) list.push(row);
      else gradesByStudent.set(row.student_id, [row]);
    }

    const averageById = new Map<string, number | null>();
    for (const c of filtered) {
      averageById.set(
        c.studentId,
        studentAverage(gradesByStudent.get(c.studentId) ?? []),
      );
    }

    const byName = (a: Candidate, b: Candidate) =>
      a.studentName.localeCompare(b.studentName, undefined, {
        sensitivity: 'base',
      });

    const sorted = [...filtered].sort((a, b) => {
      if (sort === 'name_desc') return byName(b, a);
      if (sort === 'grade_high' || sort === 'grade_low') {
        const avgA = averageById.get(a.studentId) ?? null;
        const avgB = averageById.get(b.studentId) ?? null;
        if (avgA === null && avgB === null) return byName(a, b);
        if (avgA === null) return 1;
        if (avgB === null) return -1;
        const diff = sort === 'grade_high' ? avgB - avgA : avgA - avgB;
        return diff !== 0 ? diff : byName(a, b);
      }
      if (sort === 'section') {
        if (!a.section && !b.section) return byName(a, b);
        if (!a.section) return 1;
        if (!b.section) return -1;
        if (a.section.orderIndex !== b.section.orderIndex) {
          return a.section.orderIndex - b.section.orderIndex;
        }
        const nameDiff = a.section.name.localeCompare(b.section.name);
        return nameDiff !== 0 ? nameDiff : byName(a, b);
      }
      return byName(a, b);
    });

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const pageItems = sorted.slice((page - 1) * limit, page * limit);
    const pageIds = pageItems.map((c) => c.studentId);

    const pageEnrollments =
      pageIds.length > 0
        ? await this.db.enrollment.findMany({
            where: {
              org_id: orgId,
              student_id: { in: pageIds },
              status: 'active',
              class: { school_year_id: schoolYearId, deleted_at: null },
            },
            select: { student_id: true, class_id: true },
          })
        : [];

    const classIdsByStudent = new Map<string, Set<string>>();
    const addClass = (studentId: string, classId: string) => {
      const set = classIdsByStudent.get(studentId);
      if (set) set.add(classId);
      else classIdsByStudent.set(studentId, new Set([classId]));
    };
    for (const e of pageEnrollments) addClass(e.student_id, e.class_id);
    const termIds = new Set<string>();
    for (const id of pageIds) {
      for (const g of gradesByStudent.get(id) ?? []) {
        addClass(id, g.class_id);
        termIds.add(g.term_id);
      }
    }

    const allClassIds = new Set<string>();
    for (const set of classIdsByStudent.values()) {
      for (const id of set) allClassIds.add(id);
    }

    const [classes, terms] = await Promise.all([
      allClassIds.size > 0
        ? this.db.class.findMany({
            where: { id: { in: Array.from(allClassIds) }, org_id: orgId },
            select: {
              id: true,
              subject: { select: { name: true, code: true } },
            },
          })
        : Promise.resolve([]),
      termIds.size > 0
        ? this.db.semesterTemplateTerm.findMany({
            where: { id: { in: Array.from(termIds) } },
            select: {
              id: true,
              name: true,
              order_index: true,
              semester: { select: { name: true, order_index: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const classById = new Map<string, (typeof classes)[number]>(
      classes.map((c) => [c.id, c] as const),
    );
    const termById = new Map<string, (typeof terms)[number]>(
      terms.map((t) => [t.id, t] as const),
    );
    const termOrder = (termId: string): number => {
      const t = termById.get(termId);
      if (!t) return Number.MAX_SAFE_INTEGER;
      return t.semester.order_index * 1000 + t.order_index;
    };

    const data: GradeStudentRow[] = pageItems.map((c) => {
      const studentGrades = gradesByStudent.get(c.studentId) ?? [];
      const classIds = Array.from(classIdsByStudent.get(c.studentId) ?? []);

      const subjects: GradeSubjectEntry[] = classIds
        .map((classId) => {
          const cls = classById.get(classId);
          const termEntries: GradeTermEntry[] = studentGrades
            .filter((g) => g.class_id === classId)
            .sort((a, b) => termOrder(a.term_id) - termOrder(b.term_id))
            .map((g) => {
              const term = termById.get(g.term_id);
              return {
                termId: g.term_id,
                termName: term?.name ?? 'Term',
                semesterName: term?.semester.name ?? '',
                finalScore: g.final_score,
                finalGrade: g.final_grade,
                isLocked: g.is_locked,
              };
            });
          return {
            classId,
            subjectName: cls?.subject.name ?? 'Unknown subject',
            subjectCode: cls?.subject.code ?? null,
            average:
              termEntries.length > 0
                ? round2(mean(termEntries.map((t) => t.finalScore)))
                : null,
            terms: termEntries,
          };
        })
        .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

      return {
        studentId: c.studentId,
        studentName: c.studentName,
        studentCode: c.studentCode,
        programEnrollmentId: c.programEnrollmentId,
        isRegular: c.isRegular,
        level: c.level,
        course: c.course,
        strand: c.strand,
        section: c.section
          ? { id: c.section.id, name: c.section.name }
          : null,
        average: averageById.get(c.studentId) ?? null,
        subjects,
      };
    });

    const knownAverages = Array.from(averageById.values()).filter(
      (v): v is number => v !== null,
    );

    return {
      data,
      total,
      page,
      limit,
      totalPages,
      filters: {
        sections: sectionOptions,
        noSectionCount,
        regularCount,
        irregularCount: candidates.length - regularCount,
        totalStudents: candidates.length,
      },
      summary: {
        averageGrade:
          knownAverages.length > 0 ? round2(mean(knownAverages)) : null,
      },
    };
  }
}