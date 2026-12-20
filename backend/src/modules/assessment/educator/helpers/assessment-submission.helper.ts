import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { AssessmentRepository } from '../../core/assessment-core.repository';
import { DatabaseService } from '@/core/database/database.provider';
import { parseInstant } from '@/commons/utils/datetime.util';
import {
  UpdateSubmissionStatusDto,
  AssignStudentsDto,
  ReopenAssessmentDto,
  GradeEssayDto,
} from '../../dto/assessment.dto';

@Injectable()
export class AssessmentSubmissionHelper {
  constructor(
    private readonly repo: AssessmentRepository,
    private readonly db: DatabaseService,
  ) {}

  async getSubmissions(assessment: any, orgId: string) {
    const enrollments = await this.db.enrollment.findMany({
      where: {
        class_id: assessment.class_id,
        org_id: orgId,
        status: { not: 'removed' },
      },
      select: { student_id: true },
    });
    const studentIds = enrollments.map((e) => e.student_id);
    if (!studentIds.length) return [];

    const profiles = await this.db.profile.findMany({
      where: { account_id: { in: studentIds } },
      select: {
        account_id: true,
        full_name: true,
        account: { select: { email: true } },
      },
    });
    const profileMap = new Map(
      profiles.map((p) => [
        p.account_id,
        { name: p.full_name, email: p.account?.email ?? null },
      ]),
    );

    const submissions = await this.repo.findSubmissions(assessment.id, orgId);
    const submissionIds = submissions.map((s) => s.id);
    const answers = submissionIds.length
      ? await this.db.submissionAnswer.findMany({
          where: { submission_id: { in: submissionIds } },
          select: {
            id: true,
            submission_id: true,
            question_id: true,
            answer: true,
            is_correct: true,
          },
        })
      : [];

    const answerMap = new Map<string, typeof answers>();
    for (const a of answers) {
      const list = answerMap.get(a.submission_id) ?? [];
      list.push(a);
      answerMap.set(a.submission_id, list);
    }
    const subMap = new Map(submissions.map((s) => [s.student_id, s]));

    return studentIds.map((studentId) => {
      const profile = profileMap.get(studentId);
      const sub = subMap.get(studentId);
      const subAnswers = sub ? (answerMap.get(sub.id) ?? []) : [];
      return {
        id: sub?.id ?? `not_started_${studentId}`,
        assessment_id: assessment.id,
        student_id: studentId,
        student_name: profile?.name ?? 'Unknown',
        student_code: profile?.email ?? '',
        status: !sub ? 'not_started' : sub.status,
        score: sub?.score ?? null,
        manual_score: sub?.manual_score ?? null,
        total_points: assessment.total_items,
        is_published: assessment.is_published,
        essay_graded: false,
        answers: subAnswers.map((a) => ({
          id: a.id,
          questionId: a.question_id,
          answer: a.answer,
          isCorrect: a.is_correct,
        })),
        started_at: null,
        submitted_at: sub?.submitted_at ?? null,
        updated_at: sub?.submitted_at ?? null,
        system_section_score: sub?.system_section_score ?? null,
        manual_section_score: sub?.manual_section_score ?? null,
        is_missed: sub?.is_missed ?? false,
        is_exempted: sub?.is_exempted ?? false,
      };
    });
  }

