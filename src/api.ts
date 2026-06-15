import { open, save } from "@tauri-apps/api/dialog";
import { invoke } from "@tauri-apps/api/tauri";
import type { ExportFormat, NotebookDocument, QueueFilters, ReportRow, ReportScope, Submission } from "./types";

type TauriWindow = Window & { __TAURI_IPC__?: unknown };

const TAURI_REQUIRED_MESSAGE =
  "Skanowanie folderów, SQLite i eksport działają tylko w aplikacji Tauri. Uruchom `npm run tauri:dev`, a nie samo `npm run dev`.";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && typeof (window as TauriWindow).__TAURI_IPC__ === "function";
}

async function invokeTauri<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error(TAURI_REQUIRED_MESSAGE);
  }
  return invoke<T>(command, args);
}

export async function selectRootFolder(): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error(TAURI_REQUIRED_MESSAGE);
  }
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Wybierz folder z pracami",
  });
  return typeof selected === "string" ? selected : null;
}

export async function scanSubmissions(rootPath: string): Promise<Submission[]> {
  return invokeTauri("scan_submissions", { rootPath });
}

export async function getQueue(filters: QueueFilters): Promise<Submission[]> {
  return invokeTauri("get_queue", { filters });
}

export async function getNotebook(path: string): Promise<NotebookDocument> {
  return invokeTauri("get_notebook", { path });
}

export async function saveGrade(payload: {
  submissionId: number;
  rawScore: number;
  lateWeeks: number;
  penaltyPerWeek: number;
  comment: string;
}): Promise<Submission> {
  return invokeTauri("save_grade", { payload });
}

export async function getReports(scope: ReportScope, id?: number): Promise<ReportRow[]> {
  return invokeTauri("get_reports", { scope, id: id ?? null });
}

export async function exportReport(scope: ReportScope, format: ExportFormat, id?: number): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error(TAURI_REQUIRED_MESSAGE);
  }
  const targetPath = await save({
    defaultPath: `grading-report.${format}`,
    filters: [
      {
        name: format.toUpperCase(),
        extensions: [format],
      },
    ],
    title: "Zapisz raport ocen",
  });
  if (!targetPath) {
    throw new Error("Anulowano eksport.");
  }
  return invokeTauri("export_report", { scope, format, id: id ?? null, targetPath });
}
