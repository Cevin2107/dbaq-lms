import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getQuestionProblems, parseQuestionImport, serializeQuestionImport } from "../src/features/admin/question-import/schema";
import { sortQuestionsByType, STANDARD_QUESTION_ORDER } from "../src/features/admin/components/questionOrder";
import { splitTableCells } from "../src/lib/questionTables";
import { prepareQuestions } from "../src/features/admin/question-import/preparePreview";
import { getQuestionImportPrompt } from "../src/features/admin/question-import/prompt";

const common = { id: "Q001", explanation: null, source: null, needs_review: false, requires_image: false };
const simple = { ...common, type: "mcq", question: "Tính \\(\\frac{2}{3}\\)?", options: { A: "1", B: "2", C: "3", D: "4" }, correct_answer: "B" };
const documentFor = (aiQuestions: unknown[]) => JSON.stringify({ schema_version: "dbaq-lms-v1", total_questions: aiQuestions.length, aiQuestions });

for (const isQuiz of [false, true]) {
  const prompt = getQuestionImportPrompt(isQuiz);
  const sample = prompt.split("\n").find((line) => line.startsWith("- Mẫu một câu: "));
  const table = prompt.split("\n").find((line) => line.startsWith("- Ví dụ chuỗi JSON chứa bảng: "));
  assert.ok(sample && table);
  const [sampleQuestion] = parseQuestionImport(sample.slice("- Mẫu một câu: ".length, -1));
  assert.deepEqual(getQuestionProblems(sampleQuestion, isQuiz), []);
  const question = JSON.parse(table.slice("- Ví dụ chuỗi JSON chứa bảng: ".length, -1));
  const [withTable] = parseQuestionImport(documentFor([{ ...simple, question }]));
  assert.deepEqual(getQuestionProblems(withTable, isQuiz), []);
  assert.equal(prompt.includes("- true_false:"), !isQuiz);
  assert.equal(prompt.includes("- short_answer:"), !isQuiz);
  assert.equal(prompt.includes("- essay:"), !isQuiz);
  assert.equal(prompt.includes("Quy tắc riêng của Quiz"), isQuiz);
  if (isQuiz) assert.match(prompt, /không xáo phương án|Không xáo phương án/);
}

const reason = "Cần đồ thị ở trang 3, ngay dưới câu hỏi.";
const [flagged] = parseQuestionImport(documentFor([{ ...simple, requires_image: true, needs_review: true, review_reason: reason }]));
assert.ok(getQuestionProblems(flagged).some(({ message, required }) => !required && message.includes(reason)));
assert.deepEqual(getQuestionProblems({ ...flagged, reviewed: true }).map(({ message }) => message), ["Thiếu hình ảnh"]);
assert.equal(serializeQuestionImport([flagged]).aiQuestions[0].review_reason, reason);
const [withoutReason] = parseQuestionImport(documentFor([{ ...simple, needs_review: true, requires_image: "false" }]));
const warnings = getQuestionProblems(withoutReason).map(({ message }) => message);
assert.ok(warnings.some((message) => message.includes("Cờ cần ảnh")));
assert.ok(warnings.some((message) => message.includes("chưa ghi lý do")));

const single = parseQuestionImport(documentFor([simple]));
assert.equal(single[0].question, simple.question);
assert.deepEqual(getQuestionProblems(single[0]), []);
assert.equal(serializeQuestionImport(single).aiQuestions[0].correct_answer, "B");
assert.throws(() => parseQuestionImport("{"), /sai cú pháp/);
assert.throws(() => parseQuestionImport('{"aiQuestions":[]}'), /1 đến 100/);
assert.throws(() => parseQuestionImport('{"schema_version":"dbaq-lms-v1","total_questions":2,"aiQuestions":[{}]}'), /total_questions/);
assert.throws(() => parseQuestionImport(JSON.stringify({ schema_version: "v2", questions: [simple] })), /schema_version/);
assert.throws(() => parseQuestionImport(JSON.stringify({ total_questions: true, questions: [simple] })), /số nguyên/);

