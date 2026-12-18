import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '@/core/database/database.provider';
import {
  StudentYearGradeClass,
  StudentYearGradeTerm,
  StudentYearGradesResponse,
} from './dto/school-year-student-grades.dto';

function mean(values: number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

interface GradeRow {
  class_id: string;
  term_id: string;
  final_score: number;
  final_grade: string;
  is_locked: boolean;
}

@Injectable()
export class SchoolYearStudentGradesService {
  constructor(private readonly db: DatabaseService) {}

  async getStudentGrades(
    orgId: string,
    schoolYearId: string,
    studentId: string,
  ): Promise<StudentYearGradesResponse> {
    const classScope = { school_year_id: schoolYearId, deleted_at: null };

    const [schoolYear, enrollments, gradeRows] = await Promise.all([
      this.db.schoolYear.findFirst({
        where: { id: schoolYearId, org_id: orgId },
        select: { id: true },
      }),
      this.db.enrollment.findMany({
        where: {
          org_id: orgId,
          student_id: studentId,
          status: 'active',
          class: classScope,
        },
        select: { class_id: true, outcome: true },
      }),
      this.db.grade.findMany({
        where: {
          org_id: orgId,
          student_id: studentId,
          class: classScope,
        },
        select: {
          class_id: true,
          term_id: true,
          final_score: true,
          final_grade: true,
          is_locked: true,
        },
      }),
    ]);

    if (!schoolYear) throw new NotFoundException('School year not found.');

    const outcomeByClass = new Map<string, string | null>();
    for (const e of enrollments) outcomeByClass.set(e.class_id, e.outcome);

    const gradesByClass = new Map<string, GradeRow[]>();
    for (const g of gradeRows) {
      const list = gradesByClass.get(g.class_id);
      if (list) list.push(g);
      else gradesByClass.set(g.class_id, [g]);
    }

    const classIds = new Set<string>([
      ...Array.from(outcomeByClass.keys()),
      ...Array.from(gradesByClass.keys()),
    ]);

    if (classIds.size === 0) {
      return { schoolYearId, overallAverage: null, classes: [] };
    }

    const termIds = Array.from(new Set(gradeRows.map((g) => g.term_id)));

    const [classes, terms] = await Promise.all([
      this.db.class.findMany({
        where: { id: { in: Array.from(classIds) }, org_id: orgId },
        select: {
          id: true,
          semester_id: true,
          subject: {
            select: {
              name: true,
              code: true,
              program_id: true,
              level_id: true,
            },
          },
        },
      }),
      termIds.length > 0
        ? this.db.semesterTemplateTerm.findMany({
            where: { id: { in: termIds } },
            select: {
              id: true,
              name: true,
              order_index: true,
              semester: { select: { order_index: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const semesterIds = Array.from(new Set(classes.map((c) => c.semester_id)));
    const semesters =
      semesterIds.length > 0
        ? await this.db.semester.findMany({
            where: { id: { in: semesterIds }, org_id: orgId },
            select: { id: true, name: true, start_date: true },
          })
        : [];

    const semesterById = new Map(semesters.map((s) => [s.id, s]));
    const termById = new Map(terms.map((t) => [t.id, t]));
    const termOrder = (termId: string): number => {
      const t = termById.get(termId);
      if (!t) return Number.MAX_SAFE_INTEGER;
      return t.semester.order_index * 1000 + t.order_index;
    };

    const result: StudentYearGradeClass[] = classes
      .map((cls) => {
        const termEntries: StudentYearGradeTerm[] = (
          gradesByClass.get(cls.id) ?? []
        )
          .map((g) => ({
            termId: g.term_id,
            termName: termById.get(g.term_id)?.name ?? 'Term',
            order: termOrder(g.term_id),
            finalScore: g.final_score,
            finalGrade: g.final_grade,
            isLocked: g.is_locked,
          }))
          .sort((a, b) => a.order - b.order);

        const semester = semesterById.get(cls.semester_id);

        return {
          classId: cls.id,
          subjectName: cls.subject.name,
          subjectCode: cls.subject.code ?? null,
          programId: cls.subject.program_id ?? null,
          levelId: cls.subject.level_id ?? null,
          semesterId: cls.semester_id,
          semesterName: semester?.name ?? null,
          semesterStartDate: semester?.start_date
            ? semester.start_date.toISOString()
            : null,
          outcome: outcomeByClass.get(cls.id) ?? null,
          average:
            termEntries.length > 0
              ? round2(mean(termEntries.map((t) => t.finalScore)))
              : null,
          terms: termEntries,
        };
      })
      .sort((a, b) => a.subjectName.localeCompare(b.subjectName));

    const classAverages = result
      .map((c) => c.average)
      .filter((v): v is number => v !== null);

    return {
      schoolYearId,
      overallAverage:
        classAverages.length > 0 ? round2(mean(classAverages)) : null,
      classes: result,
    };
  }
}