"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Lock, Search } from "lucide-react";
import { useSchoolYearClassGrades } from "@/hooks/admin/useSchoolYearGrades";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  ClassGradeStudent,
  ClassMark,
  GradeSort,
  GradeStudentType,
} from "@/types/admin/school-year-grades.types";

interface ClassGradesViewProps {
  schoolYearId: string;
  classId: string;
}

const NUMBER_W = 48;
const NAME_W = 220;
const ROW1_H = 44;

const HEAD =
  "sticky border border-border bg-muted px-2 py-2 text-xs font-semibold text-left whitespace-nowrap";
const CELL = "border border-border px-2 py-1.5 text-xs whitespace-nowrap";

const TYPE_LABELS: Record<GradeStudentType, string> = {
  all: "All students",
  regular: "Regular",
  irregular: "Irregular",
};

const MARK_META: Record<
  ClassMark,
  { label: string; className: string; title: string }
> = {
  passed: {
    label: "Passed",
    className: "text-emerald-600",
    title: "Took this class and passed",
  },
  failed: {
    label: "Failed",
    className: "text-destructive",
    title: "Took this class and failed",
  },
  not_applicable: {
    label: "N/A",
    className: "text-muted-foreground",
    title: "Did not take this subject",
  },
  irregular: {
    label: "Irregular",
    className: "text-amber-600",
    title: "Irregular student - cannot take this subject",
  },
};

function SortIcon({
  active,
  desc,
}: {
  active: boolean;
  desc: boolean;
}): React.JSX.Element {
  const Icon = !active ? ArrowUpDown : desc ? ArrowDown : ArrowUp;
  return (
    <Icon
      className={cn("h-3 w-3", active ? "text-primary" : "text-muted-foreground")}
    />
  );
}

