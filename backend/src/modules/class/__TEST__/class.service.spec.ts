import { NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { ClassService } from '../class.service';
jest.mock('../class-detail.util', () => ({
  loadClassDetail: jest.fn(async (_db: unknown, id: string) =>
    id === 'nope' ? null : { id },
  ),
}));


describe('ClassService', () => {
  let service: ClassService;
  let repo: any;
  let enrollmentService: any;
  let attendanceService: any;
  let auditLogService: any;
  let gradingTemplateService: any;
  let db: any;

  const orgId = 'org-1';
  const actorId = 'actor-1';
  const subjectId = 'subj-1';
  const educatorId = 'edu-1';
  const programId = 'prog-1';
  const schoolYearId = 'sy-1';
  const classId = 'class-1';

  function makeSlot(weekday: number, start: string, end: string) {
    return { weekday, startTime: start, endTime: end };
  }
/**
   * Minutes-of-day for a Date or ISO string, mirroring the occupancy index.
   * UTC getters — the occupancy index reads schedule times as UTC wall-clock,
   * so a local getter here would disagree with it under any non-UTC TZ.
   */
  function minutesOf(v: Date | string): number {
    const d = typeof v === 'string' ? new Date(v) : v;
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  }

  function todayISO(hhmm: string) {
    const [h, m] = hhmm.split(':').map(Number);
    const d = new Date();
    d.setUTCHours(h, m, 0, 0);
    d.setMilliseconds(0);
    return d.toISOString();
  }

  /**
   * Same wall-clock time, but stamped `daysAgo` days in the past. Reproduces
   * the real bug: slots are persisted with the date the class was created, so
   * two classes created on different days used to never be seen as overlapping.
   *
   * UTC setters throughout: `setDate`+`setHours` (local) shifted the instant by
   * the server offset and changed which day the fixture fell on, so these
   * tests passed under UTC and failed under TZ=Asia/Manila.
   */
  function shiftedISO(hhmm: string, daysAgo: number) {
    const [h, m] = hhmm.split(':').map(Number);
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    d.setUTCHours(h, m, 0, 0);
    d.setMilliseconds(0);
    return d.toISOString();
  }

  beforeEach(() => {
    repo = {
      create: jest.fn(),
      findById: jest.fn(),
      findAll: jest.fn(),
      findDistinctEducators: jest.fn(),
      update: jest.fn(),
      findSchedulesByClass: jest.fn(),
      findEducatorSchedules: jest.fn(),
      findSectionSchedules: jest.fn(),
      findSectionSubjectClass: jest.fn().mockResolvedValue(null),
      replaceSchedules: jest.fn().mockResolvedValue([]),
      softDelete: jest.fn(),
      lockGradingSchemeForClass: jest.fn().mockResolvedValue({}),
      findEnrolledStudents: jest.fn(),
      findEligibleStudents: jest.fn(),
      findOwnershipHistory: jest.fn(),
      findActiveClassesByEducator: jest.fn(),
      countAssignedClasses: jest.fn(),
      createOwnershipLog: jest.fn().mockResolvedValue({}),
      findSubjectWithEducator: jest.fn(),
    };
    enrollmentService = {
      enroll: jest.fn(),
      countActive: jest.fn(),
      countActiveMany: jest.fn().mockResolvedValue(new Map()),
      findByClass: jest.fn(),
      updateStatus: jest.fn(),
      remove: jest.fn(),
      getStudentEnrollments: jest.fn(),
      getStudentEnrollmentForClass: jest.fn(),
    };
    attendanceService = { generateSessionsForClass: jest.fn().mockResolvedValue(undefined) };
    auditLogService = { logAdminAction: jest.fn().mockResolvedValue(undefined) };
    gradingTemplateService = { autoApplyForNewClass: jest.fn().mockResolvedValue(undefined) };
    const subjectPrerequisiteService = { checkEligibility: jest.fn().mockResolvedValue({ eligible: true, missing: [] }) };
    // 8th ctor arg — ClassService calls getByOrg() on every create/update.
    // 07:00-17:00 in 30m slots matches the seeded org defaults, so the
    // existing fixtures (08:00-09:00, 09:00-10:00, 10:30-11:30) all pass.
    const orgScheduleConfigService = {
      getByOrg: jest.fn().mockResolvedValue({
        startTime: '07:00',
        endTime: '17:00',
        slotDuration: 30,
        activeWeekdays: [0, 1, 2, 3, 4, 5, 6],
        breaks: [],
      }),
    };
    // 9th ctor arg. The conflict checks moved to ClassOccupancyService, which
    // loads ONE occupancy index instead of a query per resource per slot.
    // This shim reproduces that index from the SAME repo mocks the existing
    // conflict tests already drive, plus `db.classSchedule.findMany` for the
    // room cases, so every pre-existing fixture keeps testing what it was
    // written to test.
    const occupancyService = {
      load: jest.fn().mockImplementation(async (q: any) => {
        const out: any[] = [];
        const sectionId = q?.sectionId ?? null;
        const slot = (s: any, e: string, sec: string | null, room: string | null) => ({
          classId: s.class_id ?? s.class?.id,
          weekday: s.weekday,
          startMin: minutesOf(s.start_time),
          endMin: minutesOf(s.end_time),
          educatorId: e,
          sectionId: sec,
          roomId: room,
        });

        if (q?.educatorId) {
          const rows =
            (await repo.findEducatorSchedules(
              q.educatorId,
              orgId,
              schoolYearId,
            )) ?? [];
          out.push(...rows.map((s: any) => slot(s, q.educatorId, sectionId, null)));
        }
        if (sectionId) {
          const rows =
            (await repo.findSectionSchedules(sectionId, orgId, schoolYearId)) ?? [];
          // A section's other classes belong to other educators, so they must
          // not also read as this educator's conflict.
          out.push(
            ...rows
              .filter((s: any) => s.class_id !== classId)
              .map((s: any) => slot(s, 'other-educator', sectionId, null)),
          );
        }
        // Room bookings live on the schedule rows, like the real query. Only
        // meaningful when the caller actually asked about rooms; the mock's
        // residue from an earlier case is ignored otherwise.
        if (q?.roomIds?.length) {
          const roomRows = (await db.classSchedule.findMany(q)) ?? [];
          out.push(
            ...roomRows.map((s: any) =>
              slot(
                {
                  // Fixtures use either the nested `class` shape the real query
                  // returns or a flat `class_id`; accept both.
                  class_id: s.class?.id ?? s.class_id,
                  weekday: s.weekday,
                  start_time: s.start_time,
                  end_time: s.end_time,
                },
                s.class?.educator_id ?? s.educator_id ?? 'other-educator',
                s.class?.section_id ?? s.section_id ?? sectionId,
                s.room_id ?? null,
              ),
            ),
          );
        }
        return out;
      }),
      assertRoomsOwned: jest.fn().mockImplementation(async (org: string, ids: string[]) => {
        const owned = await db.room.findMany({ where: { id: { in: ids }, org_id: org } });
        if (owned.length !== new Set(ids).size) {
          throw new BadRequestException('One or more selected rooms do not exist.');
        }
      }),
    };
    db = {
      subject: { findFirst: jest.fn() },
      course: { findFirst: jest.fn() },
      strand: { findFirst: jest.fn() },
      level: { findFirst: jest.fn() },
      subjectSharing: { findFirst: jest.fn() },
      program: { findFirst: jest.fn() },
      programSemesterAssignment: { findFirst: jest.fn() },
      semester: { findFirst: jest.fn() },
      section: { findFirst: jest.fn() },
      classSchedule: { findMany: jest.fn() },
      room: { findMany: jest.fn().mockResolvedValue([]) },
      orgScheduleConfig: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    service = new ClassService(repo, enrollmentService, attendanceService, auditLogService, gradingTemplateService, subjectPrerequisiteService as never, db, orgScheduleConfigService as never, occupancyService as never);
    jest.clearAllMocks();
  });

  // Helper to mock resolveProgramIdFromSubject -> programId
  function mockResolveProgramIdSuccess() {
    db.subject.findFirst.mockResolvedValue({ program_id: programId });
  }
  function mockResolveSemesterSuccess(semesterId = 'sem-1') {
    db.programSemesterAssignment.findFirst.mockResolvedValue({
      template: { semesters: [{ id: 'tsi-1', name: '1st Semester' }] },
    });
    // 1st lookup is by template_semester_id; if that misses, by name.
    db.semester.findFirst
      .mockResolvedValueOnce({ id: semesterId, name: '1st Semester' })
      .mockResolvedValue({ id: semesterId });
  }

  describe('create', () => {
    it('throws BadRequest when programId cannot be resolved', async () => {
      db.subject.findFirst.mockResolvedValue(null);
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws BadRequest when no semester assignment', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      db.programSemesterAssignment.findFirst.mockResolvedValue(null);
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId)).rejects.toBeInstanceOf(BadRequestException);
      expect(db.programSemesterAssignment.findFirst).toHaveBeenCalled();
    });

    it('throws BadRequest when template has no semesters', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      db.programSemesterAssignment.findFirst.mockResolvedValue({ template: { semesters: [] } });
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('uses provided semesterId directly without resolving', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId });
      const res = await service.create(orgId, { subjectId, educatorId, schoolYearId, semesterId: 'sem-direct', schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId);
      expect(db.programSemesterAssignment.findFirst).not.toHaveBeenCalled();
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ semesterId: 'sem-direct' }));
      if (!res) throw new Error('expected res to be defined');
      expect(res.id).toBe(classId);
    });

    it('resolves semester via the template_semester_id link', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      db.programSemesterAssignment.findFirst.mockResolvedValue({ template: { semesters: [{ id: 'tsi-1', name: '1st Semester' }] } });
      db.semester.findFirst.mockResolvedValueOnce({ id: 'sem-linked', name: '1st Semester' });
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId });
      await service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ semesterId: 'sem-linked' }));
      expect(db.semester.findFirst.mock.calls[0][0].where).toEqual(
        expect.objectContaining({ template_semester_id: 'tsi-1' }),
      );
    });

    it('falls back to a name match WITHIN the same program', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      db.programSemesterAssignment.findFirst.mockResolvedValue({ template: { semesters: [{ id: 'tsi-1', name: '1st Semester' }] } });
      db.semester.findFirst
        .mockResolvedValueOnce(null) // template link missing
        .mockResolvedValueOnce({ id: 'sem-matched' }); // same program + name
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId });
      await service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ semesterId: 'sem-matched' }));
    });

    it('SCOPES every semester lookup to the class program', async () => {
      // Regression guard: matching on name alone let a class land under
      // another program's "1st Semester". No lookup may omit program_id.
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      db.programSemesterAssignment.findFirst.mockResolvedValue({ template: { semesters: [{ id: 'tsi-1', name: '1st Semester' }] } });
      db.semester.findFirst.mockResolvedValue(null);
      await expect(
        service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId),
      ).rejects.toBeInstanceOf(BadRequestException);

      for (const call of db.semester.findFirst.mock.calls) {
        expect(call[0].where).toEqual(expect.objectContaining({ program_id: programId }));
        expect(call[0].where).toEqual(expect.objectContaining({ org_id: orgId }));
      }
      expect(db.semester.findFirst).toHaveBeenCalledTimes(3);
    });

    it('throws BadRequest when no semesters for this PROGRAM (not the school year)', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      db.programSemesterAssignment.findFirst.mockResolvedValue({ template: { semesters: [{ id: 'tsi-1', name: '1st Semester' }] } });
      db.semester.findFirst.mockResolvedValue(null);
      await expect(
        service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId),
      ).rejects.toThrow(/No semesters found for this program/);
    });

    it('throws BadRequest when schedule start >= end', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '09:00', '08:00')] } as any, actorId)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '08:00')] } as any, actorId)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws Conflict when educator has overlapping slot', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:30'), end_time: todayISO('09:30'), class_id: 'other-class' }]);
      db.classSchedule.findMany.mockResolvedValue([]);
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId)).rejects.toBeInstanceOf(ConflictException);
    });

    it('throws Conflict when section has overlapping slot', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.findSectionSchedules.mockResolvedValue([{ weekday: 2, start_time: todayISO('10:00'), end_time: todayISO('11:00'), class_id: 'other' }]);
      await expect(service.create(orgId, { subjectId, educatorId, sectionId: 'sec-1', schoolYearId, schedules: [makeSlot(2, '10:30', '11:30')] } as any, actorId)).rejects.toBeInstanceOf(ConflictException);
    });

    it('succeeds and calls grading autoApply, attendance, audit (non-blocking)', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess('sem-1');
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      gradingTemplateService.autoApplyForNewClass.mockResolvedValue(undefined);
      attendanceService.generateSessionsForClass.mockResolvedValue(undefined);
      const res = await service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId);
      expect(repo.create).toHaveBeenCalled();
      expect(repo.replaceSchedules).toHaveBeenCalled();
      expect(gradingTemplateService.autoApplyForNewClass).toHaveBeenCalledWith(orgId, classId, programId, schoolYearId, 'college');
      expect(attendanceService.generateSessionsForClass).toHaveBeenCalledWith(classId, orgId);
      expect(auditLogService.logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'class_created', entityId: classId }));
      if (!res) throw new Error('expected res to be defined');
      expect(res.id).toBe(classId);
    });

    it('copies the section capacity onto the new class', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.findSectionSchedules.mockResolvedValue([]);
      db.section.findFirst.mockResolvedValue({ capacity: 45 });
      repo.create.mockResolvedValue({ id: classId });
      await service.create(orgId, { subjectId, educatorId, sectionId: 'sec-1', schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ capacity: 45 }));
    });
    it('falls back to capacity 0 when no section is given', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      await service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId);
      expect(db.section.findFirst).not.toHaveBeenCalled();
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ capacity: 0 }));
    });
    it('does not throw if autoApply fails (catch)', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId });
      gradingTemplateService.autoApplyForNewClass.mockRejectedValue(new Error('fail'));
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId)).resolves.toBeDefined();
    });
  });

  describe('findAll', () => {
    it('maps pagination and educatorName correctly', async () => {
      repo.findAll.mockResolvedValue({
        data: [
          {
            id: classId,
            subject: { program_id: programId, program: { name: 'College' }, course: null, strand: null, level: { name: '1st Year' }, name: 'Math' },
            educator: { profile: { full_name: 'John Doe' } },
            gradingSchemes: [{ template_id: 'tmpl-1' }],
          },
        ],
        total: 1,
      });
      const res = await service.findAll(orgId, { page: 1, limit: 10 } as any);
      expect(res.meta).toEqual({ total: 1, page: 1, limit: 10, totalPages: 1 });
      expect(res.data[0].educatorName).toBe('John Doe');
      expect(res.data[0].program_id).toBe(programId);
      expect(res.data[0].template_id).toBe('tmpl-1');
    });
    it('handles missing subject/educator gracefully', async () => {
      repo.findAll.mockResolvedValue({ data: [{ id: classId, subject: null, educator: null, gradingSchemes: [] }], total: 1 });
      const res = await service.findAll(orgId, {} as any);
      expect(res.data[0].program_id).toBeNull();
      expect(res.data[0].educatorName).toBeNull();
    });
    it('defaults page/limit', async () => {
      repo.findAll.mockResolvedValue({ data: [], total: 0 });
      const res = await service.findAll(orgId, {} as any);
      expect(res.meta.page).toBe(1);
      expect(res.meta.limit).toBe(20);
    });
  });

  describe('findById / getDistinctEducators', () => {
    it('findById throws NotFound', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.findById('nope', orgId)).rejects.toBeInstanceOf(NotFoundException);
    });
    it('findById returns class', async () => {
      repo.findById.mockResolvedValue({ id: classId });
      expect(await service.findById(classId, orgId)).toEqual({ id: classId });
    });
    it('getDistinctEducators delegates', async () => {
      repo.findDistinctEducators.mockResolvedValue([{ id: 'e1', fullName: 'A' }]);
      expect(await service.getDistinctEducators(orgId, { schoolYearId })).toEqual([{ id: 'e1', fullName: 'A' }]);
    });
  });

  describe('update', () => {
    it('throws NotFound when class missing', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.update('nope', orgId, {} as any)).rejects.toBeInstanceOf(NotFoundException);
    });
    it('validates educator conflict on schedule change', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, section_id: null, school_year_id: schoolYearId });
      repo.findEducatorSchedules.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:00'), end_time: todayISO('09:00'), class_id: 'other' }]);
      repo.update.mockResolvedValue({ id: classId });
      await expect(service.update(classId, orgId, { educatorId: 'new-edu', schedules: [makeSlot(1, '08:30', '09:30')] } as any)).rejects.toBeInstanceOf(ConflictException);
    });
    it('validates section conflict', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, section_id: 'sec-1', school_year_id: schoolYearId });
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.findSectionSchedules.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:00'), end_time: todayISO('09:00'), class_id: 'other' }]);
      await expect(service.update(classId, orgId, { schedules: [makeSlot(1, '08:30', '09:30')] } as any)).rejects.toBeInstanceOf(ConflictException);
    });
    it('re-syncs capacity from the new section when the class moves', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, section_id: 'sec-old', school_year_id: schoolYearId });
      db.section.findFirst.mockResolvedValue({ capacity: 50 });
      repo.update.mockResolvedValue({ id: classId, capacity: 50 });
      const res = await service.update(classId, orgId, { sectionId: 'sec-new' } as any);
      expect(db.section.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ id: 'sec-new', org_id: orgId }),
      }));
      expect(repo.update).toHaveBeenCalledWith(classId, expect.objectContaining({ sectionId: 'sec-new', capacity: 50 }));
      expect(res.capacity).toBe(50);
    });
    it('leaves capacity untouched when the section does not change', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, section_id: 'sec-1', school_year_id: schoolYearId });
      repo.update.mockResolvedValue({ id: classId });
      await service.update(classId, orgId, { sectionId: 'sec-1' } as any);
      expect(db.section.findFirst).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalledWith(classId, expect.objectContaining({ capacity: undefined }));
    });
    it('throws NotFound when the target section does not exist', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, section_id: 'sec-old', school_year_id: schoolYearId });
      db.section.findFirst.mockResolvedValue(null);
      await expect(service.update(classId, orgId, { sectionId: 'gone' } as any)).rejects.toBeInstanceOf(NotFoundException);
      expect(repo.update).not.toHaveBeenCalled();
    });
    it('validates educator change without schedule change via existing schedules', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, school_year_id: schoolYearId });
      repo.findSchedulesByClass.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:00'), end_time: todayISO('09:00') }]);
      repo.findEducatorSchedules.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:30'), end_time: todayISO('09:30'), class_id: 'other' }]);
      await expect(service.update(classId, orgId, { educatorId: 'new-edu' } as any)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('archive', () => {
    it('throws NotFound when missing', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.archive('nope', orgId, actorId)).rejects.toBeInstanceOf(NotFoundException);
    });
    it('soft deletes and logs', async () => {
      repo.findById.mockResolvedValue({ id: classId });
      await service.archive(classId, orgId, actorId);
      expect(repo.softDelete).toHaveBeenCalledWith(classId);
      expect(auditLogService.logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'class_archived', entityId: classId }));
    });
  });

  describe('enrollStudent', () => {
    it('throws NotFound when class missing', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.enrollStudent('nope', orgId, { studentId: 's1' } as any, actorId)).rejects.toBeInstanceOf(NotFoundException);
    });
    it('enrolls and locks grading scheme on first active enrollment', async () => {
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId, semester_id: 'sem-1', capacity: 30 });
      enrollmentService.enroll.mockResolvedValue({ id: 'enr-1' }); // no overflow
      enrollmentService.countActive.mockResolvedValue(1);
      const res = await service.enrollStudent(classId, orgId, { studentId: 's1' } as any, actorId);
      expect(enrollmentService.enroll).toHaveBeenCalledWith(classId, subjectId, 'sem-1', 30, 's1', orgId);
      expect(repo.lockGradingSchemeForClass).toHaveBeenCalledWith(classId, orgId);
      expect(auditLogService.logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'enrollment_created' }));
      if (!res || !('id' in res)) throw new Error('expected enrollment result with id');
      expect(res.id).toBe('enr-1');
    });
    it('does not lock when overflow', async () => {
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId, semester_id: 'sem-1', capacity: 30 });
      enrollmentService.enroll.mockResolvedValue({ overflow: true });
      await service.enrollStudent(classId, orgId, { studentId: 's1' } as any, actorId);
      expect(repo.lockGradingSchemeForClass).not.toHaveBeenCalled();
    });
    it('does not lock when not first enrollment', async () => {
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId, semester_id: 'sem-1', capacity: 30 });
      enrollmentService.enroll.mockResolvedValue({ id: 'enr-2' });
      enrollmentService.countActive.mockResolvedValue(2);
      await service.enrollStudent(classId, orgId, { studentId: 's1' } as any, actorId);
      expect(repo.lockGradingSchemeForClass).not.toHaveBeenCalled();
    });
  });

  describe('reassignEducator', () => {
    it('throws NotFound when class missing', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.reassignEducator('nope', orgId, { educatorId: 'new' } as any, actorId)).rejects.toBeInstanceOf(NotFoundException);
    });
    it('throws BadRequest when already assigned', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, school_year_id: schoolYearId, schedules: [] });
      await expect(service.reassignEducator(classId, orgId, { educatorId } as any, actorId)).rejects.toBeInstanceOf(BadRequestException);
    });
    it('throws Conflict when new educator has overlap', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, school_year_id: schoolYearId, schedules: [{ weekday: 1, start_time: todayISO('08:00'), end_time: todayISO('09:00') }] });
      repo.findEducatorSchedules.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:30'), end_time: todayISO('09:30'), class_id: 'other' }]);
      await expect(service.reassignEducator(classId, orgId, { educatorId: 'new-edu' } as any, actorId)).rejects.toBeInstanceOf(ConflictException);
    });
    it('succeeds, logs ownership and audit', async () => {
      repo.findById.mockResolvedValue({ id: classId, educator_id: educatorId, school_year_id: schoolYearId, schedules: [{ weekday: 1, start_time: todayISO('08:00'), end_time: todayISO('09:00') }] });
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.update.mockResolvedValue({ id: classId, educator_id: 'new-edu' });
      const res = await service.reassignEducator(classId, orgId, { educatorId: 'new-edu', reason: 'swap' } as any, actorId);
      expect(repo.createOwnershipLog).toHaveBeenCalledWith(expect.objectContaining({ fromEducatorId: educatorId, toEducatorId: 'new-edu' }));
      expect(repo.update).toHaveBeenCalledWith(classId, { educatorId: 'new-edu' });
      expect(auditLogService.logAdminAction).toHaveBeenCalledWith(expect.objectContaining({ action: 'class_reassigned' }));
      expect(res.educator_id).toBe('new-edu');
    });
  });

  describe('other helpers', () => {
    it('getEnrolledStudents throws NotFound when class missing', async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.getEnrolledStudents('nope', orgId)).rejects.toBeInstanceOf(NotFoundException);
    });
    it('hasActiveClasses returns boolean', async () => {
      repo.findActiveClassesByEducator.mockResolvedValue([]);
      expect(await service.hasActiveClasses('edu-1', orgId)).toBe(false);
      repo.findActiveClassesByEducator.mockResolvedValue([{ id: 'c1' }]);
      expect(await service.hasActiveClasses('edu-1', orgId)).toBe(true);
    });
    it('getEducatorClassCounts delegates', async () => {
      repo.countAssignedClasses.mockResolvedValue(new Map([['edu-1', 3]]));
      const res = await service.getEducatorClassCounts(orgId, ['edu-1']);
      expect(res.get('edu-1')).toBe(3);
    });
    it('slotsOverlap via parseSlots: non-overlapping same weekday', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([{ weekday: 1, start_time: todayISO('08:00'), end_time: todayISO('09:00'), class_id: 'other' }]);
      // New slot 09:00-10:00 should NOT conflict (end == start is not overlap)
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId });
      await expect(service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '09:00', '10:00')] } as any, actorId)).resolves.toBeDefined();
    });
  });

  // ==========================================================================
  // Conflict detection compares WALL-CLOCK time, not timestamps.
  //
  // parseTimeToDate stamps today's date on each slot, and slots are stored with
  // whatever date they were created on. Comparing full timestamps therefore made
  // a class created last week and one created today look non-overlapping even at
  // identical weekday + clock time. Every test below FAILS against the old
  // timestamp-based comparison.
  // ==========================================================================
  describe('conflict detection across different creation dates', () => {
    it('educator conflict is detected when the existing slot was created days ago', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([
        { weekday: 1, start_time: shiftedISO('08:00', 7), end_time: shiftedISO('09:00', 7), class_id: 'other-class' },
      ]);
      db.classSchedule.findMany.mockResolvedValue([]);

      await expect(
        service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:30', '09:30')] } as any, actorId),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('section conflict is detected when the existing slot was created days ago', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.findSectionSchedules.mockResolvedValue([
        { weekday: 3, start_time: shiftedISO('10:00', 14), end_time: shiftedISO('11:00', 14), class_id: 'other' },
      ]);

      await expect(
        service.create(orgId, { subjectId, educatorId, sectionId: 'sec-1', schoolYearId, schedules: [makeSlot(3, '10:30', '11:30')] } as any, actorId),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('still allows adjacent slots regardless of creation date', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([
        { weekday: 1, start_time: shiftedISO('08:00', 7), end_time: shiftedISO('09:00', 7), class_id: 'other-class' },
      ]);
      db.classSchedule.findMany.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });

      // 09:00-10:00 starts exactly when the existing one ends -> not a conflict.
      await expect(
        service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '09:00', '10:00')] } as any, actorId),
      ).resolves.toBeDefined();
    });

    it('ignores same clock time on a different weekday', async () => {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([
        { weekday: 1, start_time: shiftedISO('08:00', 7), end_time: shiftedISO('09:00', 7), class_id: 'other-class' },
      ]);
      db.classSchedule.findMany.mockResolvedValue([]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });

      await expect(
        service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(2, '08:00', '09:00')] } as any, actorId),
      ).resolves.toBeDefined();
    });
  });
  // ==========================================================================
  // Rooms are OPTIONAL. No room on any slot = nothing to validate.
  // ==========================================================================
  describe('room assignment (optional)', () => {
    const roomId = 'room-201';

    function primeCreate() {
      mockResolveProgramIdSuccess();
      db.program.findFirst.mockResolvedValue({ type: 'college' });
      mockResolveSemesterSuccess();
      repo.findEducatorSchedules.mockResolvedValue([]);
      db.room.findMany.mockResolvedValue([{ id: roomId }]);
    }

    /** An existing booking on `roomId`, created 3 days ago. */
    function bookedRoom() {
      return [{
        class_id: 'other-class',
        room_id: roomId,
        weekday: 1,
        start_time: shiftedISO('08:00', 3),
        end_time: shiftedISO('09:00', 3),
        room: { name: 'Room 201' },
      }];
    }

    it('is a no-op when no slot has a room', async () => {
      primeCreate();
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue([]);

      await expect(
        service.create(orgId, { subjectId, educatorId, schoolYearId, schedules: [makeSlot(1, '08:00', '09:00')] } as any, actorId),
      ).resolves.toBeDefined();
      // Never even looks a room up when rooms aren't used.
      expect(db.room.findMany).not.toHaveBeenCalled();
    });

    it('persists the room id onto the slot', async () => {
      primeCreate();
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue([]);

      await service.create(orgId, {
        subjectId, educatorId, schoolYearId,
        schedules: [{ ...makeSlot(1, '08:00', '09:00'), roomId }],
      } as any, actorId);

      expect(repo.replaceSchedules).toHaveBeenCalledWith(
        orgId, classId,
        [expect.objectContaining({ roomId })],
      );
    });

    it('rejects a room already booked at an overlapping time', async () => {
      primeCreate();
      db.classSchedule.findMany.mockResolvedValue(bookedRoom());

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [{ ...makeSlot(1, '08:30', '09:30'), roomId }],
        } as any, actorId),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('allows the same room on a different weekday', async () => {
      primeCreate();
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue(bookedRoom());

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [{ ...makeSlot(2, '08:00', '09:00'), roomId }],
        } as any, actorId),
      ).resolves.toBeDefined();
    });

    it('allows the same room at an adjacent time on the same weekday', async () => {
      primeCreate();
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue(bookedRoom());

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [{ ...makeSlot(1, '09:00', '10:00'), roomId }],
        } as any, actorId),
      ).resolves.toBeDefined();
    });

    it('rejects a room id that does not belong to this org', async () => {
      primeCreate();
      // Ownership lookup comes back empty -> the id is foreign or bogus.
      db.room.findMany.mockResolvedValue([]);

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [{ ...makeSlot(1, '08:00', '09:00'), roomId: 'someone-elses-room' }],
        } as any, actorId),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('does not conflict with the class being edited (excludeClassId)', async () => {
      primeCreate();
      repo.findById.mockResolvedValue({
        id: classId, school_year_id: schoolYearId, subject_id: subjectId,
        educator_id: educatorId, section_id: 'sec-1',
      });
      repo.update.mockResolvedValue({ id: classId });
      // No other class competes for this section's or educator's week.
      repo.findSectionSchedules.mockResolvedValue([]);
      // The class's OWN existing booking must not block it.
      db.classSchedule.findMany.mockResolvedValue([
        { ...bookedRoom()[0], class_id: classId },
      ]);

      await expect(
        service.update(classId, orgId, {
          schedules: [{ ...makeSlot(1, '08:00', '09:00'), roomId }],
        } as any),
      ).resolves.toBeDefined();
    });

    // Two slots of the SAME class claiming one room at overlapping times. The
    // client blocks this, but the endpoint is directly reachable, so the
    // server must refuse it too.
    it('rejects two of its own slots using the same room at overlapping times', async () => {
      primeCreate();
      db.classSchedule.findMany.mockResolvedValue([]);

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [
            { ...makeSlot(1, '08:00', '10:00'), roomId },
            { ...makeSlot(1, '09:00', '11:00'), roomId },
          ],
        } as any, actorId),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('allows two of its own slots in the same room on different days', async () => {
      primeCreate();
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue([]);

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [
            { ...makeSlot(1, '08:00', '10:00'), roomId },
            { ...makeSlot(2, '08:00', '10:00'), roomId },
          ],
        } as any, actorId),
      ).resolves.toBeDefined();
    });

    it('allows two of its own slots in the same room back-to-back', async () => {
      primeCreate();
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue([]);

      // Adjacent, not overlapping: 10:00-11:00 starts as 08:00-10:00 ends.
      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [
            { ...makeSlot(1, '08:00', '10:00'), roomId },
            { ...makeSlot(1, '10:00', '12:00'), roomId },
          ],
        } as any, actorId),
      ).resolves.toBeDefined();
    });

    it('allows its own slots in two different rooms at the same time', async () => {
      primeCreate();
      db.room.findMany.mockResolvedValue([{ id: roomId }, { id: 'room-206' }]);
      repo.create.mockResolvedValue({ id: classId });
      repo.findById.mockResolvedValue({ id: classId, subject_id: subjectId });
      db.classSchedule.findMany.mockResolvedValue([]);

      await expect(
        service.create(orgId, {
          subjectId, educatorId, schoolYearId,
          schedules: [
            { ...makeSlot(1, '08:00', '10:00'), roomId },
            { ...makeSlot(1, '08:00', '10:00'), roomId: 'room-206' },
          ],
        } as any, actorId),
      ).resolves.toBeDefined();
    });

    it('does not touch schedules when only the educator changes', async () => {
      primeCreate();
      repo.findById.mockResolvedValue({
        id: classId, school_year_id: schoolYearId, subject_id: subjectId,
        educator_id: 'old-educator', section_id: 'sec-1',
      });
      repo.findSchedulesByClass.mockResolvedValue([
        { weekday: 1, start_time: shiftedISO('08:00', 3), end_time: shiftedISO('09:00', 3) },
      ]);
      repo.findEducatorSchedules.mockResolvedValue([]);
      repo.update.mockResolvedValue({ id: classId });

      await service.update(classId, orgId, { educatorId: 'new-educator' } as any);

      expect(repo.replaceSchedules).not.toHaveBeenCalled();
    });
  });
});
