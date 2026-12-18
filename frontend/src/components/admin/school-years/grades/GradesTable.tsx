"use client";

import { useMemo } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  GradeStudentRow,
  NAME_COL_WIDTH,
  NUMBER_COL_WIDTH,
  subjectKey,
  type SubjectColumn,
} from "./GradeStudentRow";
import type {
  GradeSort,
  GradeStudentRow as GradeStudentRowData,
} from "@/types/admin/school-year-grades.types";

interface GradesTableProps {
  students: GradeStudentRowData[];
  startIndex: number;
  sort: GradeSort;
  onSort: (next: GradeSort) => void;
}

const HEAD =
  "sticky top-0 z-10 border border-border bg-muted px-2 py-2 text-xs font-semibold text-left whitespace-nowrap";

interface SortHeadProps {
  label: string;
  active: boolean;
  direction: "asc" | "desc" | null;
  onClick: () => void;
  className?: string;
  style?: React.CSSProperties;
}

function SortHead({
  label,
  active,
  direction,
  onClick,
  className,
  style,
}: SortHeadProps): React.JSX.Element {
  const Icon = !active ? ArrowUpDown : direction === "desc" ? ArrowDown : ArrowUp;
  return (
    <th className={cn(HEAD, className)} style={style}>
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1 hover:text-primary"
      >
        {label}
        <Icon
          className={cn(
            "h-3 w-3",
            active ? "text-primary" : "text-muted-foreground",
          )}
        />
      </button>
    </th>
  );
}

export function GradesTable({
  students,
  startIndex,
  sort,
  onSort,
}: GradesTableProps): React.JSX.Element {
  const columns = useMemo<SubjectColumn[]>(() => {
    const byKey = new Map<string, SubjectColumn>();
    for (const student of students) {
      for (const subject of student.subjects) {
        const key = subjectKey(subject);
        if (!byKey.has(key)) {
          byKey.set(key, {
            key,
            label: subject.subjectName,
            code: subject.subjectCode,
          });
        }
      }
    }
    return Array.from(byKey.values()).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [students]);

  const nameActive = sort === "name_asc" || sort === "name_desc";
  const gradeActive = sort === "grade_high" || sort === "grade_low";

  return (
    <div className="max-h-[70vh] overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th
              className={cn(HEAD, "left-0 z-20 text-center")}
              style={{ minWidth: NUMBER_COL_WIDTH, width: NUMBER_COL_WIDTH }}
            >
              #
            </th>
            <SortHead
              label="Student Name"
              active={nameActive}
              direction={sort === "name_desc" ? "desc" : "asc"}
              onClick={() =>
                onSort(sort === "name_asc" ? "name_desc" : "name_asc")
              }
              className="z-20"
              style={{
                left: NUMBER_COL_WIDTH,
                minWidth: NAME_COL_WIDTH,
                width: NAME_COL_WIDTH,
              }}
            />
            <th className={HEAD}>Student ID</th>
            <SortHead
              label="Section"
              active={sort === "section"}
              direction="asc"
              onClick={() => onSort("section")}
            />
            <th className={HEAD}>Type</th>
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(HEAD, "text-center")}
                style={{ minWidth: 110, maxWidth: 160 }}
                title={column.label}
              >
                <span className="block truncate">{column.label}</span>
                {column.code && (
                  <span className="block truncate text-[10px] font-normal text-muted-foreground">
                    {column.code}
                  </span>
                )}
              </th>
            ))}
            <SortHead
              label="Overall %"
              active={gradeActive}
              direction={sort === "grade_low" ? "asc" : "desc"}
              onClick={() =>
                onSort(sort === "grade_high" ? "grade_low" : "grade_high")
              }
              className="text-center"
            />
          </tr>
        </thead>
        <tbody>
          {students.map((student, index) => (
            <GradeStudentRow
              key={student.studentId}
              student={student}
              rowNumber={startIndex + index + 1}
              columns={columns}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}