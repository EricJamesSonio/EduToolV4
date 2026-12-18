"use client";

import { useMemo, useState } from "react";
import { GraduationCap, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import { SchoolYearSelector } from "@/components/shared/SchoolYearSelector";
import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import { schoolYearApi } from "@/api/admin/school-year.api";
import { useAcademicFullHistory } from "@/hooks/admin/useAcademicHistory";
import { useStudentYearGrades } from "@/hooks/admin/useSchoolYearGrades";
import { cn } from "@/lib/utils";
import type { FullHistorySchoolYear } from "@/types/academic-history.types";
import type { StudentGradeClass } from "@/types/admin/student-grades.types";

interface Props {
  studentId: string;
}

type Placement = FullHistorySchoolYear["programEnrollments"][number];

interface SemesterGroup {
  id: string;
  name: string;
  start: number;
  classes: StudentGradeClass[];
  terms: { id: string; name: string; order: number }[];
}

const HEAD =
  "border border-border bg-muted px-2 py-2 text-xs font-semibold text-left whitespace-nowrap";
const CELL = "border border-border px-2 py-1.5 text-xs whitespace-nowrap";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function placementLabel(p: Placement): string {
  const course = p.course
    ? p.course.code
      ? `${p.course.code} - ${p.course.name}`
      : p.course.name
    : null;
  return [p.program.name, course, p.strand?.name ?? null, p.level?.name ?? null]
    .filter(Boolean)
    .join(" · ");
}

export function StudentGradesPanel({ studentId }: Props): React.JSX.Element {
  const [yearOverride, setYearOverride] = useState<string | null>(null);
  const [placementOverride, setPlacementOverride] = useState<string>("all");

  // Both queries are already cached by the page / Academic History panel.
  const { data: historyRaw, isLoading: historyLoading } =
    useAcademicFullHistory(studentId);
  const { data: schoolYearsRaw, isLoading: yearsLoading } = useAsyncQuery(
    queryKeys.admin.schoolYears.list(),
    schoolYearApi.getAll,
  );

  const history = useMemo(
    () => (historyRaw ?? []) as FullHistorySchoolYear[],
    [historyRaw],
  );

  const joinedYears = useMemo(() => {
    const joinedIds = new Set(history.map((h) => h.schoolYear.id));
    return (schoolYearsRaw ?? []).filter((sy) => joinedIds.has(sy.id));
  }, [history, schoolYearsRaw]);

  // Active year if the student is in it, otherwise the latest year joined
  // (history is ordered by enrolment date, oldest first).
  const defaultYearId = useMemo(() => {
    const active = history.find((h) => h.schoolYear.status === "active");
    if (active) return active.schoolYear.id;
    return history[history.length - 1]?.schoolYear.id ?? null;
  }, [history]);

  const schoolYearId =
    yearOverride && history.some((h) => h.schoolYear.id === yearOverride)
      ? yearOverride
      : defaultYearId;

  const placements = useMemo(
    () =>
      history.find((h) => h.schoolYear.id === schoolYearId)
        ?.programEnrollments ?? [],
    [history, schoolYearId],
  );

  const placementId = placements.some((p) => p.id === placementOverride)
    ? placementOverride
    : "all";
  const selectedPlacement =
    placements.find((p) => p.id === placementId) ?? null;

  const {
    data: gradesData,
    isLoading: gradesLoading,
    isError: gradesError,
  } = useStudentYearGrades(studentId, schoolYearId);

  const visibleClasses = useMemo(() => {
    const classes = gradesData?.classes ?? [];
    if (!selectedPlacement) return classes;
    return classes.filter((c) => {
      if (c.programId && c.programId !== selectedPlacement.program.id) {
        return false;
      }
      if (
        c.levelId &&
        selectedPlacement.level &&
        c.levelId !== selectedPlacement.level.id
      ) {
        return false;
      }
      return true;
    });
  }, [gradesData, selectedPlacement]);

  const groups = useMemo(() => {
    const semesterById = new Map(
      (gradesData?.semesters ?? []).map((s) => [s.id, s]),
    );
    const map = new Map<string, SemesterGroup>();
    for (const c of visibleClasses) {
      let group = map.get(c.semesterId);
      if (!group) {
        const semester = semesterById.get(c.semesterId);
        group = {
          id: c.semesterId,
          name: c.semesterName ?? semester?.name ?? "Semester",
          start: c.semesterStartDate
            ? new Date(c.semesterStartDate).getTime()
            : Number.MAX_SAFE_INTEGER,
          classes: [],
          // Every term of the semester, graded or not.
          terms: (semester?.terms ?? []).map((t) => ({
            id: t.termId,
            name: t.termName,
            order: t.order,
          })),
        };
        map.set(c.semesterId, group);
      }
      group.classes.push(c);
      for (const t of c.terms) {
        if (!group.terms.some((x) => x.id === t.termId)) {
          group.terms.push({ id: t.termId, name: t.termName, order: t.order });
        }
      }
    }
    const list = Array.from(map.values());
    for (const group of list) {
      group.terms.sort((a, b) => a.order - b.order);
    }
    return list.sort(
      (a, b) => a.start - b.start || a.name.localeCompare(b.name),
    );
  }, [visibleClasses, gradesData]);

  const overallAverage = useMemo(() => {
    const averages = visibleClasses
      .map((c) => c.average)
      .filter((v): v is number => v !== null);
    if (averages.length === 0) return null;
    return round2(averages.reduce((sum, v) => sum + v, 0) / averages.length);
  }, [visibleClasses]);

  const handleSelectYear = (yearId: string) => {
    setYearOverride(yearId);
    setPlacementOverride("all");
  };

  if (historyLoading) {
    return (
      <div className="rounded-lg border bg-card p-5 space-y-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (history.length === 0 || !schoolYearId) {
    return (
      <div className="rounded-lg border bg-card p-5">
        <EmptyState
          title="No grades yet"
          description="This student has not joined any school year yet."
          icon={GraduationCap}
        />
      </div>
    );
  }

  return (
    <div className="rounded-lg border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold not-interactive">Grades</h2>
          {gradesData && (
            <span className="text-xs text-muted-foreground not-interactive">
              Overall: {overallAverage !== null ? `${overallAverage}%` : "-"}
            </span>
          )}
        </div>
        <div className="w-full sm:w-auto">
          <SchoolYearSelector
            schoolYears={joinedYears}
            isLoading={yearsLoading}
            selectedId={schoolYearId}
            onSelect={handleSelectYear}
          />
        </div>
      </div>

      {placements.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={placementId === "all" ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => setPlacementOverride("all")}
          >
            All
          </Button>
          {placements.map((p) => (
            <Button
              key={p.id}
              size="sm"
              variant={placementId === p.id ? "default" : "outline"}
              className="h-7 text-xs"
              onClick={() => setPlacementOverride(p.id)}
            >
              {placementLabel(p)}
              {p.status === "ended" ? " (ended)" : ""}
            </Button>
          ))}
        </div>
      ) : placements.length === 1 ? (
        <p className="text-xs text-muted-foreground not-interactive">
          {placementLabel(placements[0])}
          {placements[0].section ? ` · ${placements[0].section.name}` : ""}
        </p>
      ) : null}

      {gradesLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-full rounded-md" />
          ))}
        </div>
      ) : gradesError ? (
        <p className="py-6 text-center text-sm text-destructive not-interactive">
          Failed to load grades.
        </p>
      ) : groups.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground not-interactive">
          No classes or grades for the selected school year.
        </p>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.id} className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground not-interactive">
                {group.name}
              </p>
              <div className="overflow-auto">
                <table className="w-full border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <th className={HEAD}>Subject</th>
                      {group.terms.map((term) => (
                        <th key={term.id} className={cn(HEAD, "text-center")}>
                          {term.name}
                        </th>
                      ))}
                      <th className={cn(HEAD, "text-center")}>Average %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.classes.map((c) => (
                      <tr
                        key={c.classId}
                        className="hover:bg-muted/20 transition-colors"
                      >
                        <td className={cn(CELL, "font-medium")}>
                          <span className="inline-flex items-center gap-2">
                            {c.subjectName}
                            {c.subjectCode && (
                              <span className="text-[10px] font-normal text-muted-foreground">
                                {c.subjectCode}
                              </span>
                            )}
                            {c.outcome && (
                              <Badge
                                variant="outline"
                                className="text-[10px] font-normal capitalize"
                              >
                                {c.outcome.replace(/_/g, " ")}
                              </Badge>
                            )}
                          </span>
                        </td>
                        {group.terms.map((term) => {
                          const cell = c.terms.find(
                            (t) => t.termId === term.id,
                          );
                          if (!cell) {
                            return (
                              <td
                                key={term.id}
                                className={cn(
                                  CELL,
                                  "text-center text-muted-foreground",
                                )}
                              >
                                -
                              </td>
                            );
                          }
                          return (
                            <td
                              key={term.id}
                              className={cn(CELL, "text-center tabular-nums")}
                            >
                              <span className="inline-flex items-center justify-center gap-1">
                                <span className="font-semibold">
                                  {cell.finalGrade}
                                </span>
                                <span className="text-muted-foreground">
                                  ({cell.finalScore})
                                </span>
                                {cell.isLocked && (
                                  <Lock className="h-3 w-3 text-muted-foreground" />
                                )}
                              </span>
                            </td>
                          );
                        })}
                        <td
                          className={cn(
                            CELL,
                            "text-center tabular-nums font-semibold bg-muted/30",
                          )}
                        >
                          {c.average !== null ? c.average : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}