import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { DatabaseService } from '@/core/database/database.provider';
import { AcademicHistoryService } from '../academic-history/academic-history.service';

type AssessmentState =
  | 'submitted'
  | 'in_progress'
  | 'exempted'
  | 'missed'
  | 'upcoming'
  | 'not_taken';

interface SubmissionLike {
  status: string;
  is_missed: boolean;
  is_exempted: boolean;
}

interface AssessmentLike {
  release_date: Date | null;
  end_date: Date | null;
}

function deriveState(
  sub: SubmissionLike | undefined,
  assessment: AssessmentLike,
  now: Date,
): AssessmentState {
  if (sub) {
    if (sub.is_exempted || sub.status === 'exempted') return 'exempted';
    if (sub.is_missed) return 'missed';
    if (sub.status === 'submitted' || sub.status === 'custom') {
      return 'submitted';
    }
    if (sub.status === 'draft') return 'in_progress';
  }
  if (assessment.release_date && assessment.release_date > now) {
    return 'upcoming';
  }
  if (assessment.end_date && assessment.end_date < now) return 'missed';
  return 'not_taken';
}

function computeMaxScore(
  gradingMode: string,
  totalItems: number,
  manualMaxScore: number | null,
): number | null {
  if (gradingMode === 'manual') return manualMaxScore;
  if (gradingMode === 'hybrid') return totalItems + (manualMaxScore ?? 0);
  return totalItems;
}

@Injectable()
export class ClassStudentInsightService {
  constructor(
    private readonly db: DatabaseService,
    private readonly academicHistory: AcademicHistoryService,
  ) {}

