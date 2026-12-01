"use client";

import { format } from "date-fns";
import { cn } from "@/lib/utils";
import type {
  InsightAssessment,
  InsightAssessmentState,
  InsightAttendanceRecord,
  InsightAttendanceStatus,
  InsightAttendanceSummary,
  InsightEnrolledClass,
  InsightGrade,
  InsightTimelineEvent,
} from "@/types/educator/student-insight.types";

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return format(d, "MMM d, yyyy");
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return format(d, "MMM d, yyyy h:mm a");
}

const ASSESSMENT_STATE: Record<
  InsightAssessmentState,
  { label: string; className: string }
> = {
  submitted: { label: "Submitted", className: "bg-success text-white" },
  in_progress: { label: "In progress", className: "bg-info text-white" },
  exempted: { label: "Exempted", className: "bg-muted text-muted-foreground" },
  missed: { label: "Missed", className: "bg-destructive text-white" },
  upcoming: { label: "Upcoming", className: "bg-muted text-muted-foreground" },
  not_taken: { label: "Not yet taken", className: "bg-warning text-white" },
};

const ATTENDANCE_COLOR: Record<InsightAttendanceStatus, string> = {
  present: "bg-success text-white",
  absent: "bg-destructive text-white",
  late: "bg-warning text-white",
  excused: "bg-info text-white",
};

const ATTENDANCE_LABEL: Record<InsightAttendanceStatus, string> = {
  present: "P",
  absent: "A",
  late: "L",
  excused: "E",
};

const ATTENDANCE_NAME: Record<InsightAttendanceStatus, string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  excused: "Excused",
};

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border bg-card">
      <div className="border-b px-5 py-4">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

