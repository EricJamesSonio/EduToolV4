"use client";

import { useState, useMemo, memo } from "react";
import { Lock } from "lucide-react";
import { ExcelTable, ExcelColumn } from "@/components/shared/ExcelTable";
import { cn } from "@/lib/utils";
import type { TermGrades, StudentGrade } from "@/types/educator/grade.types";
import { EmptyState } from "./EmptyState";
import { ManualCell } from "./ManualCell";
import { StudentCategoryDrillDown } from "./StudentCategoryDrillDown";
import { gradeColor, fmt } from "./utils";

// Perf Phase 7: derived columns/categories memoized on [students, isLocked,
// onManualCommit]; per-student breakdown indexed once in a Map so cell render
// is O(1) instead of O(C) .find() (was O(S·C²) per render). Hooks stay above
// the empty early-return so hook order is unconditional.
function CleanGradeTableInner({
  termData,
  onManualCommit,
  isLocked,
}: {
  termData: TermGrades;
  onManualCommit: (studentId: string, category: string, value: number) => void;
  isLocked: boolean;
}) {
  const { students } = termData;
  const [drillDown, setDrillDown] = useState<{ student: StudentGrade; category: string } | null>(null);

  // TICK-GRADE-005: same chicken-and-egg bug as DefaultGradeTable, in the
  // `type !== 'manual' || manualScore != null` filter — a manual category with
  // no score yet was filtered out, so it could never be given one. Use the
  // backend's isManualScored instead of the 'manual' marker (which is never
  // persisted) and do not require a score to exist.
  const allCategories = useMemo(
    () =>
      Array.from(
        new Set(students.flatMap((s) => s.categoryBreakdown.map((c) => c.category)))
      ),
    [students]
  );

  const breakdownByStudent = useMemo(() => {
    const map = new Map<string, Map<string, StudentGrade["categoryBreakdown"][number]>>();
    for (const s of students) {
      const byCat = new Map<string, StudentGrade["categoryBreakdown"][number]>();
      for (const c of s.categoryBreakdown) {
        const key = c.category.toLowerCase();
        if (!byCat.has(key)) byCat.set(key, c);
      }
      map.set(s.studentId, byCat);
    }
    return map;
  }, [students]);

  const columns: ExcelColumn<StudentGrade>[] = useMemo(
    () => [
      {
        key: "student",
        label: "Student",
        width: 200,
        sticky: true,
        render: (student) => {
          const isStudentLocked = isLocked || (student.grade?.is_locked ?? false);
          return (
            <div className="flex items-center gap-1">
              <div className="w-5 h-5 rounded-full bg-[#BFDBFE] border border-[#93C5FD] flex items-center justify-center text-[9px] font-bold text-[#0B1E3A] shrink-0">
                {student.studentName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 leading-tight">
                <p className="font-medium truncate text-[11px]">{student.studentName}</p>
                <p className="text-[9px] text-muted-foreground font-mono leading-none">{student.studentCode}</p>
              </div>
              {isStudentLocked && <Lock className="h-2.5 w-2.5 text-muted-foreground shrink-0" />}
            </div>
          );
        },
      },
    ...allCategories.map((cat) => ({
      key: cat,
      // TICK-GRADE-005: label with the cap when the category is educator-scored.
      label: (() => {
        const bd = students[0]?.categoryBreakdown.find(
          (c) => c.category.toLowerCase() === cat.toLowerCase()
        );
        return bd?.isManualScored && bd?.maxScore != null
          ? `${cat} /${bd.maxScore}`
          : cat;
      })(),
      width: 85,
      render: (student: StudentGrade) => {
        const bd = breakdownByStudent.get(student.studentId)?.get(cat.toLowerCase());
        // TICK-GRADE-005: editability comes from isManualScored, not from
        // "a manual score happens to exist" — otherwise the cell can never
        // become editable.
        if (bd?.isManualScored) {
          return (
            <ManualCell
              value={bd?.manualScore ?? null}
              maxScore={bd?.maxScore ?? null}
              studentId={student.studentId}
              category={cat}
              isLocked={isLocked || (student.grade?.is_locked ?? false)}
              onCommit={onManualCommit}
              compact
            />
          );
        }
        return (
          <span
            onClick={() => setDrillDown({ student, category: cat })}
            className="cursor-pointer underline underline-offset-2 decoration-dotted decoration-muted-foreground/40 text-[11px] tabular-nums text-foreground"
          >
            {bd ? `${fmt(bd.rawAverage)}` : "—"}
          </span>
        );
      },
    })),
    {
      key: "termGrade",
      label: "Grade",
      width: 70,
      render: (student) => (
        student.grade ? (
          <div className="flex items-center justify-center gap-1">
            <span className={cn("text-[11px] font-bold tabular-nums", gradeColor(student.grade.final_score))}>
              {fmt(student.grade.final_score)}
            </span>
            <span className="text-[9px] font-mono text-muted-foreground leading-none">
              {student.grade.final_grade}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground text-[11px]">—</span>
        )
      ),
    },
    ],
    [allCategories, students, breakdownByStudent, isLocked, onManualCommit]
  );

  if (students.length === 0) return <EmptyState />;

  return (
    <>
      <ExcelTable columns={columns} data={students} />
      <StudentCategoryDrillDown
        student={drillDown?.student ?? null}
        category={drillDown?.category ?? null}
        onClose={() => setDrillDown(null)}
      />
    </>
  );
}

export const CleanGradeTable = memo(CleanGradeTableInner);
