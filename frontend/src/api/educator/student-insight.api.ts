import client from "@/api/client";
import type { StudentInsight } from "@/types/educator/student-insight.types";

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

export const studentInsightApi = {
  /**
   * GET /classes/:classId/students/:studentId/insight
   */
  get: async (classId: string, studentId: string): Promise<StudentInsight> => {
    const res = await client.get<ApiResponse<StudentInsight>>(
      `/classes/${classId}/students/${studentId}/insight`,
    );
    return res.data.data;
  },
};