export function AssessmentsPanel({
  assessments,
}: {
  assessments: InsightAssessment[];
}) {
  return (
    <SectionCard
      title="Assessments"
      description="What this student has taken and what is still pending."
    >
      {assessments.length === 0 ? (
        <EmptyLine text="No assessments in this class yet." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-4 font-semibold">Assessment</th>
                <th className="py-2 pr-4 font-semibold">Type</th>
                <th className="py-2 pr-4 font-semibold">Due</th>
                <th className="py-2 pr-4 font-semibold">Status</th>
                <th className="py-2 text-right font-semibold">Score</th>
              </tr>
            </thead>
            <tbody>
              {assessments.map((a) => {
                const state = ASSESSMENT_STATE[a.state];
                return (
                  <tr key={a.id} className="border-b last:border-b-0">
                    <td className="py-3 pr-4">
                      <p className="font-medium">{a.title}</p>
                      {a.termName && (
                        <p className="text-xs text-muted-foreground">
                          {a.termName}
                          {a.weekNumber ? ` · Week ${a.weekNumber}` : ""}
                        </p>
                      )}
                    </td>
                    <td className="py-3 pr-4 capitalize text-muted-foreground">
                      {a.type}
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {formatDate(a.endDate)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={cn(
                          "inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold",
                          state.className,
                        )}
                      >
                        {state.label}
                      </span>
                    </td>
                    <td className="py-3 text-right tabular-nums">
                      {a.score !== null
                        ? `${a.score}${a.maxScore !== null ? ` / ${a.maxScore}` : ""}`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </SectionCard>
  );
}

export function GradesPanel({ grades }: { grades: InsightGrade[] }) {
  return (
    <SectionCard title="Grades" description="Computed grade per term.">
      {grades.length === 0 ? (
        <EmptyLine text="No grades computed yet." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {grades.map((g) => (
            <div key={g.termId} className="rounded-lg border px-4 py-3">
              <p className="text-xs text-muted-foreground">{g.termName}</p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums">
                  {g.finalGrade}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {Math.round(g.finalScore * 100) / 100}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {g.isLocked ? "Locked" : "Not locked"}
              </p>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

export function AttendancePanel({
  summary,
  records,
}: {
  summary: InsightAttendanceSummary;
  records: InsightAttendanceRecord[];
}) {
  const now = new Date();
  const stats: { key: InsightAttendanceStatus; value: number }[] = [
    { key: "present", value: summary.present },
    { key: "absent", value: summary.absent },
    { key: "late", value: summary.late },
    { key: "excused", value: summary.excused },
  ];

  return (
    <SectionCard
      title="Attendance record"
      description="Every session of this class."
    >
      {records.length === 0 ? (
        <EmptyLine text="No attendance sessions yet." />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-4">
            {stats.map((s) => (
              <div key={s.key} className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex h-6 w-6 items-center justify-center rounded text-[11px] font-bold",
                    ATTENDANCE_COLOR[s.key],
                  )}
                >
                  {ATTENDANCE_LABEL[s.key]}
                </span>
                <span className="text-sm">
                  <span className="font-semibold tabular-nums">{s.value}</span>{" "}
                  <span className="text-muted-foreground">
                    {ATTENDANCE_NAME[s.key]}
                  </span>
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            {records.map((r) => {
              const isFuture = new Date(r.date) > now;
              return (
                <div
                  key={r.sessionId}
                  className="flex items-center gap-2 rounded-md border px-2 py-1.5"
                  title={`Week ${r.weekNumber} · ${formatDate(r.date)}`}
                >
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[11px] font-bold",
                      r.status
                        ? ATTENDANCE_COLOR[r.status]
                        : "text-muted-foreground/40",
                    )}
                  >
                    {r.status ? ATTENDANCE_LABEL[r.status] : isFuture ? "·" : "—"}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {format(new Date(r.date), "MMM d")}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </SectionCard>
  );
}

export function EnrolledClassesPanel({
  classes,
}: {
  classes: InsightEnrolledClass[];
}) {
  return (
    <SectionCard
      title="Enrolled classes"
      description="Every class this student is or was enrolled in."
    >
      {classes.length === 0 ? (
        <EmptyLine text="No classes found." />
      ) : (
        <div className="divide-y">
          {classes.map((c) => (
            <div
              key={c.enrollmentId}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {c.subjectName}
                  {c.isCurrent && (
                    <span className="ml-2 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                      This class
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[c.schoolYearName, c.semesterName, c.educatorName]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-md border px-2 py-0.5 capitalize text-muted-foreground">
                  {c.status}
                </span>
                {c.outcome && (
                  <span className="rounded-md border px-2 py-0.5 capitalize text-muted-foreground">
                    {c.outcome.replace(/_/g, " ")}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

const TIMELINE_LABEL: Record<string, string> = {
  academic_enrollment_created: "Enrolled in school year",
  program_enrollment_created: "Program enrollment",
  section_assigned: "Section assigned",
  class_enrolled: "Enrolled in class",
  outcome_set: "Outcome set",
  program_shift: "Program shift",
  assignment_request_created: "Class request",
  assignment_request_finalized: "Request finalized",
  assignment_request_reopened: "Request reopened",
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function describeEvent(e: InsightTimelineEvent): string {
  const d = e.data;
  switch (e.type) {
    case "academic_enrollment_created":
      return text(d.schoolYearName);
    case "program_enrollment_created":
      return [d.programName, d.levelName, d.courseName, d.strandName]
        .map(text)
        .filter(Boolean)
        .join(" · ");
    case "section_assigned":
      return [text(d.sectionName), text(d.programName)]
        .filter(Boolean)
        .join(" · ");
    case "class_enrolled":
      return text(d.subjectName);
    case "outcome_set":
      return [text(d.subjectName), text(d.outcome).replace(/_/g, " ")]
        .filter(Boolean)
        .join(" — ");
    case "program_shift":
      return `${text(d.fromProgramName)} → ${text(d.toProgramName)}`;
    case "assignment_request_created":
    case "assignment_request_finalized":
      return Array.isArray(d.subjectNames)
        ? d.subjectNames.map(String).join(", ")
        : "";
    case "assignment_request_reopened":
      return text(d.reason);
    default:
      return "";
  }
}

export function TimelinePanel({
  events,
}: {
  events: InsightTimelineEvent[];
}) {
  return (
    <SectionCard
      title="Academic timeline"
      description="Milestones across all school years, newest first."
    >
      {events.length === 0 ? (
        <EmptyLine text="No academic history yet." />
      ) : (
        <div className="relative pl-6">
          <div className="absolute bottom-2 left-[7px] top-2 w-px bg-border" />
          <div className="space-y-4">
            {events.map((e, idx) => (
              <div key={`${e.type}-${e.timestamp}-${idx}`} className="relative">
                <span className="absolute -left-[22px] top-1.5 h-3 w-3 rounded-full border-2 border-primary bg-card" />
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">
                    {TIMELINE_LABEL[e.type] ?? e.type}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(e.timestamp)}
                  </p>
                </div>
                {describeEvent(e) && (
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {describeEvent(e)}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}