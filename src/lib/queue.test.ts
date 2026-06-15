import { expect, it } from "vitest";
import { resolveSelectedIndexAfterRefresh } from "./queue";
import type { Submission } from "../types";

it("keeps the same submission selected when it remains in the queue", () => {
  expect(resolveSelectedIndexAfterRefresh([submission(1), submission(7), submission(9)], 7, 0)).toBe(1);
});

it("falls back to the previous index when the previous submission is filtered out", () => {
  expect(resolveSelectedIndexAfterRefresh([submission(1), submission(9), submission(10)], 7, 1)).toBe(1);
});

it("falls back to the last available item when the previous index is past the queue end", () => {
  expect(resolveSelectedIndexAfterRefresh([submission(1), submission(9)], 7, 5)).toBe(1);
});

it("uses zero for empty queues", () => {
  expect(resolveSelectedIndexAfterRefresh([], 7, 5)).toBe(0);
});

function submission(id: number): Submission {
  return {
    id,
    studentId: id,
    studentName: `Student ${id}`,
    groupId: 1,
    groupName: "lab1",
    assignmentLab: "lab1",
    versionNumber: 1,
    notebookPath: "/tmp/notebook.ipynb",
    status: "ungraded",
  };
}
