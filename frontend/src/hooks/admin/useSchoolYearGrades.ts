import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { schoolYearGradesApi } from "@/api/admin/school-year-grades.api";
import type {
  ClassGradesResponse,
  GradeClassesResponse,
  SchoolYearGradesQuery,
  SchoolYearGradesResponse,
} from "@/types/admin/school-year-grades.types";
import type { StudentYearGradesResponse } from "@/types/admin/student-grades.types";

export const useSchoolYearGrades = (
  schoolYearId: string,
  query: SchoolYearGradesQuery,
  enabled: boolean = true,
) => {
  return useAsyncQuery<SchoolYearGradesResponse>(
    ["admin", "schoolYears", "grades", schoolYearId, query],
    () => schoolYearGradesApi.getRoster(schoolYearId, query),
    { enabled: enabled && !!schoolYearId && !!query.programId },
  );
};

export const useSchoolYearGradeClasses = (
  schoolYearId: string,
  levelId: string | null,
) => {
  return useAsyncQuery<GradeClassesResponse>(
    ["admin", "schoolYears", "gradeClasses", schoolYearId, levelId],
    () => schoolYearGradesApi.getClasses(schoolYearId, levelId as string),
    { enabled: !!schoolYearId && !!levelId },
  );
};

export const useSchoolYearClassGrades = (
  schoolYearId: string,
  classId: string | null,
) => {
  return useAsyncQuery<ClassGradesResponse>(
    ["admin", "schoolYears", "classGrades", schoolYearId, classId],
    () => schoolYearGradesApi.getClassGrades(schoolYearId, classId as string),
    { enabled: !!schoolYearId && !!classId },
  );
};

// Keyed under students.detail(studentId) so a student-level invalidation
// also refreshes these grades, and each school year caches on its own.
export const useStudentYearGrades = (
  studentId: string,
  schoolYearId: string | null,
) => {
  return useAsyncQuery<StudentYearGradesResponse>(
    ["admin", "students", "detail", studentId, "grades", schoolYearId],
    () =>
      schoolYearGradesApi.getStudentGrades(schoolYearId as string, studentId),
    {
      enabled: !!studentId && !!schoolYearId,
      meta: { preset: "detail" },
    },
  );
};