const fenced = (raw: string) => "\x60\x60\x60json\n" + raw + "\n\x60\x60\x60";
assert.equal(parseQuestionImport("Đây là bộ đề:\r\n" + fenced(documentFor([simple])).replace(/\n/g, "\r\n") + "\r\nHết.").length, 1);
const twoBlocks = [fenced(documentFor([simple])), fenced(documentFor([simple]))].join("\n\n");
assert.throws(() => parseQuestionImport(twoBlocks), /nhiều khối JSON/);
assert.throws(() => parseQuestionImport("Lời dẫn\n" + fenced('{\n  questions: []\n}')), /dòng 4/);
const flexible = parseQuestionImport(JSON.stringify({ total_questions: "3", questions: [
  { type: "mcq", content: "Chọn đáp án.", choices: ["1", "2", "3", "4"], correctAnswer: "b", reviewed: true },
  { type: "short_answer", question: "Tính kết quả.", answerKey: 0, table: [["x", "y"], [1, 0], [2, 4]] },
  { type: "true_false", question: "Kiểm tra mệnh đề.", subQuestions: [3, 1, 4, 2].map((order) => ({
    order, content: `Mệnh đề ${order}`, answer_key: order % 2 === 0,
  })) },
] }));
assert.equal(flexible[0].externalId, "Q1");
assert.equal(flexible[0].reviewed, false);
assert.equal(flexible[0].correctAnswer, "B");
assert.equal(flexible[1].answerKey, "0");
assert.match(flexible[1].question, /\| 2 \| 4 \|/);
assert.deepEqual(flexible[2].subQuestions.map(({ content, answerKey }) => [content, answerKey]), [
  ["Mệnh đề 1", "false"], ["Mệnh đề 2", "true"], ["Mệnh đề 3", "false"], ["Mệnh đề 4", "true"],
]);
assert.ok(flexible.every((question) => getQuestionProblems(question).length === 0));
assert.ok(getQuestionProblems(parseQuestionImport(JSON.stringify([{ ...simple, options: ["1", "2", "3", "4", "5"] }]))[0]).length > 0);
assert.ok(getQuestionProblems(parseQuestionImport(JSON.stringify([{ ...simple, requires_image: true, reviewed: true }]))[0])
  .some(({ message }) => message === "Thiếu hình ảnh"));

const mixed = parseQuestionImport("```json\n" + documentFor([
  { ...simple, correct_answer: null, requires_image: true },
  { ...common, type: "true_false", question: "Đánh giá các mệnh đề.", sub_questions: [1, 2, 3, 4].map((order) => ({ order, content: "Mệnh đề " + order, answerKey: order === 1 ? null : "false" })) },
  { ...common, type: "essay", question: "Chứng minh.", answer_key: "Lời giải", needs_review: true },
  { ...common, type: "short_answer", question: "Tính kết quả.", answer_key: "-57,1" },
]) + "\n```");
assert.deepEqual(mixed.map(({ type }) => type), ["mcq", "true_false", "essay", "short_answer"]);
assert.equal(new Set(mixed.map(({ key }) => key)).size, mixed.length);
assert.deepEqual(getQuestionProblems(mixed[0]).map(({ message }) => message), ["Chưa có đáp án", "Thiếu hình ảnh"]);
assert.equal(getQuestionProblems(mixed[1])[0].message, "Chọn Đúng hoặc Sai cho mệnh đề a");
assert.equal(getQuestionProblems(mixed[2])[0].required, false);
assert.deepEqual(getQuestionProblems({ ...mixed[2], reviewed: true }), []);
assert.deepEqual(getQuestionProblems(mixed[3]), []);
assert.equal(getQuestionProblems(mixed[3], true)[0].message, "Quiz chỉ hỗ trợ trắc nghiệm A–D");
assert.ok(getQuestionProblems({ ...mixed[3], answerKey: "\\(\\frac{1}\\)" }).some(({ message }) => message.startsWith("Lỗi LaTeX")));
assert.equal(serializeQuestionImport(mixed).aiQuestions[3].answer_key, "-57,1");

