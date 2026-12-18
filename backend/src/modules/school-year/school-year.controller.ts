// @/modules/school-year/school-year.controller.ts
import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SchoolYearService } from './school-year.service';
import { SchoolYearReadinessService } from './school-year-readiness.service';
import { SchoolYearGradesService } from './school-year-grades.service';
import { SchoolYearGradeClassesService } from './school-year-grade-classes.service';
import { SchoolYearStudentGradesService } from './school-year-student-grades.service';
import {
  CreateSchoolYearDto,
  UpdateSchoolYearDto,
} from './dto/school-year.dto';
import {
  SchoolYearGradeClassesQueryDto,
  SchoolYearGradesQueryDto,
} from './dto/school-year-grades.dto';
import { AuthGuard } from '@/commons/guards/auth.guard';
import { RolesGuard } from '@/commons/guards/role.guard';
import { Roles } from '@/commons/decorators/roles.decorator';
import { CurrentUser } from '@/commons/decorators/current-user.decorator';
import { SchoolYearCreateResult } from './dto/school-year.dto';

@Controller('school-years')
@UseGuards(AuthGuard, RolesGuard)
export class SchoolYearController {
  constructor(
    private readonly schoolYearService: SchoolYearService,
    private readonly readinessService: SchoolYearReadinessService,
    private readonly gradesService: SchoolYearGradesService,
    private readonly gradeClassesService: SchoolYearGradeClassesService,
    private readonly studentGradesService: SchoolYearStudentGradesService,
  ) {}

  /**
   * POST /school-years  @Roles(ADMIN)
   * Creates a new school year with status = pending.
   */
  @Post()
  @Roles('admin')
  async create(
    @CurrentUser('org_id') org_id: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateSchoolYearDto,
  ): Promise<SchoolYearCreateResult> {
    return this.schoolYearService.create(org_id, dto, actorId);
  }
  /**
   * GET /school-years
   * Returns all school years for the org — all roles can view.
   */
  @Get()
  async findAll(@CurrentUser('org_id') orgId: string) {
    return this.schoolYearService.findAll(orgId);
  }

  /**
   * GET /school-years/readiness
   * Lightweight per-year readiness summaries for the org — all roles can view.
   */
  @Get('readiness')
  async getReadinessSummaries(@CurrentUser('org_id') orgId: string) {
    return this.readinessService.summarizeAll(orgId);
  }

  /**
   * GET /school-years/:id/readiness
   * Full readiness detail (blocking + warnings) for a single school year.
   */
  @Get(':id/readiness')
  async getReadiness(
    @CurrentUser('org_id') orgId: string,
    @Param('id') id: string,
  ) {
    return this.readinessService.detail(orgId, id);
  }

  /**
   * GET /school-years/:id/grades  @Roles(ADMIN)
   * Students of one department / course / strand / level with their grades.
   * Supports search, section, regular/irregular filters, sorting, pagination.
   */
  @Get(':id/grades')
  @Roles('admin')
  async getGrades(
    @CurrentUser('org_id') orgId: string,
    @Param('id') id: string,
    @Query() query: SchoolYearGradesQueryDto,
  ) {
    return this.gradesService.getRoster(orgId, id, query);
  }

  /**
   * GET /school-years/:id/grades/classes?levelId=  @Roles(ADMIN)
   * Classes that belong to one level of the school year.
   */
  @Get(':id/grades/classes')
  @Roles('admin')
  async getGradeClasses(
    @CurrentUser('org_id') orgId: string,
    @Param('id') id: string,
    @Query() query: SchoolYearGradeClassesQueryDto,
  ) {
    return this.gradeClassesService.listClasses(orgId, id, query);
  }

  /**
   * GET /school-years/:id/grades/classes/:classId  @Roles(ADMIN)
   * Per-student grades of one class across every term.
   */
  @Get(':id/grades/classes/:classId')
  @Roles('admin')
  async getClassGrades(
    @CurrentUser('org_id') orgId: string,
    @Param('id') id: string,
    @Param('classId') classId: string,
  ) {
    return this.gradeClassesService.getClassGrades(orgId, id, classId);
  }

  /**
   * GET /school-years/:id/grades/students/:studentId  @Roles(ADMIN)
   * One student's classes and term grades within a single school year.
   */
  @Get(':id/grades/students/:studentId')
  @Roles('admin')
  async getStudentGrades(
    @CurrentUser('org_id') orgId: string,
    @Param('id') id: string,
    @Param('studentId') studentId: string,
  ) {
    return this.studentGradesService.getStudentGrades(orgId, id, studentId);
  }

  /**
   * PATCH /school-years/:id/activate  @Roles(ADMIN)
   * Transitions a pending school year to active.
   * Only one active year allowed at a time.
   */
  @Patch(':id/activate')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async activate(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.schoolYearService.activate(id, orgId, actorId);
  }

  @Patch(':id/end')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async end(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.schoolYearService.end(id, orgId, actorId);
  }

  @Patch(':id')
  @Roles('admin')
  async update(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateSchoolYearDto,
  ) {
    return this.schoolYearService.update(id, orgId, dto, actorId);
  }

  /**
   * GET /school-years/:id/deletion-check  @Roles(ADMIN)
   * What blocks the delete and what goes with it (departments, levels,
   * sections, subjects, ...). The DELETE re-runs the check in-transaction.
   */
  @Get(':id/deletion-check')
  @Roles('admin')
  async deletionCheck(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
  ) {
    return this.schoolYearService.deletionCheck(id, orgId);
  }

  /**
   * DELETE /school-years/:id  @Roles(ADMIN)
   * Hard-deletes an unused school year: every department cascades through
   * the shared program logic first, then year-level rows, then the year.
   * Blocked by any enrolled student, application, class, or an active year.
   */
  @Delete(':id')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async remove(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.schoolYearService.remove(id, orgId, actorId);
  }
}