"use client";

import { use } from "react";
import { useAsyncQuery } from "@/hooks/hook-factory.utils";
import { queryKeys } from "@/hooks/queryKeys.factory";
import {
  BookOpen, Users, CalendarCheck,
  Clock, Hash, GraduationCap, Layers,
} from "lucide-react";
import { formatSchedule } from "@/utils/classes.utils";

import { classApi } from "@/api/admin/class.api";

import { useAssessments } from "@/hooks/educator/useAssessments";
import { useAttendanceGrid } from "@/hooks/educator/useAttendance";
import { useEducatorClassSummary } from "@/hooks/educator/useEducatorClasses";
import { EducatorAttentionSection } from "@/components/educator/class-overview/EducatorAttentionSection";

import { PageHeader } from "@/components/shared/PageHeader";
import { Skeleton }   from "@/components/ui/skeleton";
import { Badge }      from "@/components/ui/badge";
// HIDDEN: Groupy Class Chat - imports kept commented for easy restore
// import { useRouter } from "next/navigation";
// import { Button }     from "@/components/ui/button";
// import { useGroupyUnread } from "@/hooks/groupy/useGroupyUnread";

function DetailItem({
  icon: Icon, label, value,
}: {
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex items-start gap-3">
      <Icon className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground mb-0.5">{label}</p>
        <p className="text-sm font-medium">{value}</p>
      </div>
    </div>
  );
}

export default function EducatorClassOverviewPage({
  params,
}: {
  params: Promise<{ classId: string }>;
}): React.JSX.Element {
  const { classId: id } = use(params);

  // HIDDEN: Groupy unread badge - hidden per request (Class Chat disabled)
  // const { data: groupyUnread } = useGroupyUnread(id);

  const { data: cls, isLoading: clsLoading } = useAsyncQuery(
    queryKeys.educator.classes.detail(id),
    () => classApi.getOne(id),
  );

  // Names and enrolled count come from the same cached list the cards use.
  const { summary, isLoading: summaryLoading } = useEducatorClassSummary(id);

  const { data: assessments = [], isLoading: assessmentsLoading } = useAssessments(id);
  const { data: attendanceGrid, isLoading: attendanceLoading } = useAttendanceGrid(id);

  if (clsLoading || summaryLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-52 w-full rounded-lg" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    );
  }

  if (!cls) {
    return (
      <p className="text-sm text-muted-foreground py-12 text-center">
        Class not found.
      </p>
    );
  }

  const subjectName = summary?.subject_name ?? cls.subjectName ?? "Unnamed Class";
  const sectionName = summary?.section_name ?? cls.sectionName;
  const semesterName = summary?.semester_name ?? cls.semesterName;
  const schoolYearName = summary?.school_year_name ?? cls.schoolYearTitle;
  const schedule = cls.schedules?.length
    ? formatSchedule(cls.schedules)
    : "No schedule";
  const capacity = summary?.capacity ?? cls.capacity;
  const capacityLabel = capacity === 0 ? "Unlimited" : String(capacity);
  const enrolledCount = summary?.enrolled_count;

  return (
    <div className="space-y-6">
      <PageHeader
        title={subjectName}
        breadcrumbs={[{ label: "My Classes", href: "/educator/classes" }]}
        actions={
          <div className="flex items-center gap-2">
            {/* HIDDEN: Class Chat (Groupy) button - hidden per request, original code preserved below */}
            {/* <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => router.push(`/educator/classes/${id}/groupy`)}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Class Chat
            </Button> */}
            <Badge variant="secondary" className="shrink-0">
              {semesterName ?? "—"}
            </Badge>
          </div>
        }
      />

      <div className="space-y-6">
        {/* Class details — single card, 2 columns */}
        <div className="rounded-lg border bg-card p-6">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
            <DetailItem icon={BookOpen} label="Subject" value={subjectName} />

            {summary?.program_name && (
              <DetailItem icon={GraduationCap} label="Department" value={summary.program_name} />
            )}

            {summary?.course_name && (
              <DetailItem icon={Layers} label="Course" value={summary.course_name} />
            )}

            {summary?.strand_name && (
              <DetailItem icon={Layers} label="Strand" value={summary.strand_name} />
            )}

            {summary?.level_name && (
              <DetailItem icon={BookOpen} label="Level" value={summary.level_name} />
            )}

            <DetailItem
              icon={Users}
              label="Section"
              value={sectionName ?? <span className="text-muted-foreground">—</span>}
            />

            <DetailItem icon={Clock} label="Schedule" value={schedule} />

            <DetailItem
              icon={Hash}
              label="Capacity"
              value={
                enrolledCount !== undefined ? (
                  <span>
                    <span className="text-foreground">{enrolledCount}</span>
                    <span className="text-muted-foreground"> / {capacityLabel} enrolled</span>
                  </span>
                ) : (
                  capacityLabel
                )
              }
            />

            <DetailItem icon={CalendarCheck} label="School Year" value={schoolYearName ?? "—"} />
          </dl>
        </div>

        <EducatorAttentionSection
          classId={id}
          assessments={assessments}
          assessmentsLoading={assessmentsLoading}
          attendanceGrid={attendanceGrid}
          attendanceLoading={attendanceLoading}
        />
      </div>
    </div>
  );
}