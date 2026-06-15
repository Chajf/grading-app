import { describe, expect, it } from "vitest";
import { buildGrade, calculateFinalScore, calculatePenalty, summarizeReports } from "./grading";
import type { ReportRow } from "../types";

it("calculates late penalty from full weeks", () => {
  expect(calculatePenalty(2, 1)).toBe(2);
  expect(calculatePenalty(-3, 1)).toBe(0);
});

it("bounds final score to the 0-10 grading range", () => {
  expect(calculateFinalScore(12, 0, 1)).toBe(10);
  expect(calculateFinalScore(4, 10, 1)).toBe(0);
});

it("builds auditable raw and final grade values", () => {
  expect(buildGrade({ submissionId: 7, rawScore: 9, lateWeeks: 2, penaltyPerWeek: 1, comment: "ok" })).toMatchObject({
    submissionId: 7,
    rawScore: 9,
    lateWeeks: 2,
    penalty: 2,
    finalScore: 7,
  });
});

describe("summarizeReports", () => {
  it("aggregates counts and averages", () => {
    const rows: ReportRow[] = [
      row("Jan", "lab1", "lab1", 8, 0, "graded"),
      row("Anna", "lab1", "lab1", 6, 1, "graded"),
      row("Jan", "lab2", "lab2", null, 0, "missing_file"),
    ];

    expect(summarizeReports(rows)).toMatchObject({
      total: 3,
      graded: 2,
      missing: 1,
      late: 1,
      averageFinalScore: 7,
    });
  });
});

function row(
  studentName: string,
  groupName: string,
  assignmentLab: string,
  finalScore: number | null,
  lateWeeks: number,
  status: ReportRow["status"],
): ReportRow {
  return {
    studentName,
    groupName,
    assignmentLab,
    notebookPath: null,
    rawScore: finalScore,
    lateWeeks,
    penalty: lateWeeks,
    finalScore,
    comment: "",
    gradedAt: null,
    status,
  };
}
