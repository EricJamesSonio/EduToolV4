// src/modules/grade/grade.repository.ts
import { Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/core/database/database.provider';
import { Prisma } from '@prisma/client';

type GradingSchemeWithComponents = Prisma.GradingSchemeGetPayload<{
  include: { components: true };
}>;
@Injectable()
export class GradeRepository {
  constructor(private db: DatabaseService) {}

  // ───────── FIND / QUERY ─────────

  async findByClass(classId: string, orgId: string) {
    return this.db.grade.findMany({
      where: {
        class_id: classId,
        org_id: orgId,
      },
    });
  }

  /**
   * Batched variant of findByClass for transcript-style fan-out: one query
   * for many classes instead of one findByClass per enrollment.
   */
  async findByClasses(classIds: string[], orgId: string) {
    if (classIds.length === 0) return [];
    return this.db.grade.findMany({
      where: {
        class_id: { in: classIds },
        org_id: orgId,
      },
    });
  }

  async findByClassAndTerm(classId: string, termId: string, orgId: string) {
    return this.db.grade.findMany({
      where: {
        class_id: classId,
        term_id: termId,
        org_id: orgId,
      },
    });
  }

  async findByStudent(
    studentId: string,
    classId: string,
    termId: string,
    orgId: string,
  ) {
    return this.db.grade.findFirst({
      where: {
        student_id: studentId,
        class_id: classId,
        term_id: termId,
        org_id: orgId,
      },
    });
  }

  // ───────── UPSERT GRADE ─────────

  async upsert(data: {
    orgId: string;
    studentId: string;
    classId: string;
    termId: string;
    finalScore: number;
    finalGrade: string;
  }) {
    return this.db.grade.upsert({
      where: {
        org_id_student_id_class_id_term_id: {
          org_id: data.orgId,
          student_id: data.studentId,
          class_id: data.classId,
          term_id: data.termId,
        },
      },
      update: {
        final_score: data.finalScore,
        final_grade: data.finalGrade,
      },
      create: {
        org_id: data.orgId,
        student_id: data.studentId,
        class_id: data.classId,
        term_id: data.termId,
        final_score: data.finalScore,
        final_grade: data.finalGrade,
      },
    });
  }

  // ───────── BATCH SAVE (Perf Phase 2) ─────────

  /**
   * Persist a whole class-term compute in bulk: chunked $transaction batches
   * of upserts (one round trip per chunk instead of one per student).
   *
   * Default is pure overwrite semantics — identical to looping upsert().
   *
   * TICK-GRADE-004 (business-logic change, NOT perf): with
   * `{ skipLocked: true }`, rows whose existing grade is locked are left
   * untouched (single batched lock check) and reported as skippedLocked —
   * mirroring the recomputeStudentGrade locked-skip guard. Bulk compute
   * previously overwrote locked grades.
   * New callers must use this instead of looping upsert().
   */
  async saveComputedGrades(
    args: {
      orgId: string;
      classId: string;
      termId: string;
      rows: Array<{
        studentId: string;
        finalScore: number;
        finalGrade: string;
      }>;
    },
    options?: { skipLocked?: boolean },
  ): Promise<{ computed: number; skippedLocked: number }> {
    if (args.rows.length === 0) {
      return { computed: 0, skippedLocked: 0 };
    }

    let writable = args.rows;
    if (options?.skipLocked) {
      const existing = await this.db.grade.findMany({
        where: {
          org_id: args.orgId,
          class_id: args.classId,
          term_id: args.termId,
        },
        select: { student_id: true, is_locked: true },
      });
      const lockedIds = new Set(
        existing.filter((g) => g.is_locked).map((g) => g.student_id),
      );
      writable = args.rows.filter((r) => !lockedIds.has(r.studentId));
    }

    const CHUNK_SIZE = 50;
    for (let i = 0; i < writable.length; i += CHUNK_SIZE) {
      const chunk = writable.slice(i, i + CHUNK_SIZE).map((r) =>
        this.db.grade.upsert({
          where: {
            org_id_student_id_class_id_term_id: {
              org_id: args.orgId,
              student_id: r.studentId,
              class_id: args.classId,
              term_id: args.termId,
            },
          },
          update: {
            final_score: r.finalScore,
            final_grade: r.finalGrade,
          },
          create: {
            org_id: args.orgId,
            student_id: r.studentId,
            class_id: args.classId,
            term_id: args.termId,
            final_score: r.finalScore,
            final_grade: r.finalGrade,
          },
        }),
      );
      await this.db.$transaction(chunk);
    }

    return {
      computed: writable.length,
      skippedLocked: args.rows.length - writable.length,
    };
  }

  // ───────── LOCK / UNLOCK ─────────

  async publishByClass(classId: string, orgId: string) {
    return this.db.grade.updateMany({
      where: { class_id: classId, org_id: orgId },
      data: { is_locked: true, locked_at: new Date() },
    });
  }

  async unlockByClass(classId: string, orgId: string) {
    return this.db.grade.updateMany({
      where: { class_id: classId, org_id: orgId },
      data: { is_locked: false, locked_at: null },
    });
  }

  async publishByStudent(studentId: string, termId: string, orgId: string) {
    return this.db.grade.updateMany({
      where: { student_id: studentId, term_id: termId, org_id: orgId },
      data: { is_locked: true, locked_at: new Date() },
    });
  }

  async unlockByStudent(studentId: string, termId: string, orgId: string) {
    return this.db.grade.updateMany({
      where: { student_id: studentId, term_id: termId, org_id: orgId },
      data: { is_locked: false, locked_at: null },
    });
  }

  // ───────── ASSESSMENTS (for computation) ─────────

  async findAssessmentsForTerm(classId: string, termId: string, orgId: string) {
    return this.db.assessment.findMany({
      where: {
        org_id: orgId,
        class_id: classId,
        term_id: termId,
        deleted_at: null,
      },
      select: {
        id: true,
        type: true,
        title: true,
        total_items: true,
        grading_mode: true,
        show_breakdown: true,
        is_published: true,
        manual_max_score: true,
        release_date: true,
        created_at: true,
      },
      orderBy: { created_at: 'asc' },
    });
  }

  async registerAssessmentForAllStudents(
    assessmentId: string,
    classId: string,
    orgId: string,
  ) {
    const enrollments = await this.db.enrollment.findMany({
      where: { class_id: classId, org_id: orgId, status: 'active' },
      select: { student_id: true },
    });
    if (enrollments.length === 0) return 0;

    const existing = await this.db.submission.findMany({
      where: { assessment_id: assessmentId },
      select: { student_id: true },
    });
    const existingIds = new Set(existing.map((s: any) => s.student_id));

    const newSubs: any[] = enrollments
      .filter((e) => !existingIds.has(e.student_id))
      .map((e) => ({
        org_id: orgId,
        assessment_id: assessmentId,
        student_id: e.student_id,
        status: 'draft',
        score: null,
        manual_score: null,
        submitted_at: null,
      }));

    if (newSubs.length > 0) {
      await this.db.submission.createMany({ data: newSubs });
    }
    return newSubs.length;
  }

  // ───────── SUBMISSIONS (for computation) ─────────

  async findSubmissionsForTerm(
    classId: string,
    termId: string,
    orgId: string,
    studentId?: string,
  ) {
    return this.db.submission.findMany({
      where: {
        org_id: orgId,
        ...(studentId ? { student_id: studentId } : {}),
        assessment: {
          class_id: classId,
          term_id: termId,
        },
      },
      include: {
        assessment: {
          select: {
            id: true,
            type: true,
            title: true,
            total_items: true,
            term_id: true,
            grading_mode: true,
            created_at: true,
          },
        },
      },
    });
  }

  // ───────── GRADING SCHEME (for weights) ─────────

  async findGradingSchemeForClass(
    classId: string,
    orgId: string,
  ): Promise<GradingSchemeWithComponents | null> {
    const classScheme = await this.db.gradingScheme.findFirst({
      where: { class_id: classId, org_id: orgId },
      include: { components: true },
    });
    if (classScheme) return classScheme;

    return this.db.gradingScheme.findFirst({
      where: { org_id: orgId, is_default: true },
      include: { components: true },
    });
  }

  // ───────── GRADING SCALE ─────────

  async findGradingScale(
    programId: string,
    schoolYearId: string,
    orgId: string,
  ) {
    const assignment = await this.db.gradingScaleAssignment.findFirst({
      where: {
        org_id: orgId,
        program_id: programId,
        school_year_id: schoolYearId,
      },
      include: { grading_scale: true },
    });
    return assignment?.grading_scale ?? null;
  }

  // ───────── CLASS INFO ─────────

  async findClassWithSubject(classId: string, orgId: string) {
    return this.db.class.findFirst({
      where: { id: classId, org_id: orgId, deleted_at: null },
      include: {
        enrollments: {
          where: { status: 'active' },
          select: { student_id: true },
        },
      },
    });
  }

  // Class-level enrollment dates — Enrollment.created_at is "when did this
  // student enroll into the class", the field GradeCoreService needs for the
  // late-enrollment exclusion rule. Always org-scoped.
  async findEnrollmentDatesByClass(
    classId: string,
    orgId: string,
    studentId?: string,
  ): Promise<{ student_id: string; created_at: Date }[]> {
    return this.db.enrollment.findMany({
      where: {
        class_id: classId,
        org_id: orgId,
        status: 'active',
        ...(studentId ? { student_id: studentId } : {}),
      },
      select: { student_id: true, created_at: true },
    });
  }

  // Educator inclusion/exclusion overrides for every assessment in a class.
  // Always org-scoped per the Phase 1 constraint.
  async findGradingOverridesByClass(
    classId: string,
    orgId: string,
    studentId?: string,
  ) {
    return this.db.assessmentGradingOverride.findMany({
      where: {
        org_id: orgId,
        ...(studentId ? { student_id: studentId } : {}),
        assessment: { class_id: classId },
      },
    });
  }

  // ───────── OVERRIDE API (Phase 3) ─────────

  // Every non-deleted assessment in a class across all terms, with the dates
  // needed to resolve effective date and status. Org-scoped.
  async findClassAssessments(classId: string, orgId: string) {
    return this.db.assessment.findMany({
      where: { class_id: classId, org_id: orgId, deleted_at: null },
      select: {
        id: true,
        title: true,
        type: true,
        term_id: true,
        total_items: true,
        grading_mode: true,
        release_date: true,
        end_date: true,
        created_at: true,
      },
      orderBy: { created_at: 'asc' },
    });
  }

  // Active enrollment row for a student in a class (soft-deleted rows are
  // excluded by filtering status). Org-scoped.
  async getActiveEnrollment(classId: string, studentId: string, orgId: string) {
    return this.db.enrollment.findFirst({
      where: {
        class_id: classId,
        student_id: studentId,
        org_id: orgId,
        status: 'active',
      },
    });
  }

  async findAssessmentOverride(
    assessmentId: string,
    studentId: string,
    orgId: string,
  ) {
    return this.db.assessmentGradingOverride.findFirst({
      where: {
        assessment_id: assessmentId,
        student_id: studentId,
        org_id: orgId,
      },
    });
  }

  async findAssessmentInClass(
    assessmentId: string,
    classId: string,
    orgId: string,
  ) {
    return this.db.assessment.findFirst({
      where: {
        id: assessmentId,
        class_id: classId,
        org_id: orgId,
        deleted_at: null,
      },
      select: { id: true, title: true },
    });
  }

  async upsertAssessmentOverride(data: {
    orgId: string;
    assessmentId: string;
    studentId: string;
    include: boolean;
    reason?: string | null;
    createdBy: string;
  }) {
    return this.db.assessmentGradingOverride.upsert({
      where: {
        assessment_id_student_id: {
          assessment_id: data.assessmentId,
          student_id: data.studentId,
        },
      },
      create: {
        org_id: data.orgId,
        assessment_id: data.assessmentId,
        student_id: data.studentId,
        include: data.include,
        reason: data.reason ?? null,
        created_by: data.createdBy,
      },
      update: {
        include: data.include,
        reason: data.reason ?? null,
        created_by: data.createdBy,
      },
    });
  }

  async deleteAssessmentOverride(
    assessmentId: string,
    studentId: string,
    orgId: string,
  ) {
    return this.db.assessmentGradingOverride.deleteMany({
      where: {
        assessment_id: assessmentId,
        student_id: studentId,
        org_id: orgId,
      },
    });
  }

  // A student's submissions across every assessment in a class. Org-scoped.
  async findSubmissionsByStudentInClass(
    classId: string,
    studentId: string,
    orgId: string,
  ) {
    return this.db.submission.findMany({
      where: {
        org_id: orgId,
        student_id: studentId,
        assessment: { class_id: classId, deleted_at: null },
      },
      include: {
        assessment: {
          select: {
            id: true,
            type: true,
            title: true,
            term_id: true,
            total_items: true,
            grading_mode: true,
            release_date: true,
            end_date: true,
            created_at: true,
          },
        },
      },
    });
  }

  /**
   * Lean class-wide submissions for readiness-style sweeps: only the fields
   * the missing-submission check reads, one query for the whole class
   * instead of one per term.
   */
  async findSubmissionsForClass(classId: string, orgId: string) {
    return this.db.submission.findMany({
      where: {
        org_id: orgId,
        assessment: { class_id: classId, deleted_at: null },
      },
      select: {
        student_id: true,
        assessment_id: true,
        status: true,
      },
    });
  }

  async findSubjectLevel(subjectId: string, orgId: string) {
    return this.db.subject.findFirst({
      where: { id: subjectId, org_id: orgId },
      select: { level_id: true, program_id: true },
    });
  }

  async findSemestersBySchoolYear(schoolYearId: string) {
    return this.db.semester.findMany({
      where: { school_year_id: schoolYearId },
      orderBy: { start_date: 'asc' },
    });
  }

  async findTemplateTermsByClass(classId: string, orgId: string) {
    // Get the class → subject → program → semester template assignment → terms with date ranges
    const cls = await this.db.class.findFirst({
      where: { id: classId, org_id: orgId, deleted_at: null },
      select: { subject_id: true, semester_id: true },
    });
    if (!cls) return [];

    const subject = await this.db.subject.findFirst({
      where: { id: cls.subject_id },
      select: { program_id: true },
    });
    if (!subject?.program_id) return [];

    const assignment = await this.db.programSemesterAssignment.findUnique({
      where: { program_id: subject.program_id },
      include: {
        template: {
          include: {
            semesters: {
              orderBy: { order_index: 'asc' },
              include: {
                terms: { orderBy: { order_index: 'asc' } },
              },
            },
          },
        },
        termDates: true,
      },
    });
    if (!assignment) return [];

    // Scope to the class's actual semester date range
    let classSemStart: Date | null = null;
    let classSemEnd: Date | null = null;
    if (cls.semester_id) {
      const actualSem = await this.db.semester.findUnique({
        where: { id: cls.semester_id },
        select: { start_date: true, end_date: true },
      });
      if (actualSem) {
        classSemStart = actualSem.start_date;
        classSemEnd = actualSem.end_date;
      }
    }

    const termDatesMap = new Map<string, { start: Date; end: Date }>();
    for (const td of assignment.termDates) {
      termDatesMap.set(td.term_id, {
        start: new Date(td.start_date),
        end: new Date(td.end_date),
      });
    }

    const result: {
      id: string;
      name: string;
      semesterName: string;
      semesterIndex: number;
    }[] = [];

    for (let si = 0; si < assignment.template.semesters.length; si++) {
      const sem = assignment.template.semesters[si];

      // Filter to semesters overlapping the class's actual semester
      if (classSemStart && classSemEnd) {
        const semDates = sem.terms
          .map((t) => termDatesMap.get(t.id))
          .filter(Boolean) as { start: Date; end: Date }[];

        if (semDates.length === 0) continue;

        const semStart = new Date(
          Math.min(...semDates.map((d) => d.start.getTime())),
        );
        const semEnd = new Date(
          Math.max(...semDates.map((d) => d.end.getTime())),
        );

        if (semEnd < classSemStart || semStart > classSemEnd) continue;
      }

      for (const term of sem.terms) {
        result.push({
          id: term.id,
          name: term.name,
          semesterName: sem.name,
          semesterIndex: si + 1,
        });
      }
    }

    return result;
  }

  // ───────── MANUAL SCORES ─────────

  async findManualScores(
    classId: string,
    termId: string,
    orgId: string,
    studentId?: string,
    termIds?: string[],
  ) {
    return this.db.manualScore.findMany({
      where: {
        class_id: classId,
        // Perf Phase 3: optional multi-term fetch so single-student views can
        // load all terms in one query instead of one per term.
        ...(termIds && termIds.length > 0 ? { term_id: { in: termIds } } : { term_id: termId }),
        org_id: orgId,
        ...(studentId ? { student_id: studentId } : {}),
      },
    });
  }

  async upsertManualScore(data: {
    orgId: string;
    classId: string;
    studentId: string;
    termId: string;
    category: string;
    score: number;
  }) {
    return this.db.manualScore.upsert({
      where: {
        org_id_class_id_student_id_term_id_category: {
          org_id: data.orgId,
          class_id: data.classId,
          student_id: data.studentId,
          term_id: data.termId,
          category: data.category,
        },
      },
      update: { score: data.score },
      create: {
        org_id: data.orgId,
        class_id: data.classId,
        student_id: data.studentId,
        term_id: data.termId,
        category: data.category,
        score: data.score,
      },
    });
  }

  // ───────── TERMS ─────────

  async findTermsBySemester(semesterId: string) {
    const semester = await this.db.semester.findUnique({
      where: { id: semesterId },
      include: { terms: { orderBy: { order_index: 'asc' } } },
    });
    return semester?.terms ?? [];
  }

  async setAssessmentVisibility(assessmentId: string, showBreakdown: boolean) {
    return this.db.assessment.update({
      where: { id: assessmentId },
      data: { show_breakdown: showBreakdown },
    });
  }

  async findStudentProfiles(
    studentIds: string[],
  ): Promise<Map<string, { name: string; code: string }>> {
    const accounts = await this.db.account.findMany({
      where: { id: { in: studentIds } },
      include: { profile: true },
    });

    const map = new Map<string, { name: string; code: string }>();
    for (const account of accounts) {
      const meta = (account.profile?.metadata ?? {}) as Record<string, any>;
      map.set(account.id, {
        name: account.profile?.full_name ?? 'Unknown',
        code: meta.studentId ?? '',
      });
    }
    return map;
  }
}
