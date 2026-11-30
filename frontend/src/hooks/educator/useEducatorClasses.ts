import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import { educatorClassApi } from "@/api/educator/class.api";
import type { EducatorClass } from "@/types/educator/class.types";

export const useEducatorClasses = () => {
  return useAsyncQuery<EducatorClass[]>(
    queryKeys.educator.classes.list(),
    educatorClassApi.getMyClasses,
  );
};

/** One class picked out of the shared list query (no extra request key). */
export const useEducatorClassSummary = (classId: string) => {
  const { data, isLoading } = useEducatorClasses();
  return {
    summary: data?.find((cls) => cls.id === classId),
    isLoading,
  };
};

export const useEducatorClass = (classId: string) => {
  return useAsyncQuery<EducatorClass>(
    queryKeys.educator.classes.detail(classId),
    () => educatorClassApi.getOne(classId),
    { enabled: !!classId },
  );
};