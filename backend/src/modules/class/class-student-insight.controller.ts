import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ClassStudentInsightService } from './class-student-insight.service';
import { AuthGuard } from '@/commons/guards/auth.guard';
import { RolesGuard } from '@/commons/guards/role.guard';
import { Roles } from '@/commons/decorators/roles.decorator';
import { CurrentUser } from '@/commons/decorators/current-user.decorator';

@Controller('classes/:classId/students')
@UseGuards(AuthGuard, RolesGuard)
export class ClassStudentInsightController {
  constructor(private readonly service: ClassStudentInsightService) {}

  // GET /classes/:classId/students/:studentId/insight
  @Get(':studentId/insight')
  @Roles('educator', 'admin')
  getInsight(
    @Param('classId') classId: string,
    @Param('studentId') studentId: string,
    @CurrentUser() user: { org_id: string; id: string; role: string },
  ) {
    return this.service.getInsight(
      classId,
      studentId,
      user.org_id,
      user.id,
      user.role,
    );
  }
}