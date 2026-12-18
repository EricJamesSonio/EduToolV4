"use client";

import { useMemo, useState } from "react";
import { BookOpen, ChevronRight, Search } from "lucide-react";
import { useSchoolYearGradeClasses } from "@/hooks/admin/useSchoolYearGrades";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";

interface GradeClassesListProps {
  schoolYearId: string;
  levelId: string;
  onSelect: (classId: string) => void;
}

export function GradeClassesList({
  schoolYearId,
  levelId,
  onSelect,
}: GradeClassesListProps): React.JSX.Element {
  const [search, setSearch] = useState("");
  const [sectionId, setSectionId] = useState("all");

  const { data, isLoading, isError } = useSchoolYearGradeClasses(
    schoolYearId,
    levelId,
  );
  const classes = useMemo(() => data?.classes ?? [], [data]);

  const sections = useMemo(() => {
    const seen = new Map<string, string>();
    for (const c of classes) {
      if (c.sectionId && c.sectionName) seen.set(c.sectionId, c.sectionName);
    }
    return Array.from(seen.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [classes]);

  const hasNoSection = classes.some((c) => !c.sectionId);

  const sectionLabel =
    sectionId === "all"
      ? "All Sections"
      : sectionId === "none"
        ? "No section"
        : (sections.find((s) => s.id === sectionId)?.name ?? "All Sections");

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return classes.filter((c) => {
      if (sectionId === "none" && c.sectionId) return false;
      if (sectionId !== "all" && sectionId !== "none" && c.sectionId !== sectionId) {
        return false;
      }
      if (!needle) return true;
      const haystack =
        `${c.subjectName} ${c.subjectCode ?? ""} ${c.educatorName ?? ""}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [classes, search, sectionId]);

  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex items-center justify-between gap-2 flex-wrap px-4 py-3 border-b bg-muted/30">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold not-interactive">Classes</span>
          <Badge variant="secondary" className="text-xs font-normal">
            {visible.length}
            {visible.length !== classes.length ? ` / ${classes.length}` : ""}
          </Badge>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-56">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject or educator"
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
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2 p-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-md" />
          ))}
        </div>
      ) : isError ? (
        <p className="px-4 py-8 text-center text-sm text-destructive not-interactive">
          Failed to load classes.
        </p>
      ) : visible.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground not-interactive">
          {classes.length === 0
            ? "No classes for this level yet."
            : "No classes match your filters."}
        </p>
      ) : (
        <div className="divide-y">
          {visible.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelect(c.id)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors group"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
                <BookOpen className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{c.subjectName}</p>
                <div className="mt-0.5 flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                  {c.subjectCode && <span>{c.subjectCode}</span>}
                  {c.sectionName ? (
                    <Badge
                      variant="secondary"
                      className="text-xs font-normal py-0 px-1.5"
                    >
                      {c.sectionName}
                    </Badge>
                  ) : (
                    <span className="italic text-warning">No section</span>
                  )}
                  {c.educatorName && <span>{c.educatorName}</span>}
                  {c.semesterName && <span>{c.semesterName}</span>}
                </div>
              </div>
              <Badge variant="secondary" className="text-xs font-normal shrink-0">
                {c.studentCount} {c.studentCount === 1 ? "student" : "students"}
              </Badge>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}