"use client";

import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { format } from "date-fns";
import {
  Loader2,
  Save,
  Check,
  Search,
  ArrowUpAZ,
  ArrowDownAZ,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import {
  useAttendanceGrid,
  useSaveAttendanceGrid,
} from "@/hooks/educator/useAttendance";
import type { AttendanceGridSession } from "@/api/educator/attendance.api";

type AttendanceStatus = "present" | "absent" | "late" | "excused";
type SortDirection = "asc" | "desc";

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: "P",
  absent: "A",
  late: "L",
  excused: "E",
};

const STATUS_COLOR: Record<AttendanceStatus, string> = {
  present: "bg-success text-white",
  absent: "bg-destructive text-white",
  late: "bg-warning text-white",
  excused: "bg-info text-white",
};

const STATUS_NAME: Record<AttendanceStatus, string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
  excused: "Excused",
};

const ALL_STATUSES: AttendanceStatus[] = [
  "present",
  "absent",
  "late",
  "excused",
];

const CELL_WRAP = "flex h-12 w-full items-center justify-center";
const PILL =
  "flex h-8 w-8 items-center justify-center rounded-md text-xs font-bold tabular-nums transition-all";

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? "PM" : "AM";
    const h = hours % 12 || 12;
    const m = minutes.toString().padStart(2, "0");
    return `${h}:${m} ${ampm}`;
  } catch {
    return iso;
  }
}

function CellPopover({
  current,
  onSelect,
  onClose,
}: {
  current: AttendanceStatus | null;
  onSelect: (s: AttendanceStatus) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="absolute left-1/2 top-full z-50 mt-1 flex -translate-x-1/2 gap-0.5 rounded-md border bg-popover p-1 shadow-lg"
    >
      {ALL_STATUSES.map((s) => (
        <button
          key={s}
          onClick={() => onSelect(s)}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded text-xs font-bold transition-colors",
            current === s
              ? STATUS_COLOR[s]
              : "text-muted-foreground hover:bg-primary/10 hover:text-foreground",
          )}
          title={STATUS_NAME[s]}
        >
          {current === s ? <Check className="h-3 w-3" /> : STATUS_LABEL[s]}
        </button>
      ))}
    </div>
  );
}

