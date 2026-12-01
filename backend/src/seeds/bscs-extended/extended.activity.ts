import { Prisma } from '@prisma/client';

import { db } from '../domain/db';
import { seedId } from '../../modules/org-seeder/seed-id';
import {
  addDaysToCalendarDate,
  calendarDateOf,
  calendarDateToUtc,
  weekdayOccurrencesInZone,
  zonedTimeToUtc,
} from '../../commons/utils/datetime.util';
import {
  FALLBACK_GLOSSARY,
  GLOSSARY,
  type GlossaryEntry,
} from './extended.data';

export type DemoTerm = {
  id: string;
  name: string;
  startDay: string;
  endDay: string;
};

export type DemoClass = {
  id: string;
  subjectCode: string;
  subjectName: string;
  weekdays: number[];
  studentIds: string[];
};

export type DayRange = {
  from: string;
  to: string;
};

export type DemoContext = {
  orgId: string;
  today: string;
  now: Date;
  terms: DemoTerm[];
  blocked: DayRange[];
};

export type SessionRow = {
  id: string;
  day: string;
  week: number;
  subIndex: number;
};

type AssessmentKind = 'quiz' | 'activity' | 'project' | 'exam';

type Mode = 'system' | 'manual' | 'hybrid';

type AssessmentState = 'closed' | 'open' | 'upcoming';

type Spec = {
  key: string;
  title: string;
  type: AssessmentKind;
  mode: Mode;
  releaseDay: string;
  dueDay: string;
  systemItems: number;
  manualMax: number;
  offset: number;
};

type SeedQuestion = {
  id: string;
  type: string;
  text: string;
  correct: string | null;
  wrong: string;
  choices: string[] | null;
  manual: boolean;
  order: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0x5bd1e995);
  hash ^= hash >>> 15;
  return hash >>> 0;
}

function roll(key: string, size = 100): number {
  return hashString(key) % size;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function abilityOf(studentId: string): number {
  return 66 + roll(`${studentId}:ability`, 31);
}

function jitter(key: string, spread: number): number {
  return roll(key, spread * 2 + 1) - spread;
}

function earlier(a: string, b: string): string {
  return a < b ? a : b;
}

function later(a: string, b: string): string {
  return a > b ? a : b;
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (calendarDateToUtc(to).getTime() - calendarDateToUtc(from).getTime()) /
      DAY_MS,
  );
}

function glossaryFor(cls: DemoClass): GlossaryEntry[] {
  return GLOSSARY[cls.subjectCode] ?? FALLBACK_GLOSSARY;
}

export function startedTerms(ctx: DemoContext): DemoTerm[] {
  return ctx.terms.filter((t) => t.startDay <= ctx.today);
}

export async function seedSessions(
  ctx: DemoContext,
  cls: DemoClass,
): Promise<SessionRow[]> {
  const existing = await db.attendanceSession.findMany({
    where: { class_id: cls.id },
    select: { date: true, sub_index: true },
  });
  const taken = new Set(
    existing.map((s) => `${calendarDateOf(s.date)}:${s.sub_index}`),
  );
  const weekdays = [...cls.weekdays].sort((a, b) => a - b);
  const rows: Prisma.AttendanceSessionCreateManyInput[] = [];
  let week = 1;

  for (const term of ctx.terms) {
    for (let i = 0; i < weekdays.length; i++) {
      const subIndex = i + 1;
      const days = weekdayOccurrencesInZone(
        term.startDay,
        term.endDay,
        weekdays[i],
      );
      for (const day of days) {
        if (ctx.blocked.some((b) => day >= b.from && day <= b.to)) continue;
        const key = `${day}:${subIndex}`;
        if (!taken.has(key)) {
          taken.add(key);
          rows.push({
            id: seedId('att-session', cls.id, day, String(subIndex)),
            org_id: ctx.orgId,
            class_id: cls.id,
            date: calendarDateToUtc(day),
            week_number: week,
            sub_index: subIndex,
          });
        }
        week += 1;
      }
    }
  }

  if (rows.length > 0) {
    await db.attendanceSession.createMany({
      data: rows,
      skipDuplicates: true,
    });
  }

  const sessions = await db.attendanceSession.findMany({
    where: { class_id: cls.id },
    orderBy: [{ date: 'asc' }, { sub_index: 'asc' }],
  });

  return sessions.map((s) => ({
    id: s.id,
    day: calendarDateOf(s.date),
    week: s.week_number,
    subIndex: s.sub_index,
  }));
}

