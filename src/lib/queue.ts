import type { Submission } from "../types";

export function resolveSelectedIndexAfterRefresh(
  queue: Submission[],
  previousSelectedId: number | null,
  previousSelectedIndex: number,
): number {
  if (queue.length === 0) return 0;

  if (previousSelectedId !== null) {
    const sameSubmissionIndex = queue.findIndex((submission) => submission.id === previousSelectedId);
    if (sameSubmissionIndex >= 0) return sameSubmissionIndex;
  }

  return Math.min(Math.max(previousSelectedIndex, 0), queue.length - 1);
}