  async updateSubmissionStatus(
    assessment: any,
    submissionId: string,
    orgId: string,
    dto: UpdateSubmissionStatusDto,
  ) {
    const [lock, existingSubmission] = await Promise.all([
      this.db.gradeLock.findUnique({
        where: { class_id: assessment.class_id },
        select: { is_locked: true },
      }),
      this.repo.findSubmissionById(submissionId),
    ]);
    if (lock?.is_locked) {
      throw new ForbiddenException(
        'Grades are locked. Unlock grades before making changes.',
      );
    }

    let submission =
      existingSubmission &&
      existingSubmission.assessment_id === assessment.id &&
      existingSubmission.org_id === orgId
        ? existingSubmission
        : null;
    const notStartedPrefix = 'not_started_';
    const notStartedStudentId =
      !submission && submissionId.startsWith(notStartedPrefix)
        ? submissionId.slice(notStartedPrefix.length)
        : null;
    const studentId = submission?.student_id ?? notStartedStudentId;
    if (!studentId) throw new NotFoundException('Submission not found.');

    const gradeLockPromise = assessment.term_id
      ? this.db.grade.findUnique({
          where: {
            org_id_student_id_class_id_term_id: {
              org_id: orgId,
              student_id: studentId,
              class_id: assessment.class_id,
              term_id: assessment.term_id,
            },
          },
          select: { is_locked: true },
        })
      : Promise.resolve(null);

    if (!submission) {
      const [grade, enrollment] = await Promise.all([
        gradeLockPromise,
        this.db.enrollment.findFirst({
          where: {
            class_id: assessment.class_id,
            org_id: orgId,
            student_id: studentId,
            status: { not: 'removed' },
          },
          select: { student_id: true },
        }),
      ]);
      if (grade?.is_locked) {
        throw new ForbiddenException(
          'This student\u2019s grade is locked. Unlock grades before making changes.',
        );
      }
      if (!enrollment) {
        throw new NotFoundException('Student not enrolled in this class.');
      }

      submission = await this.db.submission.upsert({
        where: {
          assessment_id_student_id: {
            assessment_id: assessment.id,
            student_id: studentId,
          },
        },
        update: {},
        create: {
          org_id: orgId,
          assessment_id: assessment.id,
          student_id: studentId,
          status: 'draft',
        },
      });
    } else {
      const grade = await gradeLockPromise;
      if (grade?.is_locked) {
        throw new ForbiddenException(
          'This student\u2019s grade is locked. Unlock grades before making changes.',
        );
      }
    }

    if (dto.status === 'custom' && dto.manualScore === undefined) {
      throw new BadRequestException(
        'manualScore is required for custom status.',
      );
    }

    if (dto.status === 'exempted') {
      return this.db.submission.update({
        where: { id: submission.id },
        data: {
          status: 'exempted',
          is_exempted: true,
          is_missed: false,
          score: 0,
          manual_score: null,
        },
      });
    }

    if (dto.status === 'missed') {
      return this.db.submission.update({
        where: { id: submission.id },
        data: {
          status: 'custom',
          is_missed: true,
          is_exempted: false,
          score: 0,
          manual_score: null,
        },
      });
    }

    return this.db.submission.update({
      where: { id: submission.id },
      data: {
        status: 'custom',
        is_missed: false,
        is_exempted: false,
        manual_score: dto.manualScore,
      },
    });
  }

  async gradeEssay(assessment: any, submissionId: string, dto: GradeEssayDto) {
    const submission = await this.repo.findSubmissionById(submissionId);
    if (!submission || submission.assessment_id !== assessment.id)
      throw new NotFoundException('Submission not found.');
    return this.repo.gradeEssay(submissionId, dto.score, dto.score);
  }

  async assignStudents(assessment: any, orgId: string, dto: AssignStudentsDto) {
    for (const studentId of dto.studentIds) {
      await this.repo
        .upsertSubmission({
          orgId,
          assessmentId: assessment.id,
          studentId,
          status: 'draft',
        })
        .catch(() => {});
    }
    return { success: true, assigned: dto.studentIds.length };
  }

  async reopen(assessment: any, orgId: string, dto: ReopenAssessmentDto) {
    // TICK-INFRA-017: DTO already guarantees Z/offset via @IsInstant.
    const reopenedUntil = parseInstant(dto.reopenedUntil);
    for (const studentId of dto.studentIds) {
      const existing = await this.repo.findSubmissionByStudent(
        assessment.id,
        studentId,
      );
      if (existing) {
        await this.db.submissionAnswer.deleteMany({
          where: { submission_id: existing.id },
        });
        await this.db.submission.update({
          where: { id: existing.id },
          data: {
            status: 'draft',
            score: null,
            manual_score: null,
            submitted_at: null,
            reopened_until: reopenedUntil,
          },
        });
      } else {
        await this.db.submission.create({
          data: {
            org_id: orgId,
            assessment_id: assessment.id,
            student_id: studentId,
            status: 'draft',
            reopened_until: reopenedUntil,
          },
        });
      }
    }
    return { success: true, reopened: dto.studentIds.length };
  }
}