"use client";

import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export interface GradesDrilldownState {
  programId: string | null;
  courseId: string | null;
  strandId: string | null;
  levelId: string | null;
  classId: string | null;
  overview: string | null;
}

const PARAM_KEYS: Record<keyof GradesDrilldownState, string> = {
  programId: "gProgram",
  courseId: "gCourse",
  strandId: "gStrand",
  levelId: "gLevel",
  classId: "gClass",
  overview: "gOverview",
};

export function useGradesDrilldown() {
  const router = useRouter();
  const params = useSearchParams();

  const state: GradesDrilldownState = {
    programId: params.get(PARAM_KEYS.programId),
    courseId: params.get(PARAM_KEYS.courseId),
    strandId: params.get(PARAM_KEYS.strandId),
    levelId: params.get(PARAM_KEYS.levelId),
    classId: params.get(PARAM_KEYS.classId),
    overview: params.get(PARAM_KEYS.overview),
  };

  const canGoBack = Object.values(state).some((value) => value !== null);

  const push = useCallback(
    (next: Partial<GradesDrilldownState>) => {
      const url = new URL(window.location.href);
      (Object.keys(next) as (keyof GradesDrilldownState)[]).forEach((key) => {
        const value = next[key];
        const paramName = PARAM_KEYS[key];
        if (value === null || value === undefined) {
          url.searchParams.delete(paramName);
        } else {
          url.searchParams.set(paramName, value);
        }
      });
      router.replace(url.pathname + url.search);
    },
    [router],
  );

  const selectProgram = useCallback(
    (programId: string) =>
      push({
        programId,
        courseId: null,
        strandId: null,
        levelId: null,
        classId: null,
        overview: null,
      }),
    [push],
  );

  const selectCourse = useCallback(
    (courseId: string) =>
      push({
        courseId,
        strandId: null,
        levelId: null,
        classId: null,
        overview: null,
      }),
    [push],
  );

  const selectStrand = useCallback(
    (strandId: string) =>
      push({
        strandId,
        courseId: null,
        levelId: null,
        classId: null,
        overview: null,
      }),
    [push],
  );

  const selectLevel = useCallback(
    (levelId: string) => push({ levelId, classId: null, overview: null }),
    [push],
  );

  const selectClass = useCallback(
    (classId: string) => push({ classId, overview: null }),
    [push],
  );

  const showOverview = useCallback(
    () => push({ overview: "1", classId: null }),
    [push],
  );

  const backToClasses = useCallback(
    () => push({ classId: null, overview: null }),
    [push],
  );

  const backToPrograms = useCallback(
    () =>
      push({
        programId: null,
        courseId: null,
        strandId: null,
        levelId: null,
        classId: null,
        overview: null,
      }),
    [push],
  );

  const backToProgram = useCallback(
    () =>
      push({
        courseId: null,
        strandId: null,
        levelId: null,
        classId: null,
        overview: null,
      }),
    [push],
  );

  const backToGroup = useCallback(
    () => push({ levelId: null, classId: null, overview: null }),
    [push],
  );

  // One step up the hierarchy: class -> class list -> levels -> course/strand
  // list -> departments. Returns false when already at the top.
  const goBack = useCallback((): boolean => {
    if (state.classId) {
      push({ classId: null, overview: null });
      return true;
    }
    if (state.overview) {
      push({ overview: null });
      return true;
    }
    if (state.levelId) {
      push({ levelId: null });
      return true;
    }
    if (state.courseId || state.strandId) {
      push({ courseId: null, strandId: null });
      return true;
    }
    if (state.programId) {
      push({ programId: null });
      return true;
    }
    return false;
  }, [push, state.classId, state.overview, state.levelId, state.courseId, state.strandId, state.programId]);

  return {
    state,
    canGoBack,
    goBack,
    selectProgram,
    selectCourse,
    selectStrand,
    selectLevel,
    selectClass,
    showOverview,
    backToClasses,
    backToPrograms,
    backToProgram,
    backToGroup,
  };
}