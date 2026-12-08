import katex from "katex";
import { formatImportTable } from "../../../lib/questionTables";

export const IMPORT_SCHEMA = "dbaq-lms-v1";
export const MAX_QUESTIONS = 100;
export const MAX_JSON_SIZE = 1024 * 1024;
export const LETTERS = ["A", "B", "C", "D"] as const;
const INVALID_TABLE = "Bảng cần sửa\n";

export const QUESTION_TYPES = {
  mcq: "Trắc nghiệm",
  true_false: "Đúng/sai",
  short_answer: "Trả lời ngắn",
  essay: "Tự luận",
} as const;

export type ImportType = keyof typeof QUESTION_TYPES;
export type Letter = typeof LETTERS[number];
type SubQuestion = { content: string; answerKey: string };

export interface ReviewQuestion {
  key: string;
  number: number;
  externalId: string;
  type: ImportType | "";
  question: string;
  options: Record<Letter, string>;
  correctAnswer: string;
  subQuestions: SubQuestion[];
  answerKey: string;
  explanation: string;
  source: string;
  imageUrl: string;
  requiresImage: boolean;
  needsReview: boolean;
  reviewReason: string;
  structureWarnings: string[];
  answerChanged: boolean;
  reviewed: boolean;
}

type Problem = { message: string; required: boolean };
const text = (value: unknown) => typeof value === "string" ? value : "";
const object = (value: unknown): Record<string, unknown> => (
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
);

function readRichText(value: unknown, parent: Record<string, unknown> = {}) {
  const block = object(value);
  const tables = [block.table, parent.table];
  for (const group of [block.tables, parent.tables]) {
    if (Array.isArray(group)) tables.push(...group);
    else if (group != null) tables.push(group);
  }
  if ("rows" in block && ("headers" in block || "columns" in block)) tables.unshift(block);

  const parts = [text(value) || text(block.text)];
  for (const table of tables) {
    if (table == null) continue;
    const formatted = formatImportTable(table);
    if (formatted) parts.push(formatted);
    else parts.push(INVALID_TABLE + JSON.stringify(table));
  }
  return { content: parts.filter(Boolean).join("\n\n") };
}

function readQuestion(value: unknown, number: number): ReviewQuestion {
  const raw = object(value);
  const options = object(raw.options);
  const question = readRichText(raw.question, raw);
  const explanation = readRichText(raw.explanation);
  const choices = LETTERS.map((letter) => readRichText(options[letter]));
  const answerKey = readRichText(raw.answer_key);
  const type = typeof raw.type === "string" && Object.hasOwn(QUESTION_TYPES, raw.type) ? raw.type as ImportType : "";
  const rawSubs = Array.isArray(raw.sub_questions) ? raw.sub_questions : [];
  const subContents = rawSubs.map((value) => {
    const sub = object(value);
    return readRichText(sub.content, sub);
  });
  const correctAnswer = raw.correct_answer === null || raw.correct_answer === undefined ? "" : text(raw.correct_answer).trim().toUpperCase();
  const structureWarnings: string[] = [];
  if (typeof raw.id !== "string" || !raw.id.trim()) structureWarnings.push("Mã câu trong JSON bị trống hoặc sai kiểu. Hệ thống sẽ cấp mã theo số câu.");
  for (const [field, label] of [["source", "Nguồn trích dẫn"], ["image_url", "Địa chỉ ảnh"], ["review_reason", "Lý do cần kiểm tra"]]) {
    if (raw[field] != null && typeof raw[field] !== "string") structureWarnings.push(`${label} trong JSON cần là văn bản. Kiểm tra lại thông tin từ bản gốc.`);
  }
  if (raw.explanation != null && typeof raw.explanation !== "string" && !explanation.content) {
    structureWarnings.push("Lời giải trong JSON có định dạng không đọc được. Đối chiếu và bổ sung lời giải nếu cần.");
  }
  if (typeof raw.needs_review !== "boolean") structureWarnings.push("Cờ cần kiểm tra trong JSON có giá trị sai kiểu. Hãy đối chiếu với bản gốc.");
  if (typeof raw.requires_image !== "boolean") structureWarnings.push("Cờ cần ảnh trong JSON có giá trị sai kiểu. Kiểm tra câu có cần hình không.");
  if (type === "true_false" && rawSubs.some((value, index) => object(value).order !== index + 1)) {
    structureWarnings.push("Thứ tự các mệnh đề a–d trong JSON bị thiếu hoặc không khớp. Kiểm tra lại thứ tự và đáp án.");
  }
  return {
    key: crypto.randomUUID(), number, externalId: text(raw.id), type, question: question.content,
    options: { A: choices[0].content, B: choices[1].content, C: choices[2].content, D: choices[3].content },
    correctAnswer,
    subQuestions: subContents.map(({ content }, index) => ({ content, answerKey: text(object(rawSubs[index]).answerKey) })),
    answerKey: answerKey.content, explanation: explanation.content,
    source: text(raw.source), imageUrl: text(raw.image_url), requiresImage: raw.requires_image === true,
    needsReview: raw.needs_review === true, reviewReason: text(raw.review_reason).trim(),
    structureWarnings, answerChanged: false, reviewed: raw.reviewed === true,
  };
}

