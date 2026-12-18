export interface StudentGradeTerm {
  termId: string;
  termName: string;
  order: number;
  finalScore: number;
  finalGrade: string;
  isLocked: boolean;
}

export interface StudentGradeClass {
  classId: string;
  subjectName: string;
  subjectCode: string | null;
  programId: string | null;
  levelId: string | null;
  semesterId: string;
  semesterName: string | null;
  semesterStartDate: string | null;
  outcome: string | null;
  average: number | null;
  terms: StudentGradeTerm[];
}

export interface StudentGradeSemesterTerm {
  termId: string;
  termName: string;
  order: number;
}

export interface StudentGradeSemester {
  id: string;
  name: string;
  startDate: string | null;
  terms: StudentGradeSemesterTerm[];
}

export interface StudentYearGradesResponse {
  schoolYearId: string;
  overallAverage: number | null;
  semesters: StudentGradeSemester[];
  classes: StudentGradeClass[];
}