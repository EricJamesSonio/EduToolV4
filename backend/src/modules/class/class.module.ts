import { Module, forwardRef } from '@nestjs/common';
import {
  ClassController,
  StudentClassController,
  EducatorClassController,
} from './class.controller';
import { ClassStudentInsightController } from './class-student-insight.controller';
import { ClassService } from './class.service';
import { ClassStudentInsightService } from './class-student-insight.service';
import { ClassOccupancyService } from './class-occupancy.service';
import { EducatorClassListService } from './educator-class-list.service';
import { ClassCoreModule } from './core/class-core.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { AttendanceModule } from '../attendance/attendance.module';
import { GradingSchemeTemplateModule } from '../grading-scheme-template/grading-scheme-template.module';
import { SubjectPrerequisiteModule } from '../subject-prerequisite/subject-prerequisite.module';
import { OrgScheduleConfigModule } from '../org-schedule-config/org-schedule-config.module';
import { AcademicHistoryModule } from '../academic-history/academic-history.module';

@Module({
  imports: [
    ClassCoreModule,
    EnrollmentModule,
    AuditLogModule,
    forwardRef(() => AttendanceModule),
    forwardRef(() => GradingSchemeTemplateModule),
    SubjectPrerequisiteModule,
    OrgScheduleConfigModule,
    AcademicHistoryModule,
  ],
  controllers: [
    ClassController,
    StudentClassController,
    EducatorClassController,
    ClassStudentInsightController,
  ],
  providers: [
    ClassService,
    ClassStudentInsightService,
    ClassOccupancyService,
    EducatorClassListService,
  ],
  exports: [ClassService, ClassCoreModule, ClassOccupancyService],
})
export class ClassModule {}