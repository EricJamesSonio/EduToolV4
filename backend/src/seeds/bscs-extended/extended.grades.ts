import { db } from '../domain/db';
import {
  addDaysToCalendarDate,
  zonedTimeToUtc,
} from '../../commons/utils/datetime.util';
import {
  GradeCoreService,
  type GradeRange,
  type SchemeCategory,
} from '../../modules/grade/core/grade-core.service';
import { resolveAssessmentInclusion } from '../../modules/grade/core/assessment-inclusion.util';
import {
  startedTerms,
  type DemoClass,
  type DemoContext,
} from './extended.activity';

const core = new GradeCoreService();

export async function seedGrades(
  ctx: DemoContext,
  cls: DemoClass,
  ranges: GradeRange[],
): Promise<number> {
  const scheme = await db.gradingScheme.findFirst({
    where: { class_id: cls.id, org_id: ctx.orgId },
    include: { components: true },
  });
  if (!scheme) {
    throw new Error(`Class ${cls.subjectCode} has no grading scheme.`);
  }
  const categories: SchemeCategory[] = scheme.components.map((c) => ({
    name: c.name,
    type: c.type,
    weight: c.weight,
    maxScore: c.max_score,
  }));

  const [enrollments, overrides] = await Promise.all([
    db.enrollment.findMany({
      where: { class_id: cls.id, org_id: ctx.orgId, status: 'active' },
      select: { student_id: true, created_at: true },
    }),
    db.assessmentGradingOverride.findMany({
      where: { org_id: ctx.orgId, assessment: { class_id: cls.id } },
    }),
  ]);

  let saved = 0;

  for (const term of startedTerms(ctx)) {
    const [assessments, submissions, manuals, existing] = await Promise.all([
      db.assessment.findMany({
        where: {
          org_id: ctx.orgId,
          class_id: cls.id,
          term_id: term.id,
          deleted_at: null,
        },
      }),
      db.submission.findMany({
        where: {
          org_id: ctx.orgId,
          assessment: { class_id: cls.id, term_id: term.id },
        },
        include: { assessment: { select: { grading_mode: true } } },
      }),
      db.manualScore.findMany({
        where: { org_id: ctx.orgId, class_id: cls.id, term_id: term.id },
      }),
      db.grade.findMany({
        where: { org_id: ctx.orgId, class_id: cls.id, term_id: term.id },
        select: { student_id: true, is_locked: true },
      }),
    ]);

    const closed = assessments.filter((a) => !a.end_date || a.end_date < ctx.now);
    const locked = new Set(
      existing.filter((g) => g.is_locked).map((g) => g.student_id),
    );
    const completed = term.endDay < ctx.today;
    const lockTime = zonedTimeToUtc(
      addDaysToCalendarDate(term.endDay, 3),
      '17:00',
    );
    const lockedAt = lockTime > ctx.now ? ctx.now : lockTime;

    for (const enrollment of enrollments) {
      const studentId = enrollment.student_id;
      if (locked.has(studentId)) continue;

      const excludedAssessmentIds = new Set(
        closed
          .filter(
            (a) =>
              !resolveAssessmentInclusion({
                assessmentEffectiveDate: a.release_date ?? a.created_at,
                enrollmentDate: enrollment.created_at,
                override:
                  overrides.find(
                    (o) =>
                      o.assessment_id === a.id && o.student_id === studentId,
                  ) ?? null,
                assessmentDeletedAt: a.deleted_at,
              }).included,
          )
          .map((a) => a.id),
      );

      const finalScore = core.computeWeightedScore(
        submissions.filter((s) => s.student_id === studentId),
        manuals.filter((m) => m.student_id === studentId),
        closed,
        categories,
        { excludedAssessmentIds },
      );

      const data = {
        final_score: finalScore,
        final_grade: core.resolveGrade(finalScore, ranges),
        is_locked: completed,
        locked_at: completed ? lockedAt : null,
      };

      await db.grade.upsert({
        where: {
          org_id_student_id_class_id_term_id: {
            org_id: ctx.orgId,
            student_id: studentId,
            class_id: cls.id,
            term_id: term.id,
          },
        },
        update: data,
        create: {
          org_id: ctx.orgId,
          student_id: studentId,
          class_id: cls.id,
          term_id: term.id,
          ...data,
        },
      });
      saved += 1;
    }
  }
  return saved;
}