  async getInsight(
    classId: string,
    studentId: string,
    orgId: string,
    actorId: string,
    role: string,
  ) {
    const cls = await this.db.class.findFirst({
      where: { id: classId, org_id: orgId, deleted_at: null },
      include: { subject: { select: { name: true } } },
    });
    if (!cls) throw new NotFoundException('Class not found.');

    if (role === 'educator' && cls.educator_id !== actorId) {
      throw new ForbiddenException('You do not teach this class.');
    }

    const enrollment = await this.db.enrollment.findFirst({
      where: {
        class_id: classId,
        student_id: studentId,
        org_id: orgId,
        status: { not: 'removed' },
      },
      select: { id: true },
    });
    if (!enrollment) {
      throw new NotFoundException('Student is not enrolled in this class.');
    }

    const account = await this.db.account.findFirst({
      where: { id: studentId, org_id: orgId, role: 'student' },
      include: { profile: { select: { full_name: true } } },
    });
    if (!account) throw new NotFoundException('Student not found.');

    const now = new Date();

    const [enrollments, timeline, assessments, grades, sessions] =
      await Promise.all([
        this.db.enrollment.findMany({
          where: {
            student_id: studentId,
            org_id: orgId,
            class: { deleted_at: null },
          },
          include: {
            class: {
              include: {
                subject: { select: { id: true, name: true } },
                educator: {
                  include: { profile: { select: { full_name: true } } },
                },
                schoolYear: { select: { name: true } },
              },
            },
          },
          orderBy: { created_at: 'desc' },
        }),
        this.academicHistory.getTimeline(studentId, orgId, undefined, 'desc'),
        this.db.assessment.findMany({
          where: { class_id: classId, org_id: orgId, deleted_at: null },
          orderBy: { created_at: 'asc' },
        }),
        this.db.grade.findMany({
          where: { class_id: classId, student_id: studentId, org_id: orgId },
        }),
        this.db.attendanceSession.findMany({
          where: { class_id: classId },
          orderBy: [{ week_number: 'asc' }, { sub_index: 'asc' }],
        }),
      ]);

    const semesterIds = [...new Set(enrollments.map((e) => e.class.semester_id))];
    const termIds = [
      ...new Set([
        ...assessments.map((a) => a.term_id),
        ...grades.map((g) => g.term_id),
      ]),
    ];

    const [semesters, terms, submissions, attendanceRecords] =
      await Promise.all([
        semesterIds.length
          ? this.db.semester.findMany({
              where: { id: { in: semesterIds } },
              select: { id: true, name: true },
            })
          : Promise.resolve([]),
        termIds.length
          ? this.db.term.findMany({
              where: { id: { in: termIds } },
              select: { id: true, name: true, order_index: true },
            })
          : Promise.resolve([]),
        assessments.length
          ? this.db.submission.findMany({
              where: {
                student_id: studentId,
                assessment_id: { in: assessments.map((a) => a.id) },
              },
            })
          : Promise.resolve([]),
        sessions.length
          ? this.db.attendanceRecord.findMany({
              where: {
                student_id: studentId,
                session_id: { in: sessions.map((s) => s.id) },
              },
            })
          : Promise.resolve([]),
      ]);

    const semesterName = new Map(semesters.map((s) => [s.id, s.name]));
    const termById = new Map(terms.map((t) => [t.id, t]));
    const submissionByAssessment = new Map(
      submissions.map((s) => [s.assessment_id, s]),
    );
    const recordBySession = new Map(
      attendanceRecords.map((r) => [r.session_id, r.status]),
    );

    const classes = enrollments.map((e) => ({
      enrollmentId: e.id,
      classId: e.class_id,
      subjectName: e.class.subject?.name ?? 'Unknown subject',
      educatorName: e.class.educator?.profile?.full_name ?? null,
      schoolYearName: e.class.schoolYear?.name ?? null,
      semesterName: semesterName.get(e.class.semester_id) ?? null,
      status: e.status,
      outcome: e.outcome ?? null,
      isCurrent: e.class_id === classId,
    }));

    const assessmentRows = assessments.map((a) => {
      const sub = submissionByAssessment.get(a.id);
      const state = deriveState(sub, a, now);
      const fallbackTitle = a.type.charAt(0).toUpperCase() + a.type.slice(1);
      return {
        id: a.id,
        title: a.title ?? fallbackTitle,
        type: a.type,
        state,
        score: sub ? (sub.score ?? sub.manual_score ?? null) : null,
        maxScore: computeMaxScore(
          a.grading_mode,
          a.total_items,
          a.manual_max_score,
        ),
        releaseDate: a.release_date,
        endDate: a.end_date,
        submittedAt: sub?.submitted_at ?? null,
        termName: termById.get(a.term_id)?.name ?? null,
        weekNumber: a.week_number,
        isPublished: a.is_published,
      };
    });

    const submittedCount = assessmentRows.filter(
      (a) => a.state === 'submitted',
    ).length;
    const doneStates: AssessmentState[] = ['submitted', 'exempted'];
    const pendingCount = assessmentRows.filter(
      (a) => !doneStates.includes(a.state),
    ).length;

    const gradeRows = [...grades]
      .sort(
        (a, b) =>
          (termById.get(a.term_id)?.order_index ?? 0) -
          (termById.get(b.term_id)?.order_index ?? 0),
      )
      .map((g) => ({
        termId: g.term_id,
        termName: termById.get(g.term_id)?.name ?? 'Term',
        finalScore: g.final_score,
        finalGrade: g.final_grade,
        isLocked: g.is_locked,
      }));

    const attendanceRows = sessions.map((s) => ({
      sessionId: s.id,
      date: s.date,
      weekNumber: s.week_number,
      subIndex: s.sub_index,
      status: recordBySession.get(s.id) ?? null,
    }));

    const summary = {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      unmarked: 0,
    };
    for (const row of attendanceRows) {
      if (row.status) summary[row.status] += 1;
      else if (row.date <= now) summary.unmarked += 1;
    }

    const code = account.email.split('@')[0];

    return {
      student: {
        id: account.id,
        name: account.profile?.full_name ?? code,
        code,
        email: account.email,
      },
      currentClass: {
        id: cls.id,
        subjectName: cls.subject?.name ?? 'Unknown subject',
      },
      classes,
      timeline,
      assessments: assessmentRows,
      assessmentSummary: {
        total: assessmentRows.length,
        submitted: submittedCount,
        pending: pendingCount,
      },
      grades: gradeRows,
      attendance: { summary, records: attendanceRows },
    };
  }
}