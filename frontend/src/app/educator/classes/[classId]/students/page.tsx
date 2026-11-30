"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowUpAZ,
  ArrowDownAZ,
  ChevronRight,
  Loader2,
  Search,
} from "lucide-react";

import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import { educatorClassApi } from "@/api/educator/class.api";
import { useEducatorClassSummary } from "@/hooks/educator/useEducatorClasses";
import { formatOccupancy } from "@/types/educator/class.types";

type SortDirection = "asc" | "desc";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0].charAt(0);
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return `${first}${last}`.toUpperCase();
}

export default function EducatorClassStudentsPage() {
  const { classId } = useParams<{ classId: string }>();
  const [search, setSearch] = useState("");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  const { summary } = useEducatorClassSummary(classId);

  const { data: students = [], isLoading } = useAsyncQuery(
    queryKeys.educator.classes.students(classId),
    () => educatorClassApi.getStudents(classId),
    { enabled: !!classId },
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = term
      ? students.filter(
          (s) =>
            s.fullName.toLowerCase().includes(term) ||
            (s.email ?? "").toLowerCase().includes(term),
        )
      : students;
    const sorted = [...filtered].sort((a, b) =>
      a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" }),
    );
    return sortDir === "asc" ? sorted : sorted.reverse();
  }, [students, search, sortDir]);

  return (
    <div className="space-y-6">
      <PageHeader title="Students" />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student..."
            className="h-9 w-64 pl-8"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1.5"
          onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
        >
          {sortDir === "asc" ? (
            <ArrowUpAZ className="h-4 w-4" />
          ) : (
            <ArrowDownAZ className="h-4 w-4" />
          )}
          {sortDir === "asc" ? "Name A-Z" : "Name Z-A"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {visible.length} of {students.length} students
          {summary?.enrolled_count !== undefined &&
            ` · ${formatOccupancy(summary.enrolled_count, summary.capacity)} enrolled`}
        </span>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading students...
        </div>
      ) : visible.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {students.length === 0
            ? "No students are enrolled in this class."
            : `No students match "${search}".`}
        </p>
      ) : (
        <div className="divide-y rounded-lg border bg-card">
          {visible.map((s) => (
            <Link
              key={s.id}
              href={`/educator/classes/${classId}/students/${s.id}`}
              className="flex items-center gap-4 px-5 py-3 transition-colors hover:bg-primary/5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {initialsOf(s.fullName)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{s.fullName}</p>
                {s.email && (
                  <p className="truncate text-xs text-muted-foreground">
                    {s.email}
                  </p>
                )}
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}