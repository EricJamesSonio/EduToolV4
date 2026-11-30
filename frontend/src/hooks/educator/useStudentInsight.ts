import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import { studentInsightApi } from "@/api/educator/student-insight.api";
import type { StudentInsight } from "@/types/educator/student-insight.types";

export const useStudentInsight = (classId: string, studentId: string) => {
  return useAsyncQuery<StudentInsight>(
    queryKeys.educator.studentInsight.detail(classId, studentId),
    () => studentInsightApi.get(classId, studentId),
    { enabled: !!classId && !!studentId, meta: { preset: "detail" } },
  );
};