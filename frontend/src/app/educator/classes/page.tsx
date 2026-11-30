"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Clock, Eye, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { WEEK_COLORS } from "@/lib/palette";

import { useEducatorClasses } from "@/hooks/educator/useEducatorClasses";
import { useEducatorTermScope } from "@/hooks/educator/useEducatorTermScope";
import { toArray } from "@/utils/classes.utils";
import { formatOccupancy, formatSchedules } from "@/types/educator/class.types";

import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { CardGrid } from "@/components/shared/CardGrid";
import { SchoolYearSelector } from "@/components/shared/SchoolYearSelector";
import {
  ListItemCardAction,
  listItemCardClass,
  listItemTitleClass,
} from "@/components/shared/ListItemCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import type { EducatorClass } from "@/types/educator/class.types";

function ClassCard({
  cls,
  onClick,
  colorIndex = 0,
}: {
  cls: EducatorClass;
  onClick: () => void;
  colorIndex?: number;
}): React.JSX.Element {
  const schedule = formatSchedules(cls.schedules);

  const contextParts = [
    cls.course_name ?? cls.strand_name ?? cls.program_name,
    cls.level_name,
    cls.section_name,
  ].filter(Boolean);

  return (
    <div className={listItemCardClass}>
      <div className="flex items-start gap-3">
        <div className={cn("rounded-md p-2 sm:p-2.5 shrink-0", WEEK_COLORS[colorIndex % WEEK_COLORS.length])}>
          <BookOpen className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <h3 className={cn(listItemTitleClass, "truncate")}>
            {cls.subject_name ?? "Unnamed Class"}
          </h3>
          <div className="space-y-0.5">
            {contextParts.length > 0 && (
              <p className="text-sm text-muted-foreground truncate">
                {contextParts.join(" · ")}
              </p>
            )}
            {schedule !== "No schedule" && (
              <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{schedule}</span>
              </p>
            )}
          </div>
        </div>
        {cls.semester_name && (
          <Badge variant="secondary" className="text-xs font-normal shrink-0 mt-0.5">
            {cls.semester_name}
          </Badge>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          {cls.school_year_name && (
            <span className="text-xs text-muted-foreground">{cls.school_year_name}</span>
          )}
          {cls.enrolled_count !== undefined && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <Users className="h-3.5 w-3.5 shrink-0" />
              {formatOccupancy(cls.enrolled_count, cls.capacity)} students
            </span>
          )}
        </div>
        <ListItemCardAction icon={Eye} label="View" onClick={onClick} />
      </div>
    </div>
  );
}

function ClassCardSkeleton(): React.JSX.Element {
  return (
    <div className={listItemCardClass}>
      <div className="flex items-start gap-3">
        <Skeleton className="h-9 w-9 rounded-md shrink-0" />
        <div className="flex-1 space-y-1">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-52" />
        </div>
        <Skeleton className="h-5 w-16 rounded-md shrink-0" />
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-20 rounded-md" />
      </div>
    </div>
  );
}

export default function EducatorClassesPage(): React.JSX.Element {
  const router = useRouter();

  const { data: classesRaw, isLoading: classesLoading } = useEducatorClasses();
  const {
    isLoading: scopeLoading,
    schoolYearOptions,
    schoolYearId,
    handleSchoolYearChange,
    semesters,
    semesterId,
    selectedSemesterName,
    handleSemesterChange,
    scopedClassIds,
  } = useEducatorTermScope();

  const filtered = useMemo(
    () =>
      toArray<EducatorClass>(classesRaw).filter((cls) =>
        scopedClassIds.has(cls.id),
      ),
    [classesRaw, scopedClassIds],
  );

  const selectedSchoolYearName = schoolYearOptions.find(
    (sy) => sy.id === schoolYearId,
  )?.name;
  const scopeLabel = [selectedSemesterName, selectedSchoolYearName]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Classes"
        actions={
          <>
            <div className="w-full sm:w-72">
              <SchoolYearSelector
                schoolYears={schoolYearOptions}
                isLoading={scopeLoading}
                selectedId={schoolYearId}
                onSelect={handleSchoolYearChange}
              />
            </div>
            {semesters.length > 0 && (
              <Select value={semesterId} onValueChange={handleSemesterChange}>
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="Select semester">
                    {selectedSemesterName ?? "Select semester"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {semesters.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </>
        }
      />

      {classesLoading ? (
        <CardGrid>
          {[1, 2, 3].map((i) => (
            <ClassCardSkeleton key={i} />
          ))}
        </CardGrid>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No classes assigned"
          description={
            scopeLabel
              ? `You have no active classes for ${scopeLabel}.`
              : "You have no active classes yet. Contact your administrator."
          }
        />
      ) : (
        <CardGrid>
          {filtered.map((cls, i) => (
            <ClassCard
              key={cls.id}
              cls={cls}
              colorIndex={i}
              onClick={() => router.push(`/educator/classes/${cls.id}`)}
            />
          ))}
        </CardGrid>
      )}
    </div>
  );
}