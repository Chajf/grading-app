export type SubmissionStatus = "missing_file" | "ungraded" | "in_progress" | "graded";
export type QueueMode = "by_lab" | "by_student";
export type ReportScope = "all" | "student" | "group";
export type ExportFormat = "csv" | "json";

export interface Student {
  id: number;
  displayName: string;
  folderName: string;
}

export interface LabGroup {
  id: number;
  name: string;
  folderName: string;
}

export interface Grade {
  id?: number;
  submissionId: number;
  rawScore: number;
  lateWeeks: number;
  penaltyPerWeek: number;
  penalty: number;
  finalScore: number;
  comment: string;
  updatedAt?: string;
}

export interface Submission {
  id: number;
  studentId: number;
  studentName: string;
  groupId: number;
  groupName: string;
  assignmentLab: string;
  versionNumber: number | null;
  notebookPath: string | null;
  status: SubmissionStatus;
  grade?: Grade | null;
}

export interface NotebookCellOutput {
  output_type: string;
  name?: string;
  text?: string | string[];
  data?: Record<string, string | string[]>;
  execution_count?: number | null;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

export interface NotebookCell {
  cell_type: "markdown" | "code" | "raw";
  source: string | string[];
  execution_count?: number | null;
  outputs?: NotebookCellOutput[];
}

export interface NotebookDocument {
  cells: NotebookCell[];
  metadata?: Record<string, unknown>;
  nbformat: number;
  nbformat_minor: number;
}

export interface QueueFilters {
  mode: QueueMode;
  lab?: string;
  studentId?: number;
  status?: SubmissionStatus | "all" | "late";
}

export interface ReportRow {
  studentName: string;
  groupName: string;
  assignmentLab: string;
  notebookPath: string | null;
  rawScore: number | null;
  lateWeeks: number;
  penalty: number;
  finalScore: number | null;
  comment: string;
  gradedAt: string | null;
  status: SubmissionStatus;
}

export interface AnalyticsSummary {
  total: number;
  graded: number;
  ungraded: number;
  missing: number;
  late: number;
  averageFinalScore: number | null;
  byLab: Array<{ lab: string; graded: number; averageFinalScore: number | null }>;
  byGroup: Array<{ group: string; graded: number; averageFinalScore: number | null }>;
}
