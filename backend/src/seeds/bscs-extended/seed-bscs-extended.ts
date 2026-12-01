import 'reflect-metadata';

import { spawnSync } from 'child_process';
import * as path from 'path';

import { db } from '../domain/db';
import { SEED_PASSWORD } from '../domain/constants';
import { seedId } from '../../modules/org-seeder/seed-id';
import { SCHEME_PRESETS } from '../../modules/org-seeder/data/grading-schemes.data';
import {
  addDaysToCalendarDate,
  calendarDateOf,
  calendarDateToUtc,
  todayInZone,
} from '../../commons/utils/datetime.util';
import type { GradeRange } from '../../modules/grade/core/grade-core.service';
import {
  DEFAULT_DAYS_IN,
  EXTENDED_COMPONENTS,
  EXTENDED_SCHEME_NAME,
  MAX_DAYS_IN,
  MIN_DAYS_IN,
  SCHOOL_YEAR_LENGTH_DAYS,
  SCHOOL_YEAR_SUFFIX,
} from './extended.data';
import {
  seedAssessments,
  seedAttendance,
  seedLessons,
  seedManualScores,
  seedSessions,
  type DemoClass,
  type DemoContext,
  type DemoTerm,
} from './extended.activity';
import { seedGrades } from './extended.grades';

const ADMIN_EMAIL = 'admin1@edutool.dev';

function readDaysIn(): number {
  const prefix = '--days-in=';
  const arg = process.argv.find((a) => a.startsWith(prefix));
  const raw = arg ? arg.slice(prefix.length) : process.env.BSCS_DAYS_IN;
  if (!raw) return DEFAULT_DAYS_IN;
  const value = Number(raw);
  if (
    !Number.isInteger(value) ||
    value < MIN_DAYS_IN ||
    value > MAX_DAYS_IN
  ) {
    throw new Error(
      `days-in must be a whole number from ${MIN_DAYS_IN} to ${MAX_DAYS_IN}.`,
    );
  }
  return value;
}

async function resolveOrgId(): Promise<string> {
  const admin = await db.account.findFirst({
    where: { email: ADMIN_EMAIL, role: 'admin', deleted_at: null },
    select: { org_id: true },
  });
  if (!admin?.org_id) {
    throw new Error(
      `${ADMIN_EMAIL} with an organization was not found. Run seed:platform first.`,
    );
  }
  return admin.org_id;
}

async function ensureDemoSchoolYear(
  orgId: string,
  today: string,
  daysIn: number,
): Promise<{ id: string; name: string }> {
  const id = seedId('school-year', 'bscs-extended', orgId);
  const replaceActive =
    process.argv.includes('--replace-active') ||
    process.env.BSCS_REPLACE_ACTIVE === 'true';

  const others = await db.schoolYear.findMany({
    where: { org_id: orgId, status: 'active', id: { not: id } },
    select: { id: true, name: true },
  });
  if (others.length > 0 && !replaceActive) {
    throw new Error(
      `School year ${others.map((o) => `"${o.name}"`).join(', ')} is currently active. Run again with --replace-active to mark it ended and activate the extended demo school year. Nothing was changed.`,
    );
  }
  if (others.length > 0) {
    await db.schoolYear.updateMany({
      where: { id: { in: others.map((o) => o.id) } },
      data: { status: 'ended' },
    });
    console.log(
      `  ended        : ${others.map((o) => o.name).join(', ')} (replaced as active)`,
    );
  }

  const existing = await db.schoolYear.findFirst({ where: { id } });
  if (existing) {
    await db.schoolYear.update({ where: { id }, data: { status: 'active' } });
    return { id, name: existing.name };
  }

  const startDay = addDaysToCalendarDate(today, -daysIn);
  const endDay = addDaysToCalendarDate(startDay, SCHOOL_YEAR_LENGTH_DAYS);
  const name = `SY ${startDay.slice(0, 4)}-${endDay.slice(0, 4)} ${SCHOOL_YEAR_SUFFIX}`;

  await db.schoolYear.create({
    data: {
      id,
      org_id: orgId,
      name,
      status: 'active',
      start_date: calendarDateToUtc(startDay),
      end_date: calendarDateToUtc(endDay),
    },
  });
  return { id, name };
}

