import client from "@/api/client";
import type {
  ClassGradesResponse,
  GradeClassesResponse,
  SchoolYearGradesQuery,
  SchoolYearGradesResponse,
} from "@/types/admin/school-year-grades.types";

export const schoolYearGradesApi = {
  getRoster: async (
    schoolYearId: string,
    query: SchoolYearGradesQuery,
  ): Promise<SchoolYearGradesResponse> => {
    const params: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      if ((key === "sectionId" || key === "studentType") && value === "all") {
        continue;
      }
      params[key] = value as string | number;
    }

    const res = await client.get<{
      success: boolean;
      data: SchoolYearGradesResponse;
    }>(`/school-years/${schoolYearId}/grades`, { params });
    return res.data.data;
  },

  getClasses: async (
    schoolYearId: string,
    levelId: string,
  ): Promise<GradeClassesResponse> => {
    const res = await client.get<{
      success: boolean;
      data: GradeClassesResponse;
    }>(`/school-years/${schoolYearId}/grades/classes`, {
      params: { levelId },
    });
    return res.data.data;
  },

  getClassGrades: async (
    schoolYearId: string,
    classId: string,
  ): Promise<ClassGradesResponse> => {
    const res = await client.get<{
      success: boolean;
      data: ClassGradesResponse;
    }>(`/school-years/${schoolYearId}/grades/classes/${classId}`);
    return res.data.data;
  },
};