export async function seedLessons(
  ctx: DemoContext,
  cls: DemoClass,
  sessions: SessionRow[],
): Promise<number> {
  const glossary = glossaryFor(cls);
  const horizon = addDaysToCalendarDate(ctx.today, 7);
  const visible = sessions.filter((s) => s.day <= horizon);

  const data: Prisma.LessonCreateManyInput[] = visible.map((s, i) => {
    const [term, meaning] = glossary[i % glossary.length];
    const review = i >= glossary.length;
    const title = review ? `Review: ${term}` : term;
    const createdAt = zonedTimeToUtc(s.day, '07:00');
    return {
      id: seedId('lesson', cls.id, String(s.week), String(s.subIndex)),
      org_id: ctx.orgId,
      class_id: cls.id,
      title,
      description: `Week ${s.week} lesson for ${cls.subjectName}`,
      detail: `${title}. Key idea: ${term} is ${meaning}. In this ${cls.subjectName} session the class discusses the idea, studies a short example and answers a quick check question.`,
      week_number: s.week,
      sub_index: s.subIndex,
      created_at: createdAt > ctx.now ? ctx.now : createdAt,
    };
  });

  if (data.length === 0) return 0;
  const result = await db.lesson.createMany({ data, skipDuplicates: true });
  return result.count;
}

export async function seedAttendance(
  ctx: DemoContext,
  cls: DemoClass,
  sessions: SessionRow[],
): Promise<number> {
  const past = sessions.filter((s) => s.day < ctx.today);
  const data: Prisma.AttendanceRecordCreateManyInput[] = [];

  for (const session of past) {
    for (const studentId of cls.studentIds) {
      const value = roll(`${session.id}:${studentId}:attendance`);
      const absentCut = abilityOf(studentId) < 74 ? 10 : 4;
      let status: 'present' | 'absent' | 'late' | 'excused' = 'present';
      if (value < absentCut) status = 'absent';
      else if (value < absentCut + 7) status = 'late';
      else if (value < absentCut + 10) status = 'excused';
      data.push({
        org_id: ctx.orgId,
        session_id: session.id,
        student_id: studentId,
        status,
      });
    }
  }

  if (data.length === 0) return 0;
  const result = await db.attendanceRecord.createMany({
    data,
    skipDuplicates: true,
  });
  return result.count;
}

export async function seedManualScores(
  ctx: DemoContext,
  cls: DemoClass,
  sessions: SessionRow[],
): Promise<number> {
  const data: Prisma.ManualScoreCreateManyInput[] = [];

  for (const term of startedTerms(ctx)) {
    const sessionIds = sessions
      .filter(
        (s) =>
          s.day >= term.startDay && s.day <= term.endDay && s.day < ctx.today,
      )
      .map((s) => s.id);
    const records = await db.attendanceRecord.findMany({
      where: { session_id: { in: sessionIds } },
      select: { student_id: true, status: true },
    });

    for (const studentId of cls.studentIds) {
      const ability = abilityOf(studentId);
      const base = {
        org_id: ctx.orgId,
        class_id: cls.id,
        student_id: studentId,
        term_id: term.id,
      };
      const key = `${cls.id}:${term.id}:${studentId}`;

      data.push({
        ...base,
        category: 'Participation',
        score: clamp(ability + jitter(`${key}:participation`, 8), 60, 100),
      });
      data.push({
        ...base,
        category: 'Behavior',
        score: 82 + roll(`${key}:behavior`, 19),
      });

      const own = records.filter((r) => r.student_id === studentId);
      if (own.length > 0) {
        const points = own.reduce((sum, r) => {
          if (r.status === 'absent') return sum;
          return sum + (r.status === 'late' ? 0.5 : 1);
        }, 0);
        data.push({
          ...base,
          category: 'Attendance',
          score: Math.round((points / own.length) * 100),
        });
      }
    }
  }

  if (data.length === 0) return 0;
  const result = await db.manualScore.createMany({
    data,
    skipDuplicates: true,
  });
  return result.count;
}

function completedTermSpecs(term: DemoTerm, termIndex: number): Spec[] {
  const length = daysBetween(term.startDay, term.endDay);
  const at = (fraction: number): string =>
    addDaysToCalendarDate(term.startDay, Math.floor(length * fraction));
  const plus = (day: string, days: number): string =>
    earlier(addDaysToCalendarDate(day, days), term.endDay);
  const shift = termIndex * 2;

  return [
    {
      key: 'quiz-1',
      title: `${term.name} Quiz 1`,
      type: 'quiz',
      mode: 'system',
      releaseDay: at(0.15),
      dueDay: plus(at(0.15), 3),
      systemItems: 5,
      manualMax: 0,
      offset: shift,
    },
    {
      key: 'activity-1',
      title: `${term.name} Activity 1`,
      type: 'activity',
      mode: 'manual',
      releaseDay: at(0.28),
      dueDay: plus(at(0.28), 7),
      systemItems: 0,
      manualMax: 20,
      offset: shift + 1,
    },
    {
      key: 'project-1',
      title: `${term.name} Project`,
      type: 'project',
      mode: 'manual',
      releaseDay: at(0.35),
      dueDay: at(0.75),
      systemItems: 0,
      manualMax: 100,
      offset: shift + 2,
    },
    {
      key: 'quiz-2',
      title: `${term.name} Quiz 2`,
      type: 'quiz',
      mode: 'system',
      releaseDay: at(0.55),
      dueDay: plus(at(0.55), 3),
      systemItems: 5,
      manualMax: 0,
      offset: shift + 3,
    },
    {
      key: 'exam',
      title: `${term.name} Exam`,
      type: 'exam',
      mode: 'hybrid',
      releaseDay: at(0.85),
      dueDay: plus(at(0.85), 2),
      systemItems: 10,
      manualMax: 10,
      offset: shift,
    },
  ];
}

function currentTermSpecs(
  ctx: DemoContext,
  term: DemoTerm,
  termIndex: number,
): Spec[] {
  const around = (days: number): string =>
    earlier(
      later(addDaysToCalendarDate(ctx.today, days), term.startDay),
      term.endDay,
    );
  const after = (day: string, days: number): string =>
    earlier(addDaysToCalendarDate(day, days), term.endDay);
  const shift = termIndex * 2;

  return [
    {
      key: 'quiz-1',
      title: `${term.name} Quiz 1`,
      type: 'quiz',
      mode: 'system',
      releaseDay: around(-16),
      dueDay: after(around(-16), 3),
      systemItems: 5,
      manualMax: 0,
      offset: shift,
    },
    {
      key: 'activity-1',
      title: `${term.name} Activity 1`,
      type: 'activity',
      mode: 'manual',
      releaseDay: around(-13),
      dueDay: after(around(-13), 7),
      systemItems: 0,
      manualMax: 20,
      offset: shift + 1,
    },
    {
      key: 'project-1',
      title: `${term.name} Project`,
      type: 'project',
      mode: 'manual',
      releaseDay: around(-11),
      dueDay: around(14),
      systemItems: 0,
      manualMax: 100,
      offset: shift + 2,
    },
    {
      key: 'quiz-2',
      title: `${term.name} Quiz 2`,
      type: 'quiz',
      mode: 'system',
      releaseDay: around(-2),
      dueDay: around(5),
      systemItems: 5,
      manualMax: 0,
      offset: shift + 3,
    },
    {
      key: 'exam',
      title: `${term.name} Exam`,
      type: 'exam',
      mode: 'hybrid',
      releaseDay: around(10),
      dueDay: around(12),
      systemItems: 10,
      manualMax: 10,
      offset: shift,
    },
  ];
}

function stateOf(ctx: DemoContext, spec: Spec): AssessmentState {
  if (spec.dueDay < ctx.today) return 'closed';
  if (spec.releaseDay <= ctx.today) return 'open';
  return 'upcoming';
}

