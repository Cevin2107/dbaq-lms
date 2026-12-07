import type { Question } from "@/lib/types";
import { QUESTION_TYPES, type ImportType } from "../question-import/schema";

export const STANDARD_QUESTION_ORDER = Object.keys(QUESTION_TYPES) as ImportType[];

export function sortQuestionsByType<T extends Pick<Question, "type">>(questions: T[], order: ImportType[]): T[] {
  const ordered: T[] = [];
  let section: T[] = [];
  const rank = new Map<Question["type"], number>(order.map((type, index) => [type, index]));
  const addSection = () => {
    section.sort((left, right) => (rank.get(left.type) ?? order.length) - (rank.get(right.type) ?? order.length));
    ordered.push(...section);
    section = [];
  };

  for (const question of questions) {
    if (question.type === "section") {
      addSection();
      ordered.push(question);
    } else {
      section.push(question);
    }
  }
  addSection();
  return ordered;
}