function runBaseSeed(schoolYearName: string): void {
  const script = path.join(__dirname, '..', 'bscs', 'seed-bscs.ts');
  const forwarded = process.argv.filter((a) => a.startsWith('--section='));
  const result = spawnSync(
    process.execPath,
    [
      '-r',
      'ts-node/register',
      '-r',
      'tsconfig-paths/register',
      script,
      `--school-year=${schoolYearName}`,
      ...forwarded,
    ],
    { stdio: 'inherit', env: process.env },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      'The base BSCS seed did not finish, no demo activity was added.',
    );
  }
}

async function ensureExtendedScheme(
  orgId: string,
  programId: string,
  schoolYearId: string,
  classIds: string[],
): Promise<void> {
  const basePreset = SCHEME_PRESETS.find((p) => p.programType === 'college');
  if (!basePreset) {
    throw new Error('College grading scheme preset was not found.');
  }

  const components = EXTENDED_COMPONENTS.map((c) => ({
    org_id: orgId,
    name: c.name,
    type: c.type,
    weight: c.weight,
    max_score: c.maxScore,
  }));

  let template = await db.gradingSchemeTemplate.findFirst({
    where: { org_id: orgId, name: EXTENDED_SCHEME_NAME },
    select: { id: true },
  });
  if (!template) {
    template = await db.gradingSchemeTemplate.create({
      data: {
        id: seedId('scheme-template', EXTENDED_SCHEME_NAME, orgId),
        org_id: orgId,
        name: EXTENDED_SCHEME_NAME,
        program_type: 'college',
        components: { create: components },
      },
      select: { id: true },
    });
  }

  await db.gradingSchemeProgramAssignment.updateMany({
    where: {
      org_id: orgId,
      program_id: programId,
      school_year_id: schoolYearId,
    },
    data: { template_id: template.id },
  });

  const schemes = await db.gradingScheme.findMany({
    where: {
      org_id: orgId,
      class_id: { in: classIds },
      name: basePreset.name,
    },
    select: { id: true },
  });

  for (const scheme of schemes) {
    await db.$transaction([
      db.gradingSchemeComponent.deleteMany({
        where: { grading_scheme_id: scheme.id },
      }),
      db.gradingSchemeComponent.createMany({
        data: components.map((c) => ({ ...c, grading_scheme_id: scheme.id })),
      }),
      db.gradingScheme.update({
        where: { id: scheme.id },
        data: { name: EXTENDED_SCHEME_NAME, template_id: template.id },
      }),
    ]);
  }
}

async function loadTerms(
  programId: string,
  templateSemesterId: string | null,
): Promise<DemoTerm[]> {
  const assignment = await db.programSemesterAssignment.findUnique({
    where: { program_id: programId },
    include: {
      template: {
        include: {
          semesters: {
            include: { terms: { orderBy: { order_index: 'asc' } } },
          },
        },
      },
      termDates: true,
    },
  });
  const item = assignment?.template.semesters.find(
    (s) => s.id === templateSemesterId,
  );
  if (!assignment || !item) {
    throw new Error('The 1st semester has no semester template assigned.');
  }

  return item.terms.map((term) => {
    const dates = assignment.termDates.find((d) => d.term_id === term.id);
    if (!dates) {
      throw new Error(`Term "${term.name}" has no dates.`);
    }
    return {
      id: term.id,
      name: term.name,
      startDay: calendarDateOf(dates.start_date),
      endDay: calendarDateOf(dates.end_date),
    };
  });
}