function buildSystemQuestion(
  assessmentId: string,
  glossary: GlossaryEntry[],
  position: number,
  offset: number,
): SeedQuestion {
  const size = glossary.length;
  const index = (offset + position) % size;
  const [term, meaning] = glossary[index];
  const [otherTerm, otherMeaning] = glossary[(index + 1) % size];
  const order = position + 1;
  const id = seedId('question', assessmentId, String(order));
  const kind = (position + Math.floor(position / size)) % 3;

  if (kind === 0) {
    const choices = [0, 1, 2, 3].map((step) => glossary[(index + step) % size][0]);
    choices.sort(
      (a, b) => hashString(`${id}:${a}`) - hashString(`${id}:${b}`),
    );
    return {
      id,
      type: 'multiple_choice',
      text: `Which term refers to ${meaning}?`,
      correct: term,
      wrong: otherTerm,
      choices,
      manual: false,
      order,
    };
  }

  if (kind === 1) {
    const truthful = roll(`${id}:truth`, 2) === 0;
    return {
      id,
      type: 'true_or_false',
      text: `True or False: "${term}" refers to ${truthful ? meaning : otherMeaning}.`,
      correct: truthful ? 'True' : 'False',
      wrong: truthful ? 'False' : 'True',
      choices: ['True', 'False'],
      manual: false,
      order,
    };
  }

  return {
    id,
    type: 'identification',
    text: `Identify the term: ${meaning}.`,
    correct: term,
    wrong: otherTerm,
    choices: null,
    manual: false,
    order,
  };
}

function manualPrompt(spec: Spec, glossary: GlossaryEntry[]): string {
  const first = glossary[spec.offset % glossary.length][0];
  const second = glossary[(spec.offset + 1) % glossary.length][0];
  if (spec.type === 'project') {
    return `Project: create a small output that demonstrates ${first} and ${second}. Include a short summary of your process.`;
  }
  if (spec.type === 'exam') {
    return `Essay: in your own words, explain ${first} and give one practical example.`;
  }
  return `Activity: apply ${first} in a short exercise, then submit your output with a brief explanation.`;
}

function buildQuestions(
  assessmentId: string,
  spec: Spec,
  glossary: GlossaryEntry[],
): SeedQuestion[] {
  const questions = Array.from({ length: spec.systemItems }, (_, i) =>
    buildSystemQuestion(assessmentId, glossary, i, spec.offset),
  );

  if (spec.manualMax > 0) {
    const order = questions.length + 1;
    questions.push({
      id: seedId('question', assessmentId, String(order)),
      type: spec.mode === 'hybrid' ? 'essay' : 'manual',
      text: manualPrompt(spec, glossary),
      correct: null,
      wrong: '',
      choices: null,
      manual: true,
      order,
    });
  }
  return questions;
}

