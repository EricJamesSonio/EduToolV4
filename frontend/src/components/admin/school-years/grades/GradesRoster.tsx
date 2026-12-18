"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import { useSchoolYearGrades } from "@/hooks/admin/useSchoolYearGrades";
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
import { GradesTable } from "./GradesTable";
import type {
  GradeSort,
  GradeStudentType,
} from "@/types/admin/school-year-grades.types";

interface GradesRosterProps {
  schoolYearId: string;
  programId: string;
  courseId?: string;
  strandId?: string;
  levelId: string;
  title: string;
}

const PAGE_SIZE = 25;

const SORT_LABELS: Record<GradeSort, string> = {
  name_asc: "Name A-Z",
  name_desc: "Name Z-A",
  grade_high: "Grade: high to low",
  grade_low: "Grade: low to high",
  section: "Section",
};

const TYPE_LABELS: Record<GradeStudentType, string> = {
  all: "All students",
  regular: "Regular",
  irregular: "Irregular",
};

export function GradesRoster({
  schoolYearId,
  programId,
  courseId,
  strandId,
  levelId,
  title,
}: GradesRosterProps): React.JSX.Element {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sectionId, setSectionId] = useState("all");
  const [studentType, setStudentType] = useState<GradeStudentType>("all");
  const [sort, setSort] = useState<GradeSort>("name_asc");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const query = useMemo(
    () => ({
      programId,
      courseId,
      strandId,
      levelId,
      sectionId,
      search,
      studentType,
      sort,
      page,
      limit: PAGE_SIZE,
    }),
    [programId, courseId, strandId, levelId, sectionId, search, studentType, sort, page],
  );

  const { data, isLoading, isError } = useSchoolYearGrades(schoolYearId, query);

  const sections = data?.filters.sections ?? [];
  const sectionLabel =
    sectionId === "all"
      ? "All Sections"
      : sectionId === "none"
        ? "No section"
        : (sections.find((s) => s.id === sectionId)?.name ?? "All Sections");

  const hasActiveFilter =
    sectionId !== "all" || studentType !== "all" || search !== "";

  const resetFilters = () => {
    setSearchInput("");
    setSearch("");
    setSectionId("all");
    setStudentType("all");
    setPage(1);
  };

  const handleSort = (next: GradeSort) => {
    setSort(next);
    setPage(1);
  };

  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-3 border-b bg-muted/30">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold not-interactive">{title}</span>
          {data && (
            <Badge variant="secondary" className="text-xs font-normal">
              {data.total}
              {hasActiveFilter ? ` / ${data.filters.totalStudents}` : ""}
            </Badge>
          )}
        </div>
        {data && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground not-interactive">
            <span>Regular: {data.filters.regularCount}</span>
            <span>Irregular: {data.filters.irregularCount}</span>
            <span>
              Avg:{" "}
              {data.summary.averageGrade !== null
                ? `${data.summary.averageGrade}%`
                : "-"}
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap px-4 py-3 border-b">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name or student ID"
            className="h-8 pl-8 text-sm"
          />
        </div>

        <Select
          value={sectionId}
          onValueChange={(v) => {
            if (v !== null) {
              setSectionId(v);
              setPage(1);
            }
          }}
        >
          <SelectTrigger className="h-8 text-xs w-40">
            <span className="flex flex-1 truncate text-left">{sectionLabel}</span>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sections</SelectItem>
            {sections.map((section) => (
              <SelectItem key={section.id} value={section.id}>
                {section.name} ({section.count})
              </SelectItem>
            ))}
            {(data?.filters.noSectionCount ?? 0) > 0 && (
              <SelectItem value="none">No section</SelectItem>
            )}
          </SelectContent>
        </Select>

        <Select
          value={studentType}
          onValueChange={(v) => {
            if (v !== null) {
              setStudentType(v as GradeStudentType);
              setPage(1);
            }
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

        <Select
          value={sort}
          onValueChange={(v) => {
            if (v !== null) handleSort(v as GradeSort);
          }}
        >
          <SelectTrigger className="h-8 text-xs w-44">
            <span className="flex flex-1 truncate text-left">
              {SORT_LABELS[sort]}
            </span>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORT_LABELS) as GradeSort[]).map((key) => (
              <SelectItem key={key} value={key}>
                {SORT_LABELS[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasActiveFilter && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={resetFilters}
          >
            Clear filters
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2 p-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-9 w-full rounded-md" />
          ))}
        </div>
      ) : isError ? (
        <p className="px-4 py-8 text-center text-sm text-destructive not-interactive">
          Failed to load grades.
        </p>
      ) : !data || data.data.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground not-interactive">
          {hasActiveFilter
            ? "No students match your filters."
            : "No students enrolled here yet."}
        </p>
      ) : (
        <GradesTable
          students={data.data}
          startIndex={(data.page - 1) * data.limit}
          sort={sort}
          onSort={handleSort}
        />
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t">
          <span className="text-xs text-muted-foreground not-interactive">
            Page {data.page} of {data.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={data.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              disabled={data.page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}