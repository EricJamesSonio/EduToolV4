export type InsightAttendanceStatus = "present" | "absent" | "late" | "excused";

export type InsightAssessmentState =
  | "submitted"
  | "in_progress"
  | "exempted"
  | "missed"
  | "upcoming"
  | "not_taken";

export interface InsightStudent {
  id: string;
  name: string;
  code: string;
  email: string;
}

export interface InsightEnrolledClass {
  enrollmentId: string;
  classId: string;
  subjectName: string;
  educatorName: string | null;
  schoolYearName: string | null;
  semesterName: string | null;
  status: string;
  outcome: string | null;
  isCurrent: boolean;
}

export interface InsightTimelineEvent {
  type: string;
  timestamp: string;
  schoolYearId?: string;
  data: Record<string, unknown>;
}

export interface InsightAssessment {
  id: string;
  title: string;
  type: string;
  state: InsightAssessmentState;
  score: number | null;
  maxScore: number | null;
  releaseDate: string | null;
  endDate: string | null;
  submittedAt: string | null;
  termName: string | null;
  weekNumber: number | null;
  isPublished: boolean;
}

export interface InsightGrade {
  termId: string;
  termName: string;
  finalScore: number;
  finalGrade: string;
  isLocked: boolean;
}

export interface InsightAttendanceRecord {
  sessionId: string;
  date: string;
  weekNumber: number;
  subIndex: number;
  status: InsightAttendanceStatus | null;
}

export interface InsightAttendanceSummary {
  present: number;
  absent: number;
  late: number;
  excused: number;
  unmarked: number;
}

export interface StudentInsight {
  student: InsightStudent;
  currentClass: {
    id: string;
    subjectName: string;
  };
  classes: InsightEnrolledClass[];
  timeline: InsightTimelineEvent[];
  assessments: InsightAssessment[];
  assessmentSummary: {
    total: number;
    submitted: number;
    pending: number;
  };
  grades: InsightGrade[];
  attendance: {
    summary: InsightAttendanceSummary;
    records: InsightAttendanceRecord[];
  };
}