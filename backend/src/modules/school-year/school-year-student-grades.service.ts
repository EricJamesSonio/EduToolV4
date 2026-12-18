import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '@/core/database/database.provider';
import {
  StudentYearGradeClass,
  StudentYearGradeSemester,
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
      return { schoolYearId, overallAverage: null, semesters: [], classes: [] };
    }

    const termIds = Array.from(new Set(gradeRows.map((g) => g.term_id)));

    const [classes, gradedTerms] = await Promise.all([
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
            select: { id: true, name: true, order_index: true },
          })
        : Promise.resolve([]),
    ]);

    const semesterIds = Array.from(new Set(classes.map((c) => c.semester_id)));
    const semesterRows =
      semesterIds.length > 0
        ? await this.db.semester.findMany({
            where: { id: { in: semesterIds }, org_id: orgId },
            select: {
              id: true,
              name: true,
              start_date: true,
              templateSemester: {
                select: {
                  terms: {
                    select: { id: true, name: true, order_index: true },
                    orderBy: { order_index: 'asc' },
                  },
                },
              },
            },
          })
        : [];

    const semesterById = new Map(semesterRows.map((s) => [s.id, s]));

    const termById = new Map<string, { name: string; order: number }>();
    for (const t of gradedTerms) {
      termById.set(t.id, { name: t.name, order: t.order_index });
    }
    for (const s of semesterRows) {
      for (const t of s.templateSemester?.terms ?? []) {
        termById.set(t.id, { name: t.name, order: t.order_index });
      }
    }

    const semesters: StudentYearGradeSemester[] = semesterRows
      .map((s) => ({
        id: s.id,
        name: s.name,
        startDate: s.start_date ? s.start_date.toISOString() : null,
        terms: (s.templateSemester?.terms ?? []).map((t) => ({
          termId: t.id,
          termName: t.name,
          order: t.order_index,
        })),
      }))
      .sort((a, b) => {
        const x = a.startDate ? new Date(a.startDate).getTime() : Infinity;
        const y = b.startDate ? new Date(b.startDate).getTime() : Infinity;
        return x - y || a.name.localeCompare(b.name);
      });

    const result: StudentYearGradeClass[] = classes
      .map((cls) => {
        const termEntries: StudentYearGradeTerm[] = (
          gradesByClass.get(cls.id) ?? []
        )
          .map((g) => {
            const term = termById.get(g.term_id);
            return {
              termId: g.term_id,
              termName: term?.name ?? 'Term',
              order: term?.order ?? Number.MAX_SAFE_INTEGER,
              finalScore: g.final_score,
              finalGrade: g.final_grade,
              isLocked: g.is_locked,
            };
          })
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
      semesters,
      classes: result,
    };
  }
}