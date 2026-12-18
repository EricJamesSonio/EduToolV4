"use client";

import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  GradeStudentRow as GradeStudentRowData,
  GradeSubjectEntry,
} from "@/types/admin/school-year-grades.types";

export interface SubjectColumn {
  key: string;
  label: string;
  code: string | null;
}

export const NUMBER_COL_WIDTH = 48;
export const NAME_COL_WIDTH = 220;

export function subjectKey(subject: {
  subjectCode: string | null;
  subjectName: string;
}): string {
  return (subject.subjectCode ?? subject.subjectName).trim().toLowerCase();
}

interface GradeStudentRowProps {
  student: GradeStudentRowData;
  rowNumber: number;
  columns: SubjectColumn[];
}

const CELL = "border border-border px-2 py-1.5 text-xs whitespace-nowrap";

function SubjectCell({
  entry,
}: {
  entry: GradeSubjectEntry | undefined;
}): React.JSX.Element {
  if (!entry) {
    return <td className={cn(CELL, "bg-muted/40")} />;
  }

  if (entry.average === null) {
    return (
      <td className={cn(CELL, "text-center text-muted-foreground")}>-</td>
    );
  }

  const tooltip = entry.terms
    .map((t) => `${t.termName}: ${t.finalGrade} (${t.finalScore}%)`)
    .join("\n");
  const allLocked =
    entry.terms.length > 0 && entry.terms.every((t) => t.isLocked);

  return (
    <td
      title={tooltip}
      className={cn(CELL, "text-center tabular-nums font-medium")}
    >
      <span className="inline-flex items-center justify-center gap-1">
        {entry.average}
        {allLocked && <Lock className="h-3 w-3 text-muted-foreground" />}
      </span>
    </td>
  );
}

export function GradeStudentRow({
  student,
  rowNumber,
  columns,
}: GradeStudentRowProps): React.JSX.Element {
  const router = useRouter();

  const handleView = () => {
    const back = encodeURIComponent(
      window.location.pathname + window.location.search,
    );
    router.push(`/admin/students/${student.studentId}?back=${back}`);
  };

  const subjectByKey = new Map<string, GradeSubjectEntry>();
  for (const subject of student.subjects) {
    const key = subjectKey(subject);
    if (!subjectByKey.has(key)) subjectByKey.set(key, subject);
  }

  return (
    <tr className="hover:bg-muted/20 transition-colors">
      <td
        className={cn(
          CELL,
          "sticky z-10 bg-card text-center text-muted-foreground tabular-nums",
        )}
        style={{ left: 0, minWidth: NUMBER_COL_WIDTH, width: NUMBER_COL_WIDTH }}
      >
        {rowNumber}
      </td>
      <td
        className={cn(CELL, "sticky z-10 bg-card font-medium")}
        style={{
          left: NUMBER_COL_WIDTH,
          minWidth: NAME_COL_WIDTH,
          width: NAME_COL_WIDTH,
        }}
      >
        <button
          type="button"
          onClick={handleView}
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
        {student.section ? (
          student.section.name
        ) : (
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
      {columns.map((column) => (
        <SubjectCell key={column.key} entry={subjectByKey.get(column.key)} />
      ))}
      <td className={cn(CELL, "text-center tabular-nums font-semibold bg-muted/30")}>
        {student.average !== null ? student.average : "-"}
      </td>
    </tr>
  );
}