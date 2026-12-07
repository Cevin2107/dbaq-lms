import { parseLatexQuizText } from "./parseLatexQuizText";
import { parseMcqAnswers } from "./parseMcqAnswers";
import {
  IMPORT_SCHEMA, getQuestionProblems, MAX_JSON_SIZE, MAX_QUESTIONS, parseQuestionEnvelope, parseQuestionImport,
} from "./schema";

export interface PreviewInput {
  raw: string;
  quiz: boolean;
  format: "json" | "text";
  answerKey: string;
  limit: string;
}

export function prepareQuestions(input: PreviewInput) {
  if (input.format === "json" || !input.quiz) return parseQuestionImport(input.raw);
  if (!input.raw.trim()) throw new Error("Hãy dán các câu trắc nghiệm A–D.");
  if (new TextEncoder().encode(input.raw).length > MAX_JSON_SIZE) throw new Error("Nội dung vượt quá 1 MB.");
  const parsed = parseLatexQuizText(input.raw);
  if (!parsed.length) throw new Error("Không tìm thấy câu Quiz. Dùng dòng Câu 1, tiếp theo là các lựa chọn A–D.");
  const limit = input.limit.trim() ? Number(input.limit) : parsed.length;
  if (!Number.isInteger(limit) || limit < 1 || limit > Math.min(parsed.length, MAX_QUESTIONS)) {
    throw new Error(`Chọn số câu từ 1 đến ${Math.min(parsed.length, MAX_QUESTIONS)}.`);
  }
  const answers = input.answerKey.trim() ? parseMcqAnswers(input.answerKey) : null;
  if (answers && answers.length !== limit && answers.length !== parsed.length) {
    throw new Error(`Nhận diện được ${answers.length} đáp án cho ${limit} câu được chọn. Kiểm tra số lượng để tránh lệch đáp án.`);
  }
  const aiQuestions = parsed.slice(0, limit).map((question, index) => ({
    id: `Q${index + 1}`,
    type: "mcq",
    question: question.question,
    options: question.options,
    correct_answer: answers?.[index] ?? question.correctAnswer,
    requires_image: false,
    needs_review: false,
  }));
  return parseQuestionEnvelope({ schema_version: IMPORT_SCHEMA, total_questions: aiQuestions.length, aiQuestions });
}

export interface PreparedPreview {
  questions: ReturnType<typeof prepareQuestions>;
  problems: ReturnType<typeof getQuestionProblems>[];
}

export type PreviewReply = { preview: PreparedPreview } | { error: string };
