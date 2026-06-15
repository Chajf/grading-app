import type { Submission } from "../types";
import { average } from "./grading";

export interface StudentOverviewRow {
  studentId: number;
  studentName: string;
  groupId: number;
  groupName: string;
  total: number;
  graded: number;
  ungraded: number;
  missing: number;
  late: number;
  averageFinalScore: number | null;
}

export interface GroupOverviewRow {
  groupId: number;
  groupName: string;
  studentsCount: number;
  total: number;
  graded: number;
  ungraded: number;
  missing: number;
  late: number;
  averageFinalScore: number | null;
  students: StudentOverviewRow[];
}

export function buildStudentOverview(submissions: Submission[]): StudentOverviewRow[] {
  const students = new Map<string, Submission[]>();
  for (const submission of submissions) {
    const key = `${submission.groupId}:${submission.studentId}`;
    students.set(key, [...(students.get(key) ?? []), submission]);
  }

  return Array.from(students.values())
    .map((items) => {
      const first = items[0];
      return {
        studentId: first.studentId,
        studentName: first.studentName,
        groupId: first.groupId,
        groupName: first.groupName,
        ...summarizeSubmissionStats(items),
      };
    })
    .sort((a, b) => a.groupName.localeCompare(b.groupName, "pl") || a.studentName.localeCompare(b.studentName, "pl"));
}

export function buildGroupOverview(submissions: Submission[]): GroupOverviewRow[] {
  const students = buildStudentOverview(submissions);
  const groups = new Map<number, { students: StudentOverviewRow[]; submissions: Submission[] }>();
  for (const student of students) {
    const current = groups.get(student.groupId) ?? { students: [], submissions: [] };
    groups.set(student.groupId, {
      students: [...current.students, student],
      submissions: current.submissions,
    });
  }
  for (const submission of submissions) {
    const current = groups.get(submission.groupId) ?? { students: [], submissions: [] };
    groups.set(submission.groupId, {
      students: current.students,
      submissions: [...current.submissions, submission],
    });
  }

  return Array.from(groups.values())
    .map(({ students: groupStudents, submissions: groupSubmissions }) => {
      const first = groupStudents[0];
      const finalScores = groupSubmissions.flatMap((submission) => (submission.grade ? [submission.grade.finalScore] : []));
      return {
        groupId: first.groupId,
        groupName: first.groupName,
        studentsCount: groupStudents.length,
        total: sum(groupStudents.map((student) => student.total)),
        graded: sum(groupStudents.map((student) => student.graded)),
        ungraded: sum(groupStudents.map((student) => student.ungraded)),
        missing: sum(groupStudents.map((student) => student.missing)),
        late: sum(groupStudents.map((student) => student.late)),
        averageFinalScore: average(finalScores),
        students: groupStudents,
      };
    })
    .sort((a, b) => a.groupName.localeCompare(b.groupName, "pl"));
}

function summarizeSubmissionStats(items: Submission[]) {
  const finalScores = items.flatMap((item) => (item.grade ? [item.grade.finalScore] : []));
  return {
    total: items.length,
    graded: items.filter((item) => item.status === "graded").length,
    ungraded: items.filter((item) => item.status === "ungraded" || item.status === "in_progress").length,
    missing: items.filter((item) => item.status === "missing_file").length,
    late: items.filter((item) => (item.grade?.lateWeeks ?? 0) > 0).length,
    averageFinalScore: average(finalScores),
  };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
