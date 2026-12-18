import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export type GradeStudentTypeFilter = 'all' | 'regular' | 'irregular';

export type GradeSortOption =
  | 'name_asc'
  | 'name_desc'
  | 'grade_high'
  | 'grade_low'
  | 'section';

export type ClassMark = 'passed' | 'failed' | 'not_applicable' | 'irregular';

export class SchoolYearGradesQueryDto {
  @IsString()
  programId: string;

  @IsOptional()
  @IsString()
  courseId?: string;

  @IsOptional()
  @IsString()
  strandId?: string;

  @IsOptional()
  @IsString()
  levelId?: string;

  @IsOptional()
  @IsString()
  sectionId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsIn(['all', 'regular', 'irregular'])
  studentType?: GradeStudentTypeFilter;

  @IsOptional()
  @IsIn(['name_asc', 'name_desc', 'grade_high', 'grade_low', 'section'])
  sort?: GradeSortOption;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class SchoolYearGradeClassesQueryDto {
  @IsString()
  levelId: string;
}

export interface GradeTermEntry {
  termId: string;
  termName: string;
  semesterName: string;
  finalScore: number;
  finalGrade: string;
  isLocked: boolean;
}

export interface GradeSubjectEntry {
  classId: string;
  subjectName: string;
  subjectCode: string | null;
  average: number | null;
  terms: GradeTermEntry[];
}

export interface GradeStudentRow {
  studentId: string;
  studentName: string;
  studentCode: string;
  programEnrollmentId: string;
  isRegular: boolean;
  level: { id: string; name: string } | null;
  course: { id: string; name: string; code: string | null } | null;
  strand: { id: string; name: string } | null;
  section: { id: string; name: string } | null;
  average: number | null;
  subjects: GradeSubjectEntry[];
}

export interface GradeSectionOption {
  id: string;
  name: string;
  count: number;
}

export interface SchoolYearGradesResponse {
  data: GradeStudentRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  filters: {
    sections: GradeSectionOption[];
    noSectionCount: number;
    regularCount: number;
    irregularCount: number;
    totalStudents: number;
  };
  summary: {
    averageGrade: number | null;
  };
}

export interface GradeClassSummary {
  id: string;
  subjectName: string;
  subjectCode: string | null;
  sectionId: string | null;
  sectionName: string | null;
  educatorName: string | null;
  semesterName: string | null;
  studentCount: number;
}

export interface GradeClassesResponse {
  classes: GradeClassSummary[];
}

export interface ClassGradeTerm {
  termId: string;
  termName: string;
  semesterName: string;
}

export interface ClassGradeCell {
  finalScore: number;
  finalGrade: string;
  isLocked: boolean;
}

export interface ClassGradeStudent {
  studentId: string;
  studentName: string;
  studentCode: string;
  sectionId: string | null;
  sectionName: string | null;
  isRegular: boolean;
  tookClass: boolean;
  mark: ClassMark | null;
  grades: Record<string, ClassGradeCell>;
  average: number | null;
}

export interface ClassGradesResponse {
  classInfo: {
    id: string;
    subjectName: string;
    subjectCode: string | null;
    sectionName: string | null;
    educatorName: string | null;
    semesterName: string | null;
  };
  isFinalized: boolean;
  terms: ClassGradeTerm[];
  students: ClassGradeStudent[];
  termAverages: Record<string, number | null>;
  overallAverage: number | null;
}