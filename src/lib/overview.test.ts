import { describe, expect, it } from "vitest";
import { buildGroupOverview, buildStudentOverview } from "./overview";
import type { Submission } from "../types";

describe("buildStudentOverview", () => {
  it("aggregates status counts and final averages per student within group", () => {
    expect(
      buildStudentOverview([
        submission({ studentId: 1, studentName: "Jan", groupId: 10, groupName: "lab1", status: "graded", finalScore: 8 }),
        submission({ studentId: 1, studentName: "Jan", groupId: 10, groupName: "lab1", status: "graded", finalScore: 6, lateWeeks: 1 }),
        submission({ studentId: 2, studentName: "Anna", groupId: 10, groupName: "lab1", status: "missing_file" }),
      ]),
    ).toMatchObject([
      {
        studentName: "Anna",
        total: 1,
        graded: 0,
        missing: 1,
        averageFinalScore: null,
      },
      {
        studentName: "Jan",
        total: 2,
        graded: 2,
        late: 1,
        averageFinalScore: 7,
      },
    ]);
  });
});

describe("buildGroupOverview", () => {
  it("aggregates group status counts and student totals", () => {
    expect(
      buildGroupOverview([
        submission({ studentId: 1, studentName: "Jan", groupId: 10, groupName: "lab1", status: "graded", finalScore: 8 }),
        submission({ studentId: 2, studentName: "Anna", groupId: 10, groupName: "lab1", status: "ungraded" }),
        submission({ studentId: 3, studentName: "Ewa", groupId: 11, groupName: "lab2", status: "missing_file" }),
      ]),
    ).toMatchObject([
      {
        groupName: "lab1",
        studentsCount: 2,
        total: 2,
        graded: 1,
        ungraded: 1,
        missing: 0,
        averageFinalScore: 8,
      },
      {
        groupName: "lab2",
        studentsCount: 1,
        total: 1,
        missing: 1,
        averageFinalScore: null,
      },
    ]);
  });
});

function submission(input: {
  studentId: number;
  studentName: string;
  groupId: number;
  groupName: string;
  status: Submission["status"];
  finalScore?: number;
  lateWeeks?: number;
}): Submission {
  return {
    id: Math.floor(Math.random() * 100000),
    studentId: input.studentId,
    studentName: input.studentName,
    groupId: input.groupId,
    groupName: input.groupName,
    assignmentLab: "lab1",
    versionNumber: 1,
    notebookPath: "/tmp/notebook.ipynb",
    status: input.status,
    grade:
      input.finalScore === undefined
        ? null
        : {
            submissionId: 1,
            rawScore: input.finalScore,
            lateWeeks: input.lateWeeks ?? 0,
            penaltyPerWeek: 1,
            penalty: input.lateWeeks ?? 0,
            finalScore: input.finalScore,
            comment: "",
          },
  };
}
