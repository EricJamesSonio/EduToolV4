// @/modules/student/student.controller.ts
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
  Res,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { extname } from 'path';
import { StudentService } from './student.service';
import {
  CreateStudentDto,
  UpdateStudentDto,
  UpdateStudentStatusDto,
  QueryStudentDto,
  AddEnrollmentDto,
  BulkCreateStudentDto,
} from './dto/student.dto';
import { AuthGuard } from '@/commons/guards/auth.guard';
import { RolesGuard } from '@/commons/guards/role.guard';
import {
  Roles,
  AdminOnly,
  RegistrarReadOnly,
} from '@/commons/decorators/roles.decorator';
import { CurrentUser } from '@/commons/decorators/current-user.decorator';

const STUDENT_CSV_MAX_BYTES = 5 * 1024 * 1024;
const STUDENT_CSV_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/octet-stream',
]);

@Controller('students')
@UseGuards(AuthGuard, RolesGuard)
@RegistrarReadOnly()
export class StudentController {
  constructor(private readonly studentService: StudentService) {}

  @Post()
  @Roles('admin')
  async create(
    @CurrentUser('org_id') orgId: string,
    @Body() dto: CreateStudentDto,
  ) {
    return this.studentService.create(orgId, dto);
  }

  /**
   * POST /students/bulk  @Roles(ADMIN)
   * Takes an array of names, sanitizes, generates emailNames and student IDs,
   * builds emails, checks duplicates, and creates all student accounts.
   */
  @Post('bulk')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async bulkCreate(
    @CurrentUser('org_id') orgId: string,
    @Body() dto: BulkCreateStudentDto,
  ) {
    return this.studentService.bulkCreate(orgId, dto.entries);
  }

  @Get('credentials-csv')
  @Roles('admin')
  @AdminOnly()
  async getCredentialsCsv(
    @CurrentUser('org_id') orgId: string,
    @Res() res: Response,
  ) {
    const csv = await this.studentService.getCredentialsCsv(orgId);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="student-credentials.csv"',
    );
    res.send(csv);
  }

  @Get('import-template')
  @Roles('admin')
  @AdminOnly()
  async getImportTemplate(@Res() res: Response) {
    const csv = this.studentService.getImportTemplate();
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="student-import-template.csv"',
    );
    res.send(csv);
  }

  @Post('import')
  @Roles('admin')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: STUDENT_CSV_MAX_BYTES, files: 1 },
      fileFilter: (_req, file, cb) => {
        const ext = extname(file.originalname).toLowerCase();
        if (
          ext !== '.csv' ||
          !STUDENT_CSV_MIME_TYPES.has(file.mimetype.toLowerCase())
        ) {
          cb(new BadRequestException('Only CSV files are allowed.'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  @HttpCode(HttpStatus.OK)
  async bulkImport(
    @CurrentUser('org_id') orgId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new Error('No file uploaded.');
    const csvContent = file.buffer.toString('utf-8');
    return this.studentService.bulkImport(orgId, csvContent);
  }

  @Get()
  async findAll(
    @CurrentUser('org_id') orgId: string,
    @Query() query: QueryStudentDto,
  ) {
    return this.studentService.findAll(orgId, query);
  }

  @Get(':id')
  async findById(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
  ) {
    return this.studentService.findById(id, orgId);
  }

  @Patch(':id')
  @Roles('admin')
  async update(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string, // ← ADDED
    @Body() dto: UpdateStudentDto,
  ) {
    return this.studentService.update(id, orgId, dto, actorId);
  }

  @Patch(':id/status')
  @Roles('admin')
  async updateStatus(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string, // ← ADDED
    @Body() dto: UpdateStudentStatusDto,
  ) {
    return this.studentService.updateStatus(id, orgId, dto, actorId);
  }

  @Post(':id/reset-password')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string, // ← ADDED
  ) {
    return this.studentService.resetPassword(id, orgId, actorId);
  }

  @Get(':id/enrollments')
  @Roles('admin')
  async getEnrollments(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
  ) {
    return this.studentService.getEnrollments(id, orgId);
  }

  @Post(':id/enrollments')
  @Roles('admin')
  async addEnrollment(
    @Param('id') id: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string, // ← ADDED
    @Body() dto: AddEnrollmentDto,
  ) {
    return this.studentService.addEnrollment(id, orgId, dto.classId, actorId);
  }

  @Delete(':id/enrollments/:enrollmentId')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  async deleteEnrollment(
    @Param('id') id: string,
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser('org_id') orgId: string,
    @CurrentUser('id') actorId: string, // ← ADDED
  ) {
    return this.studentService.deleteEnrollment(
      id,
      enrollmentId,
      orgId,
      actorId,
    );
  }
}