export function ClassGradesView({
  schoolYearId,
  classId,
}: ClassGradesViewProps): React.JSX.Element {
  const router = useRouter();
  const { data, isLoading, isError } = useSchoolYearClassGrades(
    schoolYearId,
    classId,
  );

  const [search, setSearch] = useState("");
  const [sectionId, setSectionId] = useState("all");
  const [studentType, setStudentType] = useState<GradeStudentType>("all");
  const [sort, setSort] = useState<GradeSort>("name_asc");

  const students = useMemo(() => data?.students ?? [], [data]);
  const enrolledCount = useMemo(
    () => students.filter((s) => s.tookClass).length,
    [students],
  );

  const sections = useMemo(() => {
    const seen = new Map<string, string>();
    for (const s of students) {
      if (s.sectionId && s.sectionName) seen.set(s.sectionId, s.sectionName);
    }
    return Array.from(seen.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [students]);

  const hasNoSection = students.some((s) => !s.sectionId);

  const sectionLabel =
    sectionId === "all"
      ? "All Sections"
      : sectionId === "none"
        ? "No section"
        : (sections.find((s) => s.id === sectionId)?.name ?? "All Sections");

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = students.filter((s) => {
      if (sectionId === "none" && s.sectionId) return false;
      if (sectionId !== "all" && sectionId !== "none" && s.sectionId !== sectionId) {
        return false;
      }
      if (studentType === "regular" && !s.isRegular) return false;
      if (studentType === "irregular" && s.isRegular) return false;
      if (needle) {
        const haystack = `${s.studentName} ${s.studentCode}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

    const byName = (a: ClassGradeStudent, b: ClassGradeStudent) =>
      a.studentName.localeCompare(b.studentName, undefined, {
        sensitivity: "base",
      });

    return [...filtered].sort((a, b) => {
      if (sort === "name_desc") return -byName(a, b);
      if (sort === "grade_high" || sort === "grade_low") {
        const x = a.average;
        const y = b.average;
        if (x === null && y === null) return byName(a, b);
        if (x === null) return 1;
        if (y === null) return -1;
        const diff = sort === "grade_high" ? y - x : x - y;
        return diff !== 0 ? diff : byName(a, b);
      }
      if (sort === "section") {
        const sa = a.sectionName;
        const sb = b.sectionName;
        if (!sa && !sb) return byName(a, b);
        if (!sa) return 1;
        if (!sb) return -1;
        const diff = sa.localeCompare(sb, undefined, { numeric: true });
        return diff !== 0 ? diff : byName(a, b);
      }
      return byName(a, b);
    });
  }, [students, search, sectionId, studentType, sort]);

  const hasActiveFilter =
    search !== "" || sectionId !== "all" || studentType !== "all";

  const handleView = (studentId: string) => {
    const back = encodeURIComponent(
      window.location.pathname + window.location.search,
    );
    router.push(`/admin/students/${studentId}?back=${back}`);
  };

  if (isLoading) {
    return (
      <div className="space-y-2 rounded-lg border bg-card p-4">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-9 w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="rounded-lg border bg-card px-6 py-10 text-center">
        <p className="text-sm text-destructive not-interactive">
          Failed to load class grades.
        </p>
      </div>
    );
  }

  const { classInfo, terms, termAverages, overallAverage, isFinalized } = data;

  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex items-start justify-between gap-3 flex-wrap px-4 py-3 border-b bg-muted/30">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-base font-semibold not-interactive">
              {classInfo.subjectName}
            </span>
            {classInfo.subjectCode && (
              <Badge variant="outline" className="text-xs font-normal">
                {classInfo.subjectCode}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground not-interactive">
            {[
              classInfo.sectionName ? `Section ${classInfo.sectionName}` : null,
              classInfo.educatorName,
              classInfo.semesterName,
            ]
              .filter(Boolean)
              .join(" | ") || "No details"}
          </p>
          {!isFinalized && (
            <p className="text-xs text-muted-foreground not-interactive">
              Results appear once all grades are finalized.
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground not-interactive">
          <span>Students: {enrolledCount}</span>
          <span>
            Class avg: {overallAverage !== null ? `${overallAverage}%` : "-"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap px-4 py-3 border-b">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or student ID"
            className="h-8 pl-8 text-sm"
          />
        </div>

        <Select
          value={sectionId}
          onValueChange={(v) => {
            if (v !== null) setSectionId(v);
          }}
        >
          <SelectTrigger className="h-8 text-xs w-40">
            <span className="flex flex-1 truncate text-left">{sectionLabel}</span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sections</SelectItem>
            {sections.map((section) => (
              <SelectItem key={section.id} value={section.id}>
                {section.name}
              </SelectItem>
            ))}
            {hasNoSection && <SelectItem value="none">No section</SelectItem>}
          </SelectContent>
        </Select>

        <Select
          value={studentType}
          onValueChange={(v) => {
            if (v !== null) setStudentType(v as GradeStudentType);
          }}
        >
          <SelectTrigger className="h-8 text-xs w-36">
            <span className="flex flex-1 truncate text-left">
              {TYPE_LABELS[studentType]}
            </span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All students</SelectItem>
            <SelectItem value="regular">Regular</SelectItem>
            <SelectItem value="irregular">Irregular</SelectItem>
          </SelectContent>
        </Select>

        {hasActiveFilter && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              setSearch("");
              setSectionId("all");
              setStudentType("all");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground not-interactive">
          {students.length === 0
            ? "No students in this class yet."
            : "No students match your filters."}
        </p>
      ) : (
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr style={{ height: ROW1_H }}>
                <th
                  rowSpan={2}
                  className={cn(HEAD, "z-30 text-center")}
                  style={{ left: 0, minWidth: NUMBER_W, width: NUMBER_W }}
                >
                  #
                </th>
                <th
                  rowSpan={2}
                  className={cn(HEAD, "z-30")}
                  style={{
                    left: NUMBER_W,
                    minWidth: NAME_W,
                    width: NAME_W,
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort(sort === "name_asc" ? "name_desc" : "name_asc")
                    }
                    className="inline-flex items-center gap-1 hover:text-primary"
                  >
                    Student Name
                    <SortIcon
                      active={sort === "name_asc" || sort === "name_desc"}
                      desc={sort === "name_desc"}
                    />
                  </button>
                </th>
                <th rowSpan={2} className={cn(HEAD, "z-20")}>
                  Student ID
                </th>
                <th rowSpan={2} className={cn(HEAD, "z-20")}>
                  <button
                    type="button"
                    onClick={() => setSort("section")}
                    className="inline-flex items-center gap-1 hover:text-primary"
                  >
                    Section
                    <SortIcon active={sort === "section"} desc={false} />
                  </button>
                </th>
                <th rowSpan={2} className={cn(HEAD, "z-20")}>
                  Type
                </th>
                {terms.map((term) => (
                  <th
                    key={term.termId}
                    colSpan={2}
                    className={cn(HEAD, "z-20 text-center leading-tight")}
                    style={{ minWidth: 130 }}
                    title={`${term.semesterName} ${term.termName}`.trim()}
                  >
                    {term.semesterName && (
                      <span className="block text-[10px] font-normal text-muted-foreground">
                        {term.semesterName}
                      </span>
                    )}
                    <span className="block">{term.termName}</span>
                  </th>
                ))}
                <th
                  rowSpan={2}
                  className={cn(HEAD, "z-20 text-center")}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort(sort === "grade_high" ? "grade_low" : "grade_high")
                    }
                    className="inline-flex items-center gap-1 hover:text-primary"
                  >
                    Average %
                    <SortIcon
                      active={sort === "grade_high" || sort === "grade_low"}
                      desc={sort !== "grade_low"}
                    />
                  </button>
                </th>
                <th rowSpan={2} className={cn(HEAD, "z-20 text-center")}>
                  Result
                </th>
              </tr>
              <tr>
                {terms.map((term) => (
                  <SubHeadPair key={term.termId} />
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((student, index) => (
                <tr
                  key={student.studentId}
                  className="hover:bg-muted/20 transition-colors"
                >
                  <td
                    className={cn(
                      CELL,
                      "sticky z-10 bg-card text-center text-muted-foreground tabular-nums",
                    )}
                    style={{ left: 0, minWidth: NUMBER_W, width: NUMBER_W }}
                  >
                    {index + 1}
                  </td>
                  <td
                    className={cn(CELL, "sticky z-10 bg-card font-medium")}
                    style={{ left: NUMBER_W, minWidth: NAME_W, width: NAME_W }}
                  >
                    <button
                      type="button"
                      onClick={() => handleView(student.studentId)}
                      className="max-w-full truncate text-left hover:text-primary hover:underline"
                      title={student.studentName}
                    >
                      {student.studentName}
                    </button>
                  </td>
                  <td className={cn(CELL, "text-muted-foreground")}>
                    {student.studentCode || "-"}
                  </td>
                  <td className={CELL}>
                    {student.sectionName ?? (
                      <span className="italic text-warning">No section</span>
                    )}
                  </td>
                  <td
                    className={cn(
                      CELL,
                      student.isRegular ? "text-foreground" : "text-amber-600",
                    )}
                  >
                    {student.isRegular ? "Regular" : "Irregular"}
                  </td>
                  {terms.map((term) => {
                    const cell = student.grades[term.termId];
                    if (!cell) {
                      return (
                        <TermCells key={term.termId} score={null} grade={null} locked={false} />
                      );
                    }
                    return (
                      <TermCells
                        key={term.termId}
                        score={cell.finalScore}
                        grade={cell.finalGrade}
                        locked={cell.isLocked}
                      />
                    );
                  })}
                  <td
                    className={cn(
                      CELL,
                      "text-center tabular-nums font-semibold bg-muted/30",
                    )}
                  >
                    {student.average !== null ? student.average : "-"}
                  </td>
                  <ResultCell mark={student.mark} />
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/40">
                <td
                  colSpan={2}
                  className={cn(CELL, "sticky z-10 bg-muted font-semibold")}
                  style={{ left: 0 }}
                >
                  Class average
                </td>
                <td colSpan={3} className={cn(CELL, "bg-muted/40")} />
                {terms.map((term) => (
                  <td
                    key={term.termId}
                    colSpan={2}
                    className={cn(
                      CELL,
                      "text-center tabular-nums font-semibold bg-muted/40",
                    )}
                  >
                    {termAverages[term.termId] !== null &&
                    termAverages[term.termId] !== undefined
                      ? termAverages[term.termId]
                      : "-"}
                  </td>
                ))}
                <td
                  className={cn(
                    CELL,
                    "text-center tabular-nums font-semibold bg-muted/40",
                  )}
                >
                  {overallAverage !== null ? overallAverage : "-"}
                </td>
                <td className={cn(CELL, "bg-muted/40")} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function SubHeadPair(): React.JSX.Element {
  return (
    <>
      <th
        className={cn(HEAD, "z-20 text-center font-medium text-muted-foreground")}
      >
        Score
      </th>
      <th
        className={cn(HEAD, "z-20 text-center font-medium text-muted-foreground")}
      >
        Grade
      </th>
    </>
  );
}

interface TermCellsProps {
  score: number | null;
  grade: string | null;
  locked: boolean;
}

function TermCells({ score, grade, locked }: TermCellsProps): React.JSX.Element {
  if (score === null || grade === null) {
    return (
      <>
        <td className={cn(CELL, "text-center text-muted-foreground")}>-</td>
        <td className={cn(CELL, "text-center text-muted-foreground")}>-</td>
      </>
    );
  }
  return (
    <>
      <td className={cn(CELL, "text-center tabular-nums")}>{score}</td>
      <td className={cn(CELL, "text-center font-semibold")}>
        <span className="inline-flex items-center justify-center gap-1">
          {grade}
          {locked && <Lock className="h-3 w-3 text-muted-foreground" />}
        </span>
      </td>
    </>
  );
}

function ResultCell({ mark }: { mark: ClassMark | null }): React.JSX.Element {
  if (!mark) {
    return (
      <td className={cn(CELL, "text-center text-muted-foreground")}>-</td>
    );
  }
  const meta = MARK_META[mark];
  return (
    <td
      title={meta.title}
      className={cn(CELL, "text-center font-semibold", meta.className)}
    >
      {meta.label}
    </td>
  );
}