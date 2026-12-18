"use client";

import { useMemo } from "react";
import { BookOpen, ChevronRight, GraduationCap, Layers } from "lucide-react";
import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import { levelApi } from "@/api/admin/level.api";
import type { Program } from "@/types/admin/program.types";
import {
  PROGRAM_TYPE_LABELS,
  PROGRAM_TYPE_COLORS,
} from "@/types/admin/program.types";
import type { Level } from "@/types/admin/level.types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Breadcrumb } from "@/components/admin/school-years/program-view/Breadcrumb";
import { GradesRoster } from "./GradesRoster";
import { GradeClassesList } from "./GradeClassesList";
import { ClassGradesView } from "./ClassGradesView";
import { useGradesDrilldown } from "./useGradesDrilldown";

type ScopedLevel = Level & {
  course_id?: string | null;
  strand_id?: string | null;
};

interface GradesTabProps {
  schoolYearId: string;
  programs: Program[];
}

interface NavRowProps {
  label: string;
  sublabel?: React.ReactNode;
  icon: React.ReactNode;
  iconClassName?: string;
  onClick: () => void;
}

function NavRow({
  label,
  sublabel,
  icon,
  iconClassName,
  onClick,
}: NavRowProps): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors group"
    >
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted",
          iconClassName,
        )}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{label}</p>
        {sublabel && (
          <div className="mt-0.5 text-xs text-muted-foreground">{sublabel}</div>
        )}
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground transition-colors" />
    </button>
  );
}

function ListCard({
  heading,
  count,
  children,
}: {
  heading: string;
  count: number;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/30">
        <Layers className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold not-interactive">{heading}</span>
        <Badge variant="secondary" className="text-xs font-normal">
          {count}
        </Badge>
      </div>
      <div className="divide-y">{children}</div>
    </div>
  );
}