export function parseQuestionEnvelope(value: unknown): ReviewQuestion[] {
  const payload = object(value);
  if (payload.schema_version !== IMPORT_SCHEMA) throw new Error("schema_version phải là dbaq-lms-v1.");
  if (!Array.isArray(payload.aiQuestions) || payload.aiQuestions.length < 1 || payload.aiQuestions.length > MAX_QUESTIONS) {
    throw new Error("aiQuestions phải chứa từ 1 đến 100 câu hỏi.");
  }
  if (payload.total_questions !== payload.aiQuestions.length) {
    throw new Error("total_questions phải bằng số phần tử trong aiQuestions.");
  }
  return payload.aiQuestions.map((question, index) => readQuestion(question, index + 1));
}

export function parseQuestionImport(input: string): ReviewQuestion[] {
  if (!input.trim()) throw new Error("Hãy dán JSON hoặc chọn tệp .json.");
  if (new TextEncoder().encode(input).length > MAX_JSON_SIZE) throw new Error("JSON vượt quá 1 MB.");
  const blocks = [...input.matchAll(/^[ \t]*\x60\x60\x60([^\r\n]*)\r?\n([\s\S]*?)\r?\n[ \t]*\x60\x60\x60[ \t]*$/gm)]
    .filter((block) => /^json$/i.test(block[1].trim()) || (!block[1].trim() && /^\s*[\[{]/.test(block[2])));
  const source = input.trimStart();
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch (rawError) {
    if (blocks.length > 1) throw new Error("Tìm thấy nhiều khối JSON. Hãy dán riêng khối chứa bộ đề cần nhập.");
    const block = blocks[0];
    try {
      if (!block) throw rawError;
      data = JSON.parse(block[2]);
    } catch (error) {
      const sourceLine = block ? input.slice(0, block.index).split("\n").length + 1 : input.slice(0, input.length - source.length).split("\n").length;
      const detail = error instanceof SyntaxError ? /\(line (\d+) column (\d+)\)$/.exec(error.message) : null;
      const location = detail ? ` ở dòng ${sourceLine + Number(detail[1]) - 1}, cột ${detail[2]}` : "";
      throw new Error(`JSON sai cú pháp${location}. Kiểm tra dấu phẩy, dấu ngoặc kép và cách viết gạch chéo LaTeX.`);
    }
  }

  const envelope = object(data);
  if ("schema_version" in envelope && envelope.schema_version !== IMPORT_SCHEMA) {
    throw new Error("schema_version phải là dbaq-lms-v1.");
  }
  const items = Array.isArray(data) ? data : envelope.aiQuestions ?? envelope.questions;
  if (!Array.isArray(items) || !items.length || items.length > MAX_QUESTIONS) {
    throw new Error("Cần một mảng từ 1 đến 100 câu hỏi trong aiQuestions, questions hoặc ở cấp ngoài cùng.");
  }
  if ("total_questions" in envelope) {
    const declared = typeof envelope.total_questions === "number" ? envelope.total_questions
      : /^\d+$/.test(text(envelope.total_questions).trim()) ? Number(envelope.total_questions) : NaN;
    if (!Number.isSafeInteger(declared)) throw new Error("total_questions phải là số nguyên.");
    if (declared !== items.length) {
      throw new Error(`total_questions khai báo ${declared}, nhưng JSON có ${items.length} câu. Hãy kiểm tra bộ đề có bị thiếu câu không.`);
    }
  }
  return items.map((item, index) => readQuestion(normalizeImportedQuestion(item, index), index + 1));
}

function normalizeImportedQuestion(value: unknown, index: number) {
  const raw = object(value);
  const options = raw.options ?? raw.choices;
  const subQuestions = raw.sub_questions ?? raw.subQuestions;
  const answer = raw.answer_key ?? raw.answerKey ?? raw.correct_answer;
  const normalizedSubs = Array.isArray(subQuestions) ? subQuestions.map((item, position) => {
    const sub = object(item);
    const answer = sub.answerKey ?? sub.answer_key;
    return {
      ...sub,
      order: sub.order ?? position + 1,
      answerKey: typeof answer === "boolean" ? String(answer) : text(answer).trim().toLowerCase(),
    };
  }) : undefined;
  if (normalizedSubs && normalizedSubs.every(({ order }) => Number.isInteger(order) && Number(order) > 0 && Number(order) <= normalizedSubs.length)
      && new Set(normalizedSubs.map(({ order }) => order)).size === normalizedSubs.length) {
    normalizedSubs.sort((left, right) => Number(left.order) - Number(right.order));
  }
  return {
    ...raw,
    id: raw.id ?? `Q${index + 1}`,
    question: raw.question ?? raw.content,
    options: Array.isArray(options) && options.length === LETTERS.length
      ? Object.fromEntries(LETTERS.map((letter, position) => [letter, options[position]])) : options,
    correct_answer: raw.correct_answer ?? raw.correctAnswer ?? answer,
    answer_key: raw.type === "short_answer" && typeof answer === "number" ? String(answer) : answer,
    sub_questions: normalizedSubs,
    requires_image: raw.requires_image === undefined ? false : raw.requires_image,
    needs_review: raw.needs_review === undefined ? false : raw.needs_review,
    reviewed: false,
  };
}

export function isQuestionImageUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

const latexValidationCache = new Map<string, boolean>();

export function hasLatexError(text: string) {
  if (!/[$\\]/.test(text)) return false;
  const cached = latexValidationCache.get(text);
  if (cached !== undefined) return cached;
  const result = checkLatex(text);
  if (text.length <= 8192) {
    if (latexValidationCache.size >= 512) {
      const oldest = latexValidationCache.keys().next().value;
      if (oldest !== undefined) latexValidationCache.delete(oldest);
    }
    latexValidationCache.set(text, result);
  }
  return result;
}

function checkLatex(text: string) {
  // Match explicit delimiters, leaving currency and ordinary backslashes alone.
  const tokens = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|(?<!\\)\$\$([\s\S]*?)(?<!\\)\$\$|(?<![\\$])\$([^$\n]+?)(?<!\\)\$(?!\$)/g;
  const remainder = text.replace(tokens, "");
  if (/\\[()[\]]|(?<!\\)\$\$/.test(remainder)) return true;
  for (const match of text.matchAll(tokens)) {
    try {
      const body = match[1] ?? match[2] ?? match[3] ?? match[4];
      if (!body.trim()) return true;
      katex.renderToString(body, { displayMode: match[2] !== undefined || match[3] !== undefined, throwOnError: true, strict: "ignore", maxExpand: 500, maxSize: 30 });
    } catch {
      return true;
    }
  }
  return false;
}

export function getQuestionProblems(question: ReviewQuestion, quiz = false): Problem[] {
  const problems: Problem[] = [];
  const add = (message: string, required = true) => problems.push({ message, required });
  const requiredText = (value: string, label: string, missing = `Thiếu ${label}`) => {
    if (!value.trim()) add(missing);
    if (hasLatexError(value)) add(`Lỗi LaTeX trong ${label}`);
    if (value.includes(INVALID_TABLE)) add(`Bảng chưa đúng trong ${label}`);
  };

  if (!question.type) add("Chọn loại câu hỏi hợp lệ");
  else if (quiz && question.type !== "mcq") add("Quiz chỉ hỗ trợ trắc nghiệm A–D");
  requiredText(question.question, "nội dung câu hỏi");

  if (question.type === "mcq") {
    for (const letter of LETTERS) requiredText(question.options[letter], `phương án ${letter}`);
    if (!question.correctAnswer) add("Chưa có đáp án");
    else if (!LETTERS.some((letter) => letter === question.correctAnswer)) add("Đáp án phải là A, B, C hoặc D");
  } else if (question.type === "true_false") {
    if (question.subQuestions.length < 4) add("Cần đủ bốn mệnh đề đúng/sai");
    if (question.subQuestions.length > 4) add("Chỉ dùng bốn mệnh đề đúng/sai");
    question.subQuestions.forEach((sub, index) => {
      const label = String.fromCharCode(97 + index);
      requiredText(sub.content, `mệnh đề ${label}`);
      if (sub.answerKey !== "true" && sub.answerKey !== "false") add(`Chọn Đúng hoặc Sai cho mệnh đề ${label}`);
    });
  } else if (question.type === "short_answer" || question.type === "essay") {
    requiredText(question.answerKey, "đáp án", "Chưa có đáp án");
  }

  if (hasLatexError(question.explanation)) add("Lỗi LaTeX trong lời giải");
  if (question.explanation.includes(INVALID_TABLE)) add("Bảng chưa đúng trong lời giải");
  if (question.requiresImage && !question.imageUrl) add("Thiếu hình ảnh");
  if (question.imageUrl && !isQuestionImageUrl(question.imageUrl)) add("Đường dẫn hình ảnh không hợp lệ");
  if (!question.reviewed) {
    for (const message of question.structureWarnings) add(message, false);
    if (question.needsReview || question.reviewReason) {
      add(question.reviewReason
        ? `AI ghi chú — ${question.reviewReason}`
        : "AI đánh dấu câu này nhưng chưa ghi lý do. Hãy đối chiếu đề và đáp án với tài liệu gốc.", false);
    }
    if (question.answerChanged) add("Đáp án đã đổi. Kiểm tra lại lời giải", false);
  }
  return problems;
}

export function serializeQuestionImport(questions: ReviewQuestion[]) {
  return {
    schema_version: IMPORT_SCHEMA, total_questions: questions.length,
    aiQuestions: questions.map((question) => ({
      id: question.externalId || `Q${question.number}`, type: question.type, question: question.question,
      ...(question.type === "mcq" && { options: question.options, correct_answer: question.correctAnswer }),
      ...(question.type === "true_false" && {
        sub_questions: question.subQuestions.map((sub, index) => ({ ...sub, order: index + 1 })),
      }),
      ...((question.type === "short_answer" || question.type === "essay") && { answer_key: question.answerKey }),
      explanation: question.explanation || null, source: question.source || null, image_url: question.imageUrl || null,
      requires_image: question.requiresImage, needs_review: question.needsReview, reviewed: question.reviewed,
      ...(question.reviewReason && { review_reason: question.reviewReason }),
    })),
  };
}