function Cell({
  status,
  enabled,
  onSelect,
}: {
  status: AttendanceStatus | null;
  enabled: boolean;
  onSelect: (status: AttendanceStatus) => void;
}) {
  const [open, setOpen] = useState(false);

  if (!enabled) {
    if (status) {
      return (
        <div
          className={CELL_WRAP}
          title={`${STATUS_NAME[status]} (recorded from an assessment, locked until the day)`}
        >
          <span
            className={cn(
              PILL,
              "cursor-not-allowed opacity-70",
              STATUS_COLOR[status],
            )}
          >
            {STATUS_LABEL[status]}
          </span>
        </div>
      );
    }

    return (
      <div className={CELL_WRAP} title="This session has not happened yet">
        <span className="text-xs text-muted-foreground/30">·</span>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className={CELL_WRAP}>
        <button
          onClick={() => setOpen((v) => !v)}
          title={status ? STATUS_NAME[status] : "Mark attendance"}
          className={cn(
            PILL,
            status
              ? cn(STATUS_COLOR[status], "hover:scale-105 hover:shadow-sm")
              : "text-muted-foreground/40 hover:text-foreground hover:ring-1 hover:ring-primary/40",
          )}
        >
          {status ? STATUS_LABEL[status] : "—"}
        </button>
      </div>
      {open && (
        <CellPopover
          current={status}
          onSelect={(s) => {
            onSelect(s);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

interface Props {
  classId: string;
}

export function AttendanceGrid({ classId }: Props) {
  const { data, isLoading } = useAttendanceGrid(classId);
  const mutation = useSaveAttendanceGrid(classId);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [local, setLocal] = useState<Record<string, AttendanceStatus>>({});
  const [search, setSearch] = useState("");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");

  const { students, sessions } = data ?? { students: [], sessions: [] };

  const visibleStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = term
      ? students.filter(
          (s) =>
            s.name.toLowerCase().includes(term) ||
            s.code.toLowerCase().includes(term),
        )
      : students;

    const sorted = [...filtered].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
    return sortDir === "asc" ? sorted : sorted.reverse();
  }, [students, search, sortDir]);

  const weekGroups = useMemo(() => {
    const map = new Map<number, AttendanceGridSession[]>();
    for (const s of sessions) {
      if (!map.has(s.weekNumber)) map.set(s.weekNumber, []);
      map.get(s.weekNumber)!.push(s);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [sessions]);

  const sessionById = useMemo(
    () => new Map(sessions.map((s) => [s.id, s])),
    [sessions],
  );

  const getStatus = useCallback(
    (studentId: string, sessionId: string): AttendanceStatus | null => {
      const key = `${sessionId}_${studentId}`;
      if (local[key] !== undefined) return local[key];
      const raw = sessionById.get(sessionId)?.records[studentId];
      if (
        raw === "present" ||
        raw === "absent" ||
        raw === "late" ||
        raw === "excused"
      ) {
        return raw as AttendanceStatus;
      }
      return null;
    },
    [sessionById, local],
  );

  const handleCellSelect = useCallback(
    (studentId: string, sessionId: string, status: AttendanceStatus) => {
      const key = `${sessionId}_${studentId}`;
      setLocal((prev) => ({ ...prev, [key]: status }));
      setDirty((prev) => new Set(prev).add(key));
    },
    [],
  );

  const handleSave = async () => {
    const bySession = new Map<
      string,
      { studentId: string; status: AttendanceStatus }[]
    >();
    for (const key of dirty) {
      const [sessionId, studentId] = key.split("_");
      const status = local[key];
      if (!status) continue;
      if (!bySession.has(sessionId)) bySession.set(sessionId, []);
      bySession.get(sessionId)!.push({ studentId, status });
    }

    const batches = Array.from(bySession.entries()).map(
      ([sessionId, records]) => ({
        sessionId,
        records,
      }),
    );

    try {
      await mutation.mutateAsync(batches);
      setDirty(new Set());
      setLocal({});
    } catch {
      // error handled by toast in page
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading attendance grid...
      </div>
    );
  }

  if (students.length === 0 || sessions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center text-sm text-muted-foreground">
        <p>No attendance data available.</p>
        <p className="mt-1 text-xs text-muted-foreground/60">
          Generate sessions first by visiting the Lessons page.
        </p>
      </div>
    );
  }

  const now = new Date();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student..."
              className="h-9 w-56 pl-8"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5"
            onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
            title="Sort by name"
          >
            {sortDir === "asc" ? (
              <ArrowUpAZ className="h-4 w-4" />
            ) : (
              <ArrowDownAZ className="h-4 w-4" />
            )}
            {sortDir === "asc" ? "Name A-Z" : "Name Z-A"}
          </Button>
          <span className="text-xs text-muted-foreground">
            {visibleStudents.length} of {students.length} students
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground">Legend:</span>
            {ALL_STATUSES.map((s) => (
              <span key={s} className="flex items-center gap-1">
                <span
                  className={cn(
                    "inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold",
                    STATUS_COLOR[s],
                  )}
                >
                  {STATUS_LABEL[s]}
                </span>
                {STATUS_NAME[s]}
              </span>
            ))}
          </div>

          {dirty.size > 0 && (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={mutation.isPending}
              className="gap-1.5"
            >
              {mutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save {dirty.size} change{dirty.size > 1 ? "s" : ""}
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-auto rounded-lg border border-border/60 bg-card">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-card">
              <th className="sticky left-0 z-10 min-w-[180px] whitespace-nowrap border-b border-r border-border/40 bg-card px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Student
              </th>
              {weekGroups.map(([weekNum, weekSessions]) => (
                <th
                  key={weekNum}
                  colSpan={weekSessions.length}
                  className="border-b border-r border-border/40 bg-primary px-2 py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-primary-foreground last:border-r-0"
                >
                  Week {weekNum}
                </th>
              ))}
            </tr>

            <tr className="bg-card">
              <th className="sticky left-0 z-10 border-b border-r border-border/40 bg-card px-3 py-1.5" />
              {sessions.map((s) => (
                <th
                  key={s.id}
                  className="min-w-[56px] border-b border-r border-border/40 px-1.5 py-1 text-center text-[10px] font-medium text-muted-foreground last:border-r-0"
                >
                  <div>{format(new Date(s.date), "MMM d")}</div>
                  <div className="text-[9px] text-muted-foreground/60">
                    {formatTime(s.date)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {visibleStudents.length === 0 ? (
              <tr>
                <td
                  colSpan={sessions.length + 1}
                  className="px-3 py-10 text-center text-sm text-muted-foreground"
                >
                  No students match &quot;{search}&quot;.
                </td>
              </tr>
            ) : (
              visibleStudents.map((student) => (
                <tr
                  key={student.id}
                  className="group border-t border-border/30 transition-colors hover:bg-primary/5"
                >
                  <td className="sticky left-0 z-10 whitespace-nowrap border-r border-border/40 bg-card px-3 py-2 text-xs font-medium text-foreground shadow-[2px_0_4px_-2px_rgba(0,0,0,0.06)]">
                    {student.name}
                  </td>
                  {sessions.map((s) => (
                    <td
                      key={s.id}
                      className="border-r border-border/30 p-0 last:border-r-0"
                    >
                      <Cell
                        status={getStatus(student.id, s.id)}
                        enabled={new Date(s.date) <= now}
                        onSelect={(st) =>
                          handleCellSelect(student.id, s.id, st)
                        }
                      />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}