export function GradesTab({
  schoolYearId,
  programs,
}: GradesTabProps): React.JSX.Element {
  const {
    state,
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
  } = useGradesDrilldown();

  const program = programs.find((p) => p.id === state.programId) ?? null;

  const { data: allLevels = [], isLoading: levelsLoading } = useAsyncQuery(
    queryKeys.admin.levels.list({ schoolYearId }),
    () => levelApi.getBySchoolYear(schoolYearId),
    { enabled: !!program },
  );

  const courses = program?.courses ?? [];
  const strands = program?.strands ?? [];
  const course = courses.find((c) => c.id === state.courseId) ?? null;
  const strand = strands.find((s) => s.id === state.strandId) ?? null;

  const programLevels = useMemo(() => {
    if (!program) return [] as ScopedLevel[];
    return (allLevels as ScopedLevel[]).filter((level) => {
      if (level.program_id !== program.id) return false;
      if (course && level.course_id && level.course_id !== course.id) {
        return false;
      }
      if (strand && level.strand_id && level.strand_id !== strand.id) {
        return false;
      }
      return true;
    });
  }, [allLevels, program, course, strand]);

  if (!program) {
    if (programs.length === 0) {
      return (
        <div className="rounded-lg border bg-card px-6 py-10 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground not-interactive">
            No departments for this school year.
          </p>
        </div>
      );
    }

    return (
      <ListCard heading="Departments" count={programs.length}>
        {programs.map((p) => {
          const typeColor = PROGRAM_TYPE_COLORS[p.type] ?? "";
          const courseCount = p.courses?.length ?? 0;
          const strandCount = p.strands?.length ?? 0;
          return (
            <NavRow
              key={p.id}
              label={p.name}
              icon={<GraduationCap className="h-4 w-4" />}
              iconClassName={typeColor}
              onClick={() => selectProgram(p.id)}
              sublabel={
                <span className="inline-flex items-center gap-2 flex-wrap">
                  <Badge className={cn("text-xs border", typeColor)}>
                    {PROGRAM_TYPE_LABELS[p.type] ?? p.type}
                  </Badge>
                  {courseCount > 0 && (
                    <span>
                      {courseCount} {courseCount === 1 ? "course" : "courses"}
                    </span>
                  )}
                  {strandCount > 0 && (
                    <span>
                      {strandCount} {strandCount === 1 ? "strand" : "strands"}
                    </span>
                  )}
                </span>
              }
            />
          );
        })}
      </ListCard>
    );
  }

  const hasGroups = courses.length > 0 || strands.length > 0;
  const needsGroup = hasGroups && !course && !strand;
  const groupLabel = course
    ? course.code
      ? `${course.code} - ${course.name}`
      : course.name
    : (strand?.name ?? null);
  const level = programLevels.find((l) => l.id === state.levelId) ?? null;
  const overviewOn = state.overview !== null;
  const deeper = !!state.classId || overviewOn;

  const crumbs: { label: string; onClick?: () => void }[] = [
    { label: "Departments", onClick: backToPrograms },
  ];
  if (!needsGroup && (course || strand || state.levelId)) {
    crumbs.push({ label: program.name, onClick: backToProgram });
  } else {
    crumbs.push({ label: program.name });
  }
  if (groupLabel) {
    crumbs.push(
      level
        ? { label: groupLabel, onClick: backToGroup }
        : { label: groupLabel },
    );
  }
  if (level) {
    crumbs.push(
      deeper
        ? { label: level.name, onClick: backToClasses }
        : { label: level.name },
    );
    if (state.classId) crumbs.push({ label: "Class grades" });
    else if (overviewOn) crumbs.push({ label: "All students" });
  }

  if (needsGroup) {
    return (
      <div className="space-y-3">
        <Breadcrumb crumbs={crumbs} />
        {courses.length > 0 && (
          <ListCard heading="Courses" count={courses.length}>
            {courses.map((c) => (
              <NavRow
                key={c.id}
                label={c.code ? `${c.code} - ${c.name}` : c.name}
                icon={<BookOpen className="h-4 w-4" />}
                onClick={() => selectCourse(c.id)}
              />
            ))}
          </ListCard>
        )}
        {strands.length > 0 && (
          <ListCard heading="Strands" count={strands.length}>
            {strands.map((s) => (
              <NavRow
                key={s.id}
                label={s.name}
                icon={<BookOpen className="h-4 w-4" />}
                onClick={() => selectStrand(s.id)}
              />
            ))}
          </ListCard>
        )}
      </div>
    );
  }

  if (level) {
    return (
      <div className="space-y-3">
        <Breadcrumb crumbs={crumbs} />

        {state.classId ? (
          <ClassGradesView
            schoolYearId={schoolYearId}
            classId={state.classId}
          />
        ) : (
          <>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={overviewOn ? "outline" : "default"}
                onClick={backToClasses}
              >
                Classes
              </Button>
              <Button
                size="sm"
                variant={overviewOn ? "default" : "outline"}
                onClick={showOverview}
              >
                All students
              </Button>
            </div>

            {overviewOn ? (
              <GradesRoster
                schoolYearId={schoolYearId}
                programId={program.id}
                courseId={course?.id}
                strandId={strand?.id}
                levelId={level.id}
                title={groupLabel ? `${groupLabel} - ${level.name}` : level.name}
              />
            ) : (
              <GradeClassesList
                schoolYearId={schoolYearId}
                levelId={level.id}
                onSelect={selectClass}
              />
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Breadcrumb crumbs={crumbs} />
      {levelsLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : programLevels.length === 0 ? (
        <div className="rounded-lg border bg-card px-6 py-10 text-center">
          <p className="text-sm text-muted-foreground not-interactive">
            No levels found.
          </p>
        </div>
      ) : (
        <ListCard heading="Levels" count={programLevels.length}>
          {programLevels.map((l) => (
            <NavRow
              key={l.id}
              label={l.name}
              icon={<Layers className="h-4 w-4" />}
              onClick={() => selectLevel(l.id)}
            />
          ))}
        </ListCard>
      )}
    </div>
  );
}