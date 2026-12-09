import type { Assignment, Question } from "@/lib/types";
import { readTrueFalseChoices } from "@/lib/trueFalseChoices";

export function getAssignmentStatus(assignment: Assignment, now: number | null) {
  if (assignment.latestSubmission) return "completed";
  return isAssignmentClosed(assignment.dueAt, now) ? "overdue" : "not_started";
}

export function isAssignmentClosed(deadline: string | null | undefined, now: number | null) {
  return Boolean(deadline && now !== null && Date.parse(deadline) <= now);
}

export function allowsAssignmentRetry(assignment: Assignment, now: number | null) {
  return !isAssignmentClosed(assignment.dueAt, now) &&
    (assignment.type !== "QUIZ" || assignment.quizConfig?.allowRetry !== false);
}

export function assignmentDeadlineOrder(a: Assignment, b: Assignment) {
  const deadline = (assignment: Assignment) => {
    const date = Date.parse(assignment.dueAt);
    return Number.isFinite(date) ? date : Number.MAX_SAFE_INTEGER;
  };
  return deadline(a) - deadline(b);
}

export function hasCompleteAnswer(question: Question, answer?: string, essayImage?: string) {
  if (question.type === "section") return false;
  if (question.type === "essay" && essayImage) return true;
  if (!answer?.trim()) return false;
  if (question.type !== "true_false" || !question.subQuestions?.length) return true;
  return readTrueFalseChoices(answer, question.subQuestions).every((choice) => choice !== null);
}
