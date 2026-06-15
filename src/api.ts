import { invoke } from "@tauri-apps/api/tauri";
import type { ExportFormat, NotebookDocument, QueueFilters, ReportRow, ReportScope, Submission } from "./types";

export async function selectRootFolder(): Promise<string | null> {
  return invoke("select_root_folder");
}

export async function scanSubmissions(rootPath: string): Promise<Submission[]> {
  return invoke("scan_submissions", { rootPath });
}

export async function getQueue(filters: QueueFilters): Promise<Submission[]> {
  return invoke("get_queue", { filters });
}

export async function getNotebook(path: string): Promise<NotebookDocument> {
  return invoke("get_notebook", { path });
}

export async function saveGrade(payload: {
  submissionId: number;
  rawScore: number;
  lateWeeks: number;
  penaltyPerWeek: number;
  comment: string;
}): Promise<Submission> {
  return invoke("save_grade", { payload });
}

export async function getReports(scope: ReportScope, id?: number): Promise<ReportRow[]> {
  return invoke("get_reports", { scope, id: id ?? null });
}

export async function exportReport(scope: ReportScope, format: ExportFormat, id?: number): Promise<string> {
  return invoke("export_report", { scope, format, id: id ?? null });
}