async function main(): Promise<void> {
  console.log('\nSEED BSCS EXTENDED - START\n');

  const daysIn = readDaysIn();
  const today = todayInZone();
  const orgId = await resolveOrgId();
  const schoolYear = await ensureDemoSchoolYear(orgId, today, daysIn);
  console.log(`  school year  : ${schoolYear.name}`);

  runBaseSeed(schoolYear.name);

  const program = await db.program.findFirst({
    where: { org_id: orgId, school_year_id: schoolYear.id, type: 'college' },
    select: { id: true },
  });
  if (!program) throw new Error('College program was not found.');

  const semester = await db.semester.findFirst({
    where: {
      org_id: orgId,
      school_year_id: schoolYear.id,
      program_id: program.id,
    },
    orderBy: { start_date: 'asc' },
  });
  if (!semester) throw new Error('1st semester was not found.');

  const allClasses = await db.class.findMany({
    where: {
      org_id: orgId,
      school_year_id: schoolYear.id,
      deleted_at: null,
      subject: { program_id: program.id },
    },
    select: { id: true },
  });
  await ensureExtendedScheme(
    orgId,
    program.id,
    schoolYear.id,
    allClasses.map((c) => c.id),
  );

  const scale = await db.gradingScaleAssignment.findFirst({
    where: {
      org_id: orgId,
      program_id: program.id,
      school_year_id: schoolYear.id,
    },
    include: { grading_scale: true },
  });
  if (!scale) throw new Error('No grading scale is assigned to the program.');
  const ranges = scale.grading_scale.ranges as unknown as GradeRange[];

  const events = await db.academicCalendar.findMany({
    where: {
      org_id: orgId,
      school_year_id: schoolYear.id,
      type: { in: ['holiday', 'no_class_day'] },
    },
  });

  const ctx: DemoContext = {
    orgId,
    today,
    now: new Date(),
    terms: await loadTerms(program.id, semester.template_semester_id),
    blocked: events.map((e) => ({
      from: calendarDateOf(e.start_date),
      to: calendarDateOf(e.end_date),
    })),
  };

  const rows = await db.class.findMany({
    where: {
      org_id: orgId,
      school_year_id: schoolYear.id,
      semester_id: semester.id,
      deleted_at: null,
      subject: { program_id: program.id },
    },
    select: {
      id: true,
      educator_id: true,
      subject: { select: { code: true, name: true } },
      schedules: { select: { weekday: true } },
      enrollments: {
        where: { status: 'active' },
        select: { student_id: true },
      },
    },
    orderBy: { id: 'asc' },
  });

  console.log(`\n  demo activity: ${semester.name}, today is ${today}`);
  for (const term of ctx.terms) {
    const state =
      term.endDay < today
        ? 'completed'
        : term.startDay <= today
          ? 'in progress'
          : 'upcoming';
    console.log(
      `  term         : ${term.name} (${term.startDay} -> ${term.endDay}) ${state}`,
    );
  }

  const totals = {
    lessons: 0,
    attendance: 0,
    assessments: 0,
    manualScores: 0,
    grades: 0,
  };

  for (const row of rows) {
    const cls: DemoClass = {
      id: row.id,
      subjectCode: row.subject.code ?? row.subject.name,
      subjectName: row.subject.name,
      weekdays: [...new Set(row.schedules.map((s) => s.weekday))],
      studentIds: row.enrollments.map((e) => e.student_id),
    };

    const sessions = await seedSessions(ctx, cls);
    totals.lessons += await seedLessons(ctx, cls, sessions);
    if (cls.studentIds.length === 0) continue;

    totals.attendance += await seedAttendance(ctx, cls, sessions);
    totals.assessments += await seedAssessments(ctx, cls, sessions);
    totals.manualScores += await seedManualScores(ctx, cls, sessions);
    totals.grades += await seedGrades(ctx, cls, ranges);
    console.log(
      `  class        : ${cls.subjectCode} (${cls.studentIds.length} students)`,
    );
  }

  console.log(`\n  lessons added       : ${totals.lessons}`);
  console.log(`  attendance records  : ${totals.attendance}`);
  console.log(`  assessments added   : ${totals.assessments}`);
  console.log(`  manual scores added : ${totals.manualScores}`);
  console.log(`  grades saved        : ${totals.grades}`);

  const activeRows = rows.filter((r) => r.enrollments.length > 0);
  const accounts = await db.account.findMany({
    where: {
      id: {
        in: [
          ...activeRows.map((r) => r.educator_id),
          ...(activeRows[0]?.enrollments
            .slice(0, 1)
            .map((e) => e.student_id) ?? []),
        ],
      },
    },
    select: { email: true, role: true },
    orderBy: { role: 'asc' },
  });
  console.log(`\n  demo logins (password for new accounts: ${SEED_PASSWORD})`);
  for (const account of accounts) {
    console.log(`    ${account.role.padEnd(9)} ${account.email}`);
  }

  console.log('\nSEED BSCS EXTENDED - COMPLETE\n');
}

main()
  .catch((e) => {
    console.error(
      'Seed BSCS extended failed:',
      e instanceof Error ? e.message : e,
    );
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });