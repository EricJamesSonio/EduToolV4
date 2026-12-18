export type GradeStudentType = "all" | "regular" | "irregular";

export type GradeSort =
  | "name_asc"
  | "name_desc"
  | "grade_high"
  | "grade_low"
  | "section";

export type ClassMark = "passed" | "failed" | "not_applicable" | "irregular";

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

export interface SchoolYearGradesQuery {
  programId: string;
  courseId?: string;
  strandId?: string;
  levelId?: string;
  sectionId?: string;
  search?: string;
  studentType?: GradeStudentType;
  sort?: GradeSort;
  page?: number;
  limit?: number;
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