const ready = parseQuestionImport(readFileSync("examples/auto-question-import/de-toan-bang-va-sap-xep.json", "utf8"));
assert.ok(ready.every((question) => getQuestionProblems(question).length === 0));
assert.ok(ready[0].question.includes("| 3 | 6 | 9 |"));
assert.ok(ready[1].question.includes("| 4 | -2 |"));
assert.deepEqual(splitTableCells("| A \\| B | \\(\\lVert-3\\rVert\\) | \\(\\|v\\|\\) |"), ["A | B", "\\(\\lVert-3\\rVert\\)", "\\(\\|v\\|\\)"]);
assert.deepEqual(splitTableCells("| Giá trị | \\(|-5|\\) |"), ["Giá trị", "\\(|-5|\\)"]);
const requiresReview = parseQuestionImport(readFileSync("examples/auto-question-import/de-toan-can-kiem-tra.json", "utf8"));
assert.ok(requiresReview.every((question) => getQuestionProblems(question).length > 0));
assert.match(requiresReview[2].question, /Bảng cần sửa/);
assert.ok(getQuestionProblems(requiresReview[2]).some((problem) => problem.required && problem.message.includes("Bảng chưa đúng")));
const sortable = ready.map((q) => ({ id: q.externalId, type: q.type || "section" } as const));
assert.deepEqual(sortQuestionsByType(sortable, STANDARD_QUESTION_ORDER).map((q) => q.id), ["Q003", "Q005", "Q004", "Q002", "Q001"]);
assert.deepEqual(sortQuestionsByType(sortable, ["essay", "short_answer", "true_false", "mcq"]).map((q) => q.id), ["Q001", "Q002", "Q004", "Q003", "Q005"]);
const section = { id: "heading", type: "section" } as const;
assert.deepEqual(sortQuestionsByType([sortable[0], section, ...sortable.slice(1)], STANDARD_QUESTION_ORDER).map((q) => q.id),
  ["Q001", "heading", "Q003", "Q005", "Q004", "Q002"]);

const batch = Array.from({ length: 100 }, (_, index) => ({ ...simple, id: `Q${index + 1}` }));
const quizJson = { raw: documentFor(batch), quiz: true, format: "json", answerKey: "", limit: "" } as const;
const quizQuestions = prepareQuestions(quizJson);
assert.equal(quizQuestions.length, 100);
assert.ok(quizQuestions.every((question) => getQuestionProblems(question, true).length === 0));
assert.throws(() => prepareQuestions({ ...quizJson, raw: documentFor([...batch, simple]) }), /1 đến 100/);
const quizText = {
  raw: "Câu 1. Hai cộng hai?\nA. 1\nB. 4\nC. 5\nD. 6\nCâu 2. Hai nhân ba?\nA. 6\nB. 1\nC. 3\nD. 5\nĐáp án: A",
  quiz: true, format: "text", answerKey: "", limit: "",
} as const;
assert.deepEqual(prepareQuestions(quizText).map((question) => question.correctAnswer), ["", "A"]);
assert.deepEqual(prepareQuestions({ ...quizText, answerKey: "1. B\n2. A" }).map((question) => question.correctAnswer), ["B", "A"]);
assert.equal(prepareQuestions({ ...quizText, limit: "1" }).length, 1);
assert.throws(() => prepareQuestions({ ...quizText, answerKey: "1. B" }), /tránh lệch đáp án/);
console.log("PASS kiểm tra schema, thứ tự, bốn loại câu hỏi, đáp án null, ảnh, LaTeX và JSON bọc Markdown.");
