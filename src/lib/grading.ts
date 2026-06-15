import type { Grade, ReportRow, Submission, SubmissionStatus } from "../types";

export function calculatePenalty(lateWeeks: number, penaltyPerWeek: number): number {
  return Math.max(0, lateWeeks) * Math.max(0, penaltyPerWeek);
}

export function calculateFinalScore(rawScore: number, lateWeeks: number, penaltyPerWeek: number): number {
  const boundedRawScore = Math.min(10, Math.max(0, rawScore));
  return Math.max(0, boundedRawScore - calculatePenalty(lateWeeks, penaltyPerWeek));
}

export function buildGrade(input: {
  submissionId: number;
  rawScore: number;
  lateWeeks: number;
  penaltyPerWeek: number;
  comment: string;
}): Grade {
  const penalty = calculatePenalty(input.lateWeeks, input.penaltyPerWeek);
  return {
    submissionId: input.submissionId,
    rawScore: Math.min(10, Math.max(0, input.rawScore)),
    lateWeeks: Math.max(0, input.lateWeeks),
    penaltyPerWeek: Math.max(0, input.penaltyPerWeek),
    penalty,
    finalScore: calculateFinalScore(input.rawScore, input.lateWeeks, input.penaltyPerWeek),
    comment: input.comment,
  };
}

export function statusLabel(status: SubmissionStatus): string {
  const labels: Record<SubmissionStatus, string> = {
    missing_file: "Brak pliku",
    ungraded: "Nieocenione",
    in_progress: "W trakcie",
    graded: "Ocenione",
  };
  return labels[status];
}

export function makeSubmissionTitle(submission: Submission): string {
  return `${submission.studentName} / ${submission.groupName} / ${submission.assignmentLab}`;
}

export function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function summarizeReports(rows: ReportRow[]) {
  const gradedRows = rows.filter((row) => row.finalScore !== null);
  const byLab = new Map<string, number[]>();
  const byGroup = new Map<string, number[]>();

  for (const row of gradedRows) {
    if (row.finalScore === null) continue;
    byLab.set(row.assignmentLab, [...(byLab.get(row.assignmentLab) ?? []), row.finalScore]);
    byGroup.set(row.groupName, [...(byGroup.get(row.groupName) ?? []), row.finalScore]);
  }

  return {
    total: rows.length,
    graded: rows.filter((row) => row.status === "graded").length,
    ungraded: rows.filter((row) => row.status === "ungraded" || row.status === "in_progress").length,
    missing: rows.filter((row) => row.status === "missing_file").length,
    late: rows.filter((row) => row.lateWeeks > 0).length,
    averageFinalScore: average(gradedRows.flatMap((row) => (row.finalScore === null ? [] : [row.finalScore]))),
    byLab: Array.from(byLab, ([lab, scores]) => ({
      lab,
      graded: scores.length,
      averageFinalScore: average(scores),
    })).sort((a, b) => a.lab.localeCompare(b.lab, "pl")),
    byGroup: Array.from(byGroup, ([group, scores]) => ({
      group,
      graded: scores.length,
      averageFinalScore: average(scores),
    })).sort((a, b) => a.group.localeCompare(b.group, "pl")),
  };
}