async function createAssessment(
  ctx: DemoContext,
  cls: DemoClass,
  term: DemoTerm,
  spec: Spec,
  sessions: SessionRow[],
  lessonByWeek: Map<number, string>,
): Promise<boolean> {
  const assessmentId = seedId('assessment', 'bscs-extended', cls.id, term.id, spec.key);
  const existing = await db.assessment.findFirst({
    where: { id: assessmentId },
    select: { id: true },
  });
  if (existing) return false;

  const state = stateOf(ctx, spec);
  const glossary = glossaryFor(cls);
  const questions = buildQuestions(assessmentId, spec, glossary);
  const releaseAt = zonedTimeToUtc(spec.releaseDay, '08:00');
  const dueAt = zonedTimeToUtc(spec.dueDay, '23:59');
  const createdAt = new Date(
    Math.min(releaseAt.getTime() - 2 * DAY_MS, ctx.now.getTime()),
  );

  const reached = sessions.filter((s) => s.day <= spec.releaseDay);
  const week = (reached[reached.length - 1] ?? sessions[0])?.week ?? null;

  const submissions: Prisma.SubmissionCreateManyInput[] = [];
  const answers: Prisma.SubmissionAnswerCreateManyInput[] = [];
  const studentIds = state === 'upcoming' ? [] : cls.studentIds;

  for (const studentId of studentIds) {
    const key = `${assessmentId}:${studentId}`;
    const value = roll(`${key}:outcome`);
    const submissionId = seedId('submission', assessmentId, studentId);
    const base = {
      id: submissionId,
      org_id: ctx.orgId,
      assessment_id: assessmentId,
      student_id: studentId,
    };

    if (state === 'closed' && value < 5) {
      submissions.push({ ...base, status: 'custom', score: 0, is_missed: true });
      continue;
    }
    if (state === 'closed' && value < 7) {
      submissions.push({
        ...base,
        status: 'exempted',
        score: 0,
        is_exempted: true,
      });
      continue;
    }
    if (state === 'open' && value >= 70) continue;
    if (state === 'open' && value >= 55) {
      submissions.push({ ...base, status: 'draft' });
      continue;
    }

    const ability = abilityOf(studentId);
    let correctCount = 0;

    for (const q of questions) {
      if (q.manual) {
        answers.push({
          org_id: ctx.orgId,
          submission_id: submissionId,
          question_id: q.id,
          answer: `My work for ${spec.title} in ${cls.subjectName}, with a short explanation and one example.`,
          is_correct: null,
        });
        continue;
      }
      const isCorrect = roll(`${key}:${q.id}`) < ability;
      if (isCorrect) correctCount += 1;
      answers.push({
        org_id: ctx.orgId,
        submission_id: submissionId,
        question_id: q.id,
        answer: isCorrect ? (q.correct ?? '') : q.wrong,
        is_correct: isCorrect,
      });
    }

    const manualScore =
      state === 'closed' && spec.manualMax > 0
        ? clamp(
            Math.round(
              (spec.manualMax * (ability + jitter(`${key}:manual`, 8))) / 100,
            ),
            0,
            spec.manualMax,
          )
        : null;

    const latest = Math.min(dueAt.getTime(), ctx.now.getTime()) - 60000;
    const wanted = releaseAt.getTime() + (1 + roll(`${key}:time`, 48)) * HOUR_MS;
    const submittedAt = new Date(
      Math.max(releaseAt.getTime(), Math.min(wanted, latest)),
    );

    if (spec.mode === 'system') {
      submissions.push({
        ...base,
        status: 'submitted',
        score: correctCount,
        submitted_at: submittedAt,
      });
    } else if (spec.mode === 'manual') {
      submissions.push({
        ...base,
        status: 'submitted',
        score: manualScore,
        manual_score: manualScore,
        submitted_at: submittedAt,
      });
    } else {
      submissions.push({
        ...base,
        status: 'submitted',
        score: correctCount + (manualScore ?? 0),
        system_section_score: correctCount,
        manual_section_score: manualScore,
        submitted_at: submittedAt,
      });
    }
  }

  await db.$transaction([
    db.assessment.create({
      data: {
        id: assessmentId,
        org_id: ctx.orgId,
        class_id: cls.id,
        lesson_id: week === null ? null : (lessonByWeek.get(week) ?? null),
        term_id: term.id,
        type: spec.type,
        title: spec.title,
        total_items: spec.systemItems + spec.manualMax,
        release_date: releaseAt,
        end_date: dueAt,
        is_published: state === 'closed',
        week_number: week,
        created_at: createdAt,
        grading_mode: spec.mode,
        manual_max_score: spec.manualMax > 0 ? spec.manualMax : null,
        show_breakdown: state === 'closed',
      },
    }),
    db.question.createMany({
      data: questions.map((q) => ({
        id: q.id,
        org_id: ctx.orgId,
        assessment_id: assessmentId,
        type: q.type,
        question_text: q.text,
        correct_answer: q.correct,
        choices: q.choices ?? undefined,
        order: q.order,
        is_manual: q.manual,
      })),
    }),
    db.submission.createMany({ data: submissions, skipDuplicates: true }),
    db.submissionAnswer.createMany({ data: answers }),
  ]);
  return true;
}

export async function seedAssessments(
  ctx: DemoContext,
  cls: DemoClass,
  sessions: SessionRow[],
): Promise<number> {
  const already = await db.assessment.count({ where: { class_id: cls.id } });
  if (already === 0 && ctx.terms.length > 0) {
    const semesterStart = zonedTimeToUtc(ctx.terms[0].startDay, '00:00');
    await db.enrollment.updateMany({
      where: {
        org_id: ctx.orgId,
        class_id: cls.id,
        status: 'active',
        created_at: { gt: semesterStart },
      },
      data: { created_at: semesterStart },
    });
  }

  const lessons = await db.lesson.findMany({
    where: { class_id: cls.id },
    select: { id: true, week_number: true },
  });
  const lessonByWeek = new Map(lessons.map((l) => [l.week_number, l.id]));

  let created = 0;
  for (let i = 0; i < ctx.terms.length; i++) {
    const term = ctx.terms[i];
    if (term.startDay > ctx.today) continue;
    const specs =
      term.endDay < ctx.today
        ? completedTermSpecs(term, i)
        : currentTermSpecs(ctx, term, i);
    for (const spec of specs) {
      const added = await createAssessment(
        ctx,
        cls,
        term,
        spec,
        sessions,
        lessonByWeek,
      );
      if (added) created += 1;
    }
  }
  return created;
}