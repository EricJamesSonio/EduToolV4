export interface StudentYearGradeTerm {
  termId: string;
  termName: string;
  order: number;
  finalScore: number;
  finalGrade: string;
  isLocked: boolean;
}

export interface StudentYearGradeClass {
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
  terms: StudentYearGradeTerm[];
}

export interface StudentYearGradeSemesterTerm {
  termId: string;
  termName: string;
  order: number;
}

export interface StudentYearGradeSemester {
  id: string;
  name: string;
  startDate: string | null;
  terms: StudentYearGradeSemesterTerm[];
}

export interface StudentYearGradesResponse {
  schoolYearId: string;
  overallAverage: number | null;
  semesters: StudentYearGradeSemester[];
  classes: StudentYearGradeClass[];
}