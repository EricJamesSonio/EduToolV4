"use client";

import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";

import { PageHeader } from "@/components/shared/PageHeader";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { useStudentInsight } from "@/hooks/educator/useStudentInsight";
import {
  AssessmentsPanel,
  AttendancePanel,
  EnrolledClassesPanel,
  GradesPanel,
  TimelinePanel,
} from "@/components/educator/students/StudentInsightPanels";

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className="text-lg font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export default function EducatorStudentDetailPage() {
  const { classId, studentId } = useParams<{
    classId: string;
    studentId: string;
  }>();

  const { data, isLoading } = useStudentInsight(classId, studentId);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading student...
      </div>
    );
  }

  if (!data) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Student not found in this class.
      </p>
    );
  }

  const { student, assessmentSummary, grades, attendance } = data;
  const latestGrade = grades.length > 0 ? grades[grades.length - 1] : null;
  const marked =
    attendance.summary.present +
    attendance.summary.absent +
    attendance.summary.late +
    attendance.summary.excused;

  return (
    <div className="space-y-6">
      <PageHeader
        title={student.name}
        breadcrumbs={[
          { label: "Students", href: `/educator/classes/${classId}/students` },
        ]}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="ID" value={student.code} />
        <StatCard
          label="Assessments submitted"
          value={`${assessmentSummary.submitted} / ${assessmentSummary.total}`}
        />
        <StatCard
          label={latestGrade ? `Grade (${latestGrade.termName})` : "Grade"}
          value={latestGrade ? latestGrade.finalGrade : "—"}
        />
        <StatCard
          label="Present sessions"
          value={`${attendance.summary.present} / ${marked}`}
        />
      </div>

      <Tabs defaultValue="current" className="space-y-4">
        <TabsList>
          <TabsTrigger value="current">Current Class</TabsTrigger>
          <TabsTrigger value="classes">Enrolled Classes</TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>

        <TabsContent value="current" className="space-y-6">
          <AssessmentsPanel assessments={data.assessments} />
          <GradesPanel grades={data.grades} />
          <AttendancePanel
            summary={data.attendance.summary}
            records={data.attendance.records}
          />
        </TabsContent>

        <TabsContent value="classes">
          <EnrolledClassesPanel classes={data.classes} />
        </TabsContent>

        <TabsContent value="timeline">
          <TimelinePanel events={data.timeline} />
        </TabsContent>
      </Tabs>
    </div>
  );
}