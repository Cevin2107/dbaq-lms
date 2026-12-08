import React, { memo } from "react";
import {
  CheckCircle2,
  AlertCircle,
  FileCheck,
  XCircle,
  BookOpen,
  Lightbulb,
  HelpCircle,
  Zap,
} from "lucide-react";
import { MathText } from "@/components/MathText";

const ReviewMath = memo(MathText);

export interface ReviewQuestion {
  questionId: string;
  order: number;
  type: string;
  content: string;
  choices?: string[] | string;
  answerKey?: string;
  correctAnswer?: string;
  points: number;
  imageUrl?: string;
  studentAnswer: string | null;
  studentImageUrl?: string;
  isCorrect: boolean | null;
  pointsAwarded?: number;
  regradeSubAnswers?: Record<string, boolean>;
  subQuestions?: Array<{
    id: string;
    content: string;
    answerKey?: string;
    answer_key?: string;
  }>;
}

interface StudentAnswerReviewListProps {
  questions: ReviewQuestion[];
  isSubmitted: boolean;
  regradingMode?: boolean;
  regradeAnswers?: Map<string, { isCorrect?: boolean; pointsAwarded: number; subAnswers?: Record<string, boolean> }>;
  onToggleAnswerCorrectness?: (questionId: string, points: number) => void;
  onSetAnswerPoints?: (questionId: string, pointsAwarded: number, totalPoints: number) => void;
  onSetSubQuestionAnswer?: (questionId: string, subQuestionIndex: number, isCorrect: boolean, totalPoints: number, totalSubQuestions: number) => void;
}

function normalizeToIndex(value: unknown) {
  if (value == null) return -1;
  const normalized = String(value).trim().toUpperCase();
  if (!normalized) return -1;
  const first = normalized[0];
  if (first >= "A" && first <= "Z") return first.charCodeAt(0) - 65;
  const asNumber = Number(normalized);
  return Number.isFinite(asNumber) && asNumber > 0 ? Math.floor(asNumber - 1) : -1;
}

function sanitizeQuestionContent(content: string) {
  return content.replace(/\s*}\s*$/, "").trim();
}

function toMathRenderableText(content: string) {
  return content
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .trim();
}

function getQuestionTypeLabel(type: string): { label: string; colorClass: string } {
  switch (type) {
    case "mcq":
      return { label: "Trắc nghiệm", colorClass: "bg-blue-50 text-blue-600 border-blue-200" };
    case "true_false":
      return { label: "Đúng/Sai", colorClass: "bg-indigo-50 text-indigo-600 border-indigo-200" };
    case "short_answer":
      return { label: "Trả lời ngắn", colorClass: "bg-purple-50 text-purple-600 border-purple-200" };
    case "essay":
      return { label: "Tự luận", colorClass: "bg-violet-50 text-violet-600 border-violet-200" };
    default:
      return { label: type === "short_answer" ? "Trả lời ngắn" : type, colorClass: "bg-slate-50 text-slate-600 border-slate-200" };
  }
}

const formatScore = (num: number | undefined | null) => {
  if (num == null) return "0";
  return parseFloat(num.toFixed(2)).toString().replace(".", ",");
};

function getScoreBadge(isCorrect: boolean | null, pointsAwarded: number | undefined, totalPoints: number) {
  const displayAwarded = formatScore(pointsAwarded);
  const displayTotal = formatScore(totalPoints);
  if (isCorrect === true) {
    return {
      bg: "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300",
      icon: CheckCircle2,
      shortStatus: "Đúng",
      scoreText: `${pointsAwarded !== undefined ? displayAwarded : displayTotal}/${displayTotal}đ`,
    };
  }
  if (isCorrect === false) {
    return {
      bg: "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-300",
      icon: XCircle,
      shortStatus: "Sai",
      scoreText: `${displayAwarded}/${displayTotal}đ`,
    };
  }
  return {
    bg: "bg-slate-50 border-slate-200 text-slate-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400",
    icon: HelpCircle,
    shortStatus: "Chưa chấm",
    scoreText: `0/${displayTotal}đ`,
  };
}

export function getStudentSubChoice(
  studentAnswer: string | null | undefined,
  sq: { id?: string | number; order?: number } | undefined,
  index: number
): "true" | "false" | null {
  if (!studentAnswer) return null;
  let parsed: Record<string, unknown> | null = null;
  if (typeof studentAnswer === "object") {
    parsed = studentAnswer as Record<string, unknown>;
  } else {
    try {
      parsed = JSON.parse(studentAnswer);
    } catch {
      return null;
    }
  }
  if (!parsed) return null;

  const normalizeVal = (val: unknown): "true" | "false" | null => {
    if (val === true || val === "true" || val === "T" || val === "Đúng" || val === "dung" || val === 1 || val === "1") return "true";
    if (val === false || val === "false" || val === "F" || val === "Sai" || val === "sai" || val === 0 || val === "0") return "false";
    return null;
  };

  // Case 1: Array of answers [ "true", "false", ... ]
  if (Array.isArray(parsed)) {
    if (index >= 0 && index < parsed.length) {
      const res = normalizeVal(parsed[index]);
      if (res !== null) return res;
    }
    return null;
  }

  if (typeof parsed !== "object") return null;

  // Case 2: Exact sq.id match (e.g. UUID or specific string ID)
  if (sq?.id !== undefined && sq?.id !== null) {
    const rawId = String(sq.id);
    if (rawId in parsed) {
      const res = normalizeVal(parsed[rawId]);
      if (res !== null) return res;
    }
  }

  // Case 3: Letter match ('a', 'b', 'c', 'd' or 'A', 'B', 'C', 'D')
  const lowerLetter = String.fromCharCode(97 + index);
  const upperLetter = String.fromCharCode(65 + index);
  if (lowerLetter in parsed) {
    const res = normalizeVal(parsed[lowerLetter]);
    if (res !== null) return res;
  }
  if (upperLetter in parsed) {
    const res = normalizeVal(parsed[upperLetter]);
    if (res !== null) return res;
  }

  // Case 4: Numeric / order keys detection
  const keys = Object.keys(parsed);
  const hasZero = keys.includes("0");
  const hasOne = keys.includes("1");

  if (hasZero) {
    // 0-based indexed: 0, 1, 2, 3
    const keyStr = String(index);
    if (keyStr in parsed) {
      const res = normalizeVal(parsed[keyStr]);
      if (res !== null) return res;
    }
  } else if (hasOne) {
    // 1-based indexed: 1, 2, 3, 4
    const orderKey = String(sq?.order ?? (index + 1));
    if (orderKey in parsed) {
      const res = normalizeVal(parsed[orderKey]);
      if (res !== null) return res;
    }
  } else if (sq?.order !== undefined && sq?.order !== null) {
    const orderKey = String(sq.order);
    if (orderKey in parsed) {
      const res = normalizeVal(parsed[orderKey]);
      if (res !== null) return res;
    }
  }

  // Fallback: Check index or order if not already checked
  if (String(index) in parsed) {
    const res = normalizeVal(parsed[String(index)]);
    if (res !== null) return res;
  }
  if (String(index + 1) in parsed) {
    const res = normalizeVal(parsed[String(index + 1)]);
    if (res !== null) return res;
  }

  return null;
}

export function getSubAnswerKey(
  sq?: { answerKey?: string | boolean; answer_key?: string | boolean } | null
): "true" | "false" | null {
  if (!sq) return null;
  const rawKey = sq.answerKey ?? sq.answer_key;
  if (rawKey === true || rawKey === "true" || rawKey === "T" || rawKey === "Đúng" || rawKey === "dung") return "true";
  if (rawKey === false || rawKey === "false" || rawKey === "F" || rawKey === "Sai" || rawKey === "sai") return "false";
  return null;
}

export function StudentAnswerReviewList({
  questions,
  isSubmitted,
  regradingMode = false,
  regradeAnswers = new Map(),
  onToggleAnswerCorrectness,
  onSetAnswerPoints,
  onSetSubQuestionAnswer,
}: StudentAnswerReviewListProps) {
  let actualQuestionNumber = 0;

  return (
    <div className="space-y-3 sm:space-y-4">
      {questions && questions.length > 0 ? (
        questions.map((q) => {
          // ===== SECTION TYPE =====
          if (q.type === "section") {
            return (
              <div
                key={q.questionId}
                className="group relative overflow-hidden rounded-[2rem] bg-white dark:bg-[#1d1d1f] border border-black/5 dark:border-white/5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300"
              >
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#0066cc] to-cyan-400" />
                <div className="absolute inset-0 bg-gradient-to-br from-sky-50/40 via-transparent to-blue-50/40 dark:from-sky-900/10 dark:to-blue-900/10 pointer-events-none" />

                <div className="relative p-4 sm:p-5">
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex items-center gap-2">
                      <div className="flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-gradient-to-br from-[#0066cc] to-cyan-500 text-white shadow-lg shadow-blue-500/20">
                        <BookOpen className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] sm:text-[13px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                            Đoạn văn / Ghi chú
                          </span>
                          <span className="text-xs text-slate-400">•</span>
                          <span className="text-xs sm:text-[14px] font-bold text-slate-600 dark:text-slate-300">
                            {formatScore(q.points)}đ
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 border border-sky-200 text-sky-600">
                        <Lightbulb className="h-3 w-3" />
                        <span>Thông tin</span>
                      </div>
                    </div>
                  </div>

                  {q.imageUrl && (
                    <div className="mb-3 rounded-2xl overflow-hidden border border-slate-200/50 shadow-sm">
                      <img
                        src={q.imageUrl}
                        alt="Hình minh họa câu hỏi"
                        loading="lazy"
                        decoding="async"
                        className="max-h-48 w-full object-contain bg-slate-50 dark:bg-slate-900/50"
                      />
                    </div>
                  )}

                  <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-3 min-w-0 max-w-full break-words [overflow-wrap:anywhere] [word-break:break-word] [&_.katex]:max-w-full [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto">
                    <ReviewMath text={q.content || ""} />
                  </div>
                </div>
              </div>
            );
          }

          // ===== REGULAR QUESTION =====
          const hasAnswer = (() => {
            if (q.type === "essay" && q.studentImageUrl) return true;
            if (q.studentAnswer === undefined || q.studentAnswer === null || q.studentAnswer === "") return false;
            if (q.type === "true_false") {
              try {
                const parsed = typeof q.studentAnswer === "string" ? JSON.parse(q.studentAnswer) : q.studentAnswer;
                return Boolean(parsed && typeof parsed === "object" && Object.keys(parsed).length > 0);
              } catch {
                return false;
              }
            }
            return true;
          })();
          const regradeAnswer = regradeAnswers.get(q.questionId);
          const displayIsCorrect = regradingMode
            ? regradeAnswer?.isCorrect ?? (q.isCorrect ?? false)
            : q.isCorrect ?? false;
          const displayPointsAwarded = regradingMode
            ? regradeAnswer?.pointsAwarded ?? (q.pointsAwarded ?? 0)
            : q.pointsAwarded ?? 0;
          const displayContent = toMathRenderableText(sanitizeQuestionContent(q.content || ""));
          actualQuestionNumber += 1;
          const questionNumber = actualQuestionNumber;

          const typeInfo = getQuestionTypeLabel(q.type);

          // Check if true_false is all correct or partial
          const tfStats = !isSubmitted && q.type === "true_false" ? (() => {
            const total = q.subQuestions?.length || 0;
            if (total === 0) return { total: 0, done: 0, correct: 0, allCorrect: false, allWrong: false };
            let done = 0;
            let correct = 0;
            for (let i = 0; i < total; i++) {
              const sq = q.subQuestions![i];
              const stu = getStudentSubChoice(q.studentAnswer, sq, i);
              const key = getSubAnswerKey(sq);
              if (stu !== null) {
                done++;
                if (key !== null && stu === key) correct++;
              }
            }
            return {
              total,
              done,
              correct,
              allCorrect: done === total && correct === total,
              allWrong: done === total && correct === 0,
            };
          })() : null;

          // Determine top bar color
          const topBarColor = hasAnswer
            ? isSubmitted
              ? displayIsCorrect
                ? "bg-gradient-to-r from-emerald-400 to-emerald-500"
                : "bg-gradient-to-r from-rose-400 to-rose-500"
              : q.type === "mcq" || q.type === "short_answer"
              ? q.isCorrect === true
                ? "bg-gradient-to-r from-emerald-400 to-emerald-500"
                : q.isCorrect === false
                ? "bg-gradient-to-r from-rose-400 to-rose-500"
                : "bg-gradient-to-r from-[#0066cc] to-blue-400"
              : tfStats?.allCorrect
              ? "bg-gradient-to-r from-emerald-400 to-emerald-500"
              : tfStats?.allWrong
              ? "bg-gradient-to-r from-rose-400 to-rose-500"
              : "bg-gradient-to-r from-[#0066cc] to-blue-400"
            : "bg-gradient-to-r from-slate-300 to-slate-400 dark:from-slate-700 dark:to-slate-600";

          // Question number circle color
          const numberCircleColor = hasAnswer
            ? isSubmitted
              ? displayIsCorrect
                ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-emerald-500/30"
                : "bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-rose-500/30"
              : q.type === "mcq" || q.type === "short_answer"
              ? q.isCorrect === true
                ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-emerald-500/30"
                : q.isCorrect === false
                ? "bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-rose-500/30"
                : "bg-gradient-to-br from-[#0066cc] to-blue-500 text-white shadow-blue-500/20"
              : tfStats?.allCorrect
              ? "bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-emerald-500/30"
              : tfStats?.allWrong
              ? "bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-rose-500/30"
              : "bg-gradient-to-br from-[#0066cc] to-blue-500 text-white shadow-blue-500/20"
            : "bg-slate-300 dark:bg-slate-600 text-white shadow-slate-400/30";

          const scoreBadge = getScoreBadge(displayIsCorrect, displayPointsAwarded, q.points);

          return (
            <div
              key={q.questionId}
              className="group relative overflow-hidden rounded-[1.5rem] sm:rounded-[2rem] bg-white dark:bg-[#1d1d1f] border border-black/5 dark:border-white/5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:shadow-lg transition-all duration-300"
            >
              <div className={`absolute top-0 left-0 right-0 h-1 ${topBarColor}`} />

              <div className="relative p-3.5 sm:p-5">
                {/* Header: Question number + Type + Score */}
                <div className="flex flex-wrap sm:flex-nowrap justify-between items-center gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <div
                      className={`flex items-center justify-center h-7 w-7 sm:h-8 sm:w-8 rounded-xl font-bold text-xs sm:text-sm shadow-md ${numberCircleColor}`}
                    >
                      {questionNumber}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[11px] sm:text-xs font-semibold px-2 py-0.5 rounded-full border ${typeInfo.colorClass}`}
                      >
                        {typeInfo.label}
                      </span>
                      <span className="text-xs text-slate-400">•</span>
                      <span className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300">
                        {formatScore(q.points)}đ
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto sm:ml-0">
                    {isSubmitted && hasAnswer && (
                      <>
                        {regradingMode && onToggleAnswerCorrectness ? (
                          <button
                            onClick={() => onToggleAnswerCorrectness(q.questionId, q.points)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shadow-sm transition-all duration-200 ${
                              displayIsCorrect
                                ? "bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                                : "bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                            }`}
                          >
                            {displayIsCorrect ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5" />
                            )}
                            <span>
                              <span className="hidden sm:inline">{displayIsCorrect ? "Đúng · " : "Sai · "}</span>
                              {formatScore(displayPointsAwarded)}/{formatScore(q.points)}đ
                            </span>
                          </button>
                        ) : (
                          <div
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shadow-sm ${scoreBadge.bg}`}
                          >
                            <scoreBadge.icon className="h-3.5 w-3.5" />
                            <span>
                              <span className="hidden sm:inline">{scoreBadge.shortStatus} · </span>
                              {scoreBadge.scoreText}
                            </span>
                          </div>
                        )}
                      </>
                    )}

                    {!isSubmitted && (q.type === "mcq" || q.type === "short_answer") && q.studentAnswer && (
                      q.isCorrect === true ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 shadow-sm">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Đúng (tạm)</span>
                        </div>
                      ) : q.isCorrect === false ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 shadow-sm">
                          <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                          <span>Sai (tạm)</span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 shadow-sm">
                          <Zap className="h-3.5 w-3.5 text-blue-500" />
                          <span>Đã làm (tạm)</span>
                        </div>
                      )
                    )}

                    {!isSubmitted && q.type === "true_false" && hasAnswer && (() => {
                      if (!tfStats) return null;
                      const { total, done, correct, allCorrect, allWrong } = tfStats;
                      if (allCorrect) {
                        return (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 shadow-sm">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Đúng tất cả {total}/{total} ý (tạm)</span>
                          </div>
                        );
                      }
                      if (allWrong) {
                        return (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 shadow-sm">
                            <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                            <span>Sai cả {total} ý (tạm)</span>
                          </div>
                        );
                      }
                      if (done === total) {
                        return (
                          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800/40 text-blue-700 dark:text-blue-300 shadow-sm">
                            <Zap className="h-3.5 w-3.5 text-blue-500" />
                            <span>{correct}/{total} ý đúng (tạm)</span>
                          </div>
                        );
                      }
                      return (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800/40 text-blue-700 dark:text-blue-300 shadow-sm">
                          <Zap className="h-3.5 w-3.5 text-blue-500" />
                          <span>
                            Đã chọn {done}/{total} ý
                            {done > 0 ? ` (${correct} đúng tạm)` : ""}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Question image */}
                {q.imageUrl && (
                  <div className="mb-3 rounded-2xl overflow-hidden border border-slate-200/50 dark:border-slate-700/50 shadow-sm">
                    <img
                      src={q.imageUrl}
                      alt="Hình minh họa câu hỏi"
                      loading="lazy"
                      decoding="async"
                      className="max-h-48 w-full object-contain bg-slate-50 dark:bg-slate-900/50"
                    />
                  </div>
                )}

                {/* Question content */}
                <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-3 min-w-0 max-w-full break-words [overflow-wrap:anywhere] [word-break:break-word] [&_.katex]:max-w-full [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto">
                  <ReviewMath text={displayContent} />
                </div>

                {/* ===== MCQ TYPE ===== */}
                {q.type === "mcq" ? (
                  <div className="space-y-2.5">
                    {(() => {
                      const parsedChoices = Array.isArray(q.choices)
                        ? q.choices
                        : (() => {
                            if (typeof q.choices !== "string") return [];
                            try {
                              const parsed = JSON.parse(q.choices);
                              return Array.isArray(parsed) ? parsed : [];
                            } catch {
                              return [];
                            }
                          })();

                      const selectedIndex = normalizeToIndex(q.studentAnswer);
                      const keyIndex = normalizeToIndex(q.correctAnswer || q.answerKey);
                      const maxIndex = Math.max(parsedChoices.length - 1, selectedIndex, keyIndex, 3);
                      const optionIndexes = Array.from({ length: maxIndex + 1 }, (_, i) => i);
                      const selectedLabel = selectedIndex >= 0 ? String.fromCharCode(65 + selectedIndex) : "-";
                      const keyLabel = keyIndex >= 0 ? String.fromCharCode(65 + keyIndex) : "-";

                      return (
                        <>
                          {/* Student answer vs Key */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                            <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/80 dark:bg-blue-900/20 dark:border-blue-800/30 px-3 py-2.5">
                              <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                                <FileCheck className="h-3 w-3 inline mr-1" />
                                Lựa chọn HS
                              </span>
                              <span className="inline-flex items-center rounded-full border border-blue-300 dark:border-blue-700 bg-blue-100 dark:bg-blue-900/40 px-2.5 py-1 text-xs font-bold text-blue-800 dark:text-blue-300">
                                {selectedLabel}
                              </span>
                            </div>
                            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 dark:bg-emerald-900/20 dark:border-emerald-800/30 px-3 py-2.5">
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3 inline mr-1" />
                                Đáp án đúng
                              </span>
                              <span className="inline-flex items-center rounded-full border border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-900/40 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                {keyLabel}
                              </span>
                            </div>
                          </div>

                          {/* Options list */}
                          <div className="space-y-2">
                            {optionIndexes.map((i) => {
                              const optionLabel = String.fromCharCode(65 + i);
                              const isSelected = i === selectedIndex;
                              const isKey = i === keyIndex;
                              const content =
                                typeof parsedChoices[i] === "string"
                                  ? toMathRenderableText(parsedChoices[i])
                                  : "";

                              return (
                                <div
                                  key={i}
                                  className={`rounded-xl border px-3 py-2.5 text-sm transition-all duration-200 ${
                                    isSelected && isKey
                                      ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-700 shadow-sm"
                                      : isSelected && keyIndex !== -1
                                      ? "border-rose-400 bg-rose-50/80 dark:bg-rose-950/30 dark:border-rose-700 shadow-sm"
                                      : isSelected
                                      ? "border-blue-400 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-700 shadow-sm"
                                      : isKey
                                      ? "border-emerald-300 bg-emerald-50/70 dark:bg-emerald-900/10 dark:border-emerald-700/50"
                                      : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 hover:bg-slate-100 dark:hover:bg-slate-800/50"
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2.5">
                                    <div className="min-w-0 flex-1 max-w-full flex items-start gap-2.5 overflow-hidden">
                                      <span
                                        className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-all ${
                                          isSelected && isKey
                                            ? "bg-emerald-600 text-white shadow-sm"
                                            : isSelected && keyIndex !== -1
                                            ? "bg-rose-600 text-white shadow-sm"
                                            : isSelected
                                            ? "bg-blue-600 text-white shadow-sm"
                                            : isKey
                                            ? "bg-emerald-200 dark:bg-emerald-700 text-emerald-700 dark:text-emerald-200"
                                            : "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
                                        }`}
                                      >
                                        {optionLabel}
                                      </span>
                                      <div className="flex-1 min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-slate-700 dark:text-slate-300 [&_.katex]:max-w-full [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto">
                                        {content ? (
                                          <ReviewMath text={content} />
                                        ) : (
                                          <span className="italic opacity-60">(Không có nội dung)</span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="shrink-0 flex flex-row flex-wrap sm:flex-nowrap items-center justify-end gap-1 sm:gap-1.5">
                                      {isSelected && (
                                        <span className={`rounded-full border px-2 py-0.5 text-[10px] sm:text-[11px] font-bold whitespace-nowrap shadow-sm ${
                                          isKey
                                            ? "border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300"
                                            : keyIndex !== -1
                                            ? "border-rose-300 dark:border-rose-700 bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-300"
                                            : "border-blue-300 dark:border-blue-700 bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300"
                                        }`}>
                                          HS chọn {isKey ? "• ✓" : keyIndex !== -1 ? "• ✗" : ""}
                                        </span>
                                      )}
                                      {isKey && !isSelected && (
                                        <span className="rounded-full border border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap shadow-sm">
                                          Đáp án đúng
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}

                    {/* Regrade controls for MCQ */}
                    {regradingMode && onSetAnswerPoints && (
                      <div className="mt-4 p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-violet-50 to-indigo-50 dark:from-violet-900/20 dark:to-indigo-900/20 border border-violet-200/50 dark:border-violet-800/30">
                        <p className="text-xs font-semibold text-violet-700 dark:text-violet-300 uppercase tracking-wider mb-3">
                          Chấm lại câu trắc nghiệm
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => onSetAnswerPoints(q.questionId, q.points, q.points)}
                            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                              regradeAnswer?.pointsAwarded === q.points
                                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md shadow-emerald-500/30"
                                : "bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-900/20"
                            }`}
                          >
                            ✓ Đúng ({q.points}đ)
                          </button>
                          <button
                            onClick={() => onSetAnswerPoints(q.questionId, 0, q.points)}
                            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                              regradeAnswer?.pointsAwarded === 0
                                ? "bg-gradient-to-r from-rose-500 to-red-500 text-white shadow-md shadow-rose-500/30"
                                : "bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20"
                            }`}
                          >
                            ✗ Sai (0đ)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : q.type === "true_false" ? (
                  /* ===== TRUE/FALSE TYPE ===== */
                  <div className="space-y-3 mt-3">
                    {/* Header thông tin so sánh nhanh */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-1">
                      <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/80 dark:bg-blue-900/20 dark:border-blue-800/30 px-3 py-2">
                        <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                          <FileCheck className="h-3.5 w-3.5 inline mr-1 text-blue-600 dark:text-blue-400" />
                          Tiến độ làm bài
                        </span>
                        <span className="inline-flex items-center rounded-full border border-blue-300 dark:border-blue-700 bg-blue-100 dark:bg-blue-900/40 px-2.5 py-0.5 text-xs font-bold text-blue-800 dark:text-blue-300">
                          {(() => {
                            const total = q.subQuestions?.length || 0;
                            const done = q.subQuestions?.filter((sq, i) => getStudentSubChoice(q.studentAnswer, sq, i) !== null).length || 0;
                            return `${done}/${total} ý`;
                          })()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/80 dark:bg-indigo-900/20 dark:border-indigo-800/30 px-3 py-2">
                        <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                          <CheckCircle2 className="h-3.5 w-3.5 inline mr-1 text-indigo-600 dark:text-indigo-400" />
                          Hình thức
                        </span>
                        <span className="inline-flex items-center rounded-full border border-indigo-300 dark:border-indigo-700 bg-indigo-100 dark:bg-indigo-900/40 px-2.5 py-0.5 text-xs font-bold text-indigo-800 dark:text-indigo-300">
                          Chọn Đúng hoặc Sai từng mệnh đề
                        </span>
                      </div>
                    </div>

                    {q.subQuestions?.map((sq, i) => {
                      const studentChoice = getStudentSubChoice(q.studentAnswer, sq, i);
                      const isStuTrue = studentChoice === "true";
                      const isStuFalse = studentChoice === "false";
                      const hasAnsweredSub = studentChoice !== null;

                      const keyChoice = getSubAnswerKey(sq);
                      const isKeyTrue = keyChoice === "true";
                      const isKeyFalse = keyChoice === "false";

                      const manualGrade = q.regradeSubAnswers?.[i];
                      const isSubEvaluated = manualGrade !== undefined || (hasAnsweredSub && keyChoice !== null);
                      const isCorrectSub = manualGrade ?? (isSubEvaluated && studentChoice === keyChoice);
                      const isIncorrectSub = isSubEvaluated && !isCorrectSub;

                      return (
                        <div
                          key={sq.id || i}
                          className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-800/50 border border-slate-200/50 dark:border-slate-700/50 shadow-sm hover:shadow-md transition-all"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div className="space-y-2 flex-1 min-w-0">
                              <div className="flex items-start gap-2.5 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                                <span className="flex-shrink-0 flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 font-bold text-xs">
                                  {String.fromCharCode(97 + i)}
                                </span>
                                <span className="break-words pt-0.5">
                                  <ReviewMath text={toMathRenderableText(sq.content || "")} />
                                </span>
                              </div>

                              {/* Badges thông tin */}
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {/* Lựa chọn của HS */}
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                    hasAnsweredSub
                                      ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-900/30 dark:border-blue-700 dark:text-blue-300"
                                      : "bg-slate-100 border-slate-200 text-slate-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400"
                                  }`}
                                >
                                  <FileCheck className="h-3 w-3" />
                                  HS chọn: <strong className="font-bold">{isStuTrue ? "Đúng" : isStuFalse ? "Sai" : "Chưa chọn"}</strong>
                                </span>

                                {/* Đáp án chuẩn */}
                                <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/80 dark:bg-indigo-900/20 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                                  <CheckCircle2 className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                                  Đáp án: <strong className="font-bold">{isKeyTrue ? "Đúng" : isKeyFalse ? "Sai" : "Chưa rõ"}</strong>
                                </span>

                                {/* Đánh giá kết quả (nếu học sinh đã chọn) */}
                                {isSubEvaluated && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                      isCorrectSub
                                        ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 shadow-sm"
                                        : "bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300 shadow-sm"
                                    }`}
                                  >
                                    {isCorrectSub ? (
                                      <>
                                        <CheckCircle2 className="h-3 w-3" />
                                        {isSubmitted ? "Đúng" : "Đúng (tạm)"}
                                      </>
                                    ) : (
                                      <>
                                        <XCircle className="h-3 w-3" />
                                        {isSubmitted ? "Sai" : "Sai (tạm)"}
                                      </>
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Cột hiển thị lựa chọn Đúng / Sai trực quan */}
                            <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                              {regradingMode && onSetSubQuestionAnswer ? (
                                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                                  <button
                                    onClick={() =>
                                      onSetSubQuestionAnswer(
                                        q.questionId,
                                        i,
                                        true,
                                        q.points,
                                        q.subQuestions?.length || 0
                                      )
                                    }
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all duration-200 ${
                                      regradeAnswer?.subAnswers?.[i.toString()] === true
                                        ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30"
                                        : "text-slate-600 dark:text-slate-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:text-emerald-700 dark:hover:text-emerald-300"
                                    }`}
                                  >
                                    ✓ Chấm Đúng
                                  </button>
                                  <button
                                    onClick={() =>
                                      onSetSubQuestionAnswer(
                                        q.questionId,
                                        i,
                                        false,
                                        q.points,
                                        q.subQuestions?.length || 0
                                      )
                                    }
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all duration-200 ${
                                      regradeAnswer?.subAnswers?.[i.toString()] === false
                                        ? "bg-rose-600 text-white shadow-md shadow-rose-600/30"
                                        : "text-slate-600 dark:text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-700 dark:hover:text-rose-300"
                                    }`}
                                  >
                                    ✗ Chấm Sai
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2">
                                  {/* Nút / Thẻ hiển thị ĐÚNG */}
                                  <div
                                    className={`relative flex items-center justify-center min-w-[76px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-200 border ${
                                      isStuTrue && isKeyTrue
                                        ? "bg-emerald-500 text-white border-emerald-600 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/50"
                                        : isStuTrue && keyChoice !== null && !isKeyTrue
                                        ? "bg-rose-500 text-white border-rose-600 shadow-md shadow-rose-500/25 ring-2 ring-rose-400/50"
                                        : !isStuTrue && isKeyTrue
                                        ? "bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-2 border-dashed border-emerald-400 dark:border-emerald-600"
                                        : isStuTrue
                                        ? "bg-[#0066cc] text-white border-[#0066cc] shadow-md shadow-blue-500/25"
                                        : "bg-slate-50 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700/60"
                                    }`}
                                  >
                                    <span>Đúng</span>
                                    {isStuTrue && isKeyTrue && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-blue-600 text-white border border-white shadow-sm whitespace-nowrap">
                                        HS chọn • ✓
                                      </span>
                                    )}
                                    {isStuTrue && keyChoice !== null && !isKeyTrue && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-rose-700 text-white border border-white shadow-sm whitespace-nowrap">
                                        HS chọn • ✗
                                      </span>
                                    )}
                                    {!isStuTrue && isKeyTrue && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-emerald-600 text-white border border-white shadow-sm whitespace-nowrap">
                                        Đáp án
                                      </span>
                                    )}
                                    {isStuTrue && keyChoice === null && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-blue-600 text-white border border-white shadow-sm whitespace-nowrap">
                                        HS chọn
                                      </span>
                                    )}
                                  </div>

                                  {/* Nút / Thẻ hiển thị SAI */}
                                  <div
                                    className={`relative flex items-center justify-center min-w-[76px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all duration-200 border ${
                                      isStuFalse && isKeyFalse
                                        ? "bg-emerald-500 text-white border-emerald-600 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/50"
                                        : isStuFalse && keyChoice !== null && !isKeyFalse
                                        ? "bg-rose-500 text-white border-rose-600 shadow-md shadow-rose-500/25 ring-2 ring-rose-400/50"
                                        : !isStuFalse && isKeyFalse
                                        ? "bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-2 border-dashed border-emerald-400 dark:border-emerald-600"
                                        : isStuFalse
                                        ? "bg-[#0066cc] text-white border-[#0066cc] shadow-md shadow-blue-500/25"
                                        : "bg-slate-50 dark:bg-slate-800/40 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700/60"
                                    }`}
                                  >
                                    <span>Sai</span>
                                    {isStuFalse && isKeyFalse && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-blue-600 text-white border border-white shadow-sm whitespace-nowrap">
                                        HS chọn • ✓
                                      </span>
                                    )}
                                    {isStuFalse && keyChoice !== null && !isKeyFalse && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-rose-700 text-white border border-white shadow-sm whitespace-nowrap">
                                        HS chọn • ✗
                                      </span>
                                    )}
                                    {!isStuFalse && isKeyFalse && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-emerald-600 text-white border border-white shadow-sm whitespace-nowrap">
                                        Đáp án
                                      </span>
                                    )}
                                    {isStuFalse && keyChoice === null && (
                                      <span className="absolute -top-2.5 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-extrabold bg-blue-600 text-white border border-white shadow-sm whitespace-nowrap">
                                        HS chọn
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : q.type === "short_answer" ? (
                  /* ===== SHORT ANSWER TYPE ===== */
                  <div className="space-y-2 mt-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className={`flex items-center justify-between rounded-xl border px-3 py-2.5 ${
                        hasAnswer
                          ? q.isCorrect === true
                            ? "border-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/30 dark:border-emerald-800/40"
                            : q.isCorrect === false
                            ? "border-rose-300 bg-rose-50/80 dark:bg-rose-950/30 dark:border-rose-800/40"
                            : "border-blue-200 bg-blue-50/80 dark:bg-blue-900/20 dark:border-blue-800/30"
                          : "border-slate-200 bg-slate-50 dark:bg-slate-800/40 dark:border-slate-700/50"
                      }`}>
                        <span className={`text-xs font-semibold shrink-0 mr-2 ${
                          hasAnswer
                            ? q.isCorrect === true
                              ? "text-emerald-700 dark:text-emerald-300"
                              : q.isCorrect === false
                              ? "text-rose-700 dark:text-rose-300"
                              : "text-blue-700 dark:text-blue-300"
                            : "text-slate-500"
                        }`}>
                          <FileCheck className="h-3.5 w-3.5 inline mr-1" />
                          Lựa chọn HS:
                        </span>
                        <span className={`text-xs font-bold break-words text-right ${
                          hasAnswer
                            ? q.isCorrect === true
                              ? "text-emerald-900 dark:text-emerald-100"
                              : q.isCorrect === false
                              ? "text-rose-900 dark:text-rose-100"
                              : "text-blue-900 dark:text-blue-100"
                            : "text-slate-400 font-normal"
                        }`}>
                          {hasAnswer ? (
                            <ReviewMath text={toMathRenderableText(q.studentAnswer || "")} />
                          ) : (
                            <em className="text-slate-400 font-normal">Chưa trả lời</em>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 dark:bg-emerald-900/20 dark:border-emerald-800/30 px-3 py-2.5">
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 mr-2">
                          <CheckCircle2 className="h-3.5 w-3.5 inline mr-1" />
                          Đáp án đúng:
                        </span>
                        <span className="text-xs font-bold text-emerald-900 dark:text-emerald-100 break-words text-right">
                          {q.correctAnswer || q.answerKey ? (
                            <ReviewMath text={toMathRenderableText(q.correctAnswer || q.answerKey || "")} />
                          ) : (
                            <em className="text-slate-400 font-normal">Chưa có</em>
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Regrade controls for short_answer */}
                    {regradingMode && onSetAnswerPoints && (
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/50 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Chấm lại:
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => onSetAnswerPoints(q.questionId, q.points, q.points)}
                            className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                              regradeAnswer?.pointsAwarded === q.points
                                ? "bg-emerald-600 text-white shadow-sm"
                                : "bg-white dark:bg-slate-800 border border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            ✓ Đúng ({q.points}đ)
                          </button>
                          <button
                            onClick={() => onSetAnswerPoints(q.questionId, 0, q.points)}
                            className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${
                              regradeAnswer?.pointsAwarded === 0
                                ? "bg-rose-600 text-white shadow-sm"
                                : "bg-white dark:bg-slate-800 border border-rose-300 text-rose-700 hover:bg-rose-50"
                            }`}
                          >
                            ✗ Sai (0đ)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : q.type === "essay" && (q.studentAnswer || q.studentImageUrl) ? (
                  /* ===== ESSAY TYPE ===== */
                  <div className="mt-3 space-y-2.5">
                    <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 dark:from-indigo-900/20 dark:to-violet-900/20 border border-indigo-200/50 dark:border-indigo-800/30">
                      <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                        <FileCheck className="h-3.5 w-3.5" />
                        Câu trả lời của học sinh
                      </p>
                      {q.studentAnswer && <div className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed bg-white/50 dark:bg-slate-900/30 p-3 rounded-xl border border-indigo-100/50 dark:border-indigo-800/20">
                        <ReviewMath text={toMathRenderableText(q.studentAnswer)} />
                      </div>}
                      {q.studentImageUrl && <img src={q.studentImageUrl} alt="Ảnh bài làm của học sinh" loading="lazy"
                        className="mt-2 max-h-96 max-w-full rounded-xl border border-indigo-100 object-contain dark:border-indigo-800/30" />}
                    </div>

                    {regradingMode && onSetAnswerPoints && (
                      <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 border border-amber-200/50 dark:border-amber-800/30">
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 uppercase tracking-wider mb-3">
                          Chấm lại câu tự luận
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            max={q.points}
                            step="0.5"
                            value={regradeAnswer?.pointsAwarded ?? 0}
                            onChange={(e) =>
                              onSetAnswerPoints(q.questionId, parseFloat(e.target.value) || 0, q.points)
                            }
                            className="flex-1 max-w-[120px] px-3 py-2 text-sm font-semibold border border-amber-300 dark:border-amber-700 rounded-xl bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 placeholder-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:focus:ring-amber-600 transition-all"
                          />
                          <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                            / {formatScore(q.points)}đ
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  /* ===== UNANSWERED ===== */
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/50 dark:border-slate-700/50">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-200 dark:bg-slate-700">
                        <AlertCircle className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 italic font-medium">
                        Học sinh chưa trả lời câu hỏi này
                      </span>
                    </div>

                    {isSubmitted && regradingMode && onSetAnswerPoints && (
                      <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-900/20 dark:to-orange-900/20 border border-amber-200/50 dark:border-amber-800/30">
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 uppercase tracking-wider mb-3">
                          Chấm câu chưa làm
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            max={q.points}
                            step="0.5"
                            value={regradeAnswer?.pointsAwarded ?? 0}
                            onChange={(e) =>
                              onSetAnswerPoints(q.questionId, parseFloat(e.target.value) || 0, q.points)
                            }
                            className="flex-1 max-w-[120px] px-3 py-2 text-sm font-semibold border border-amber-300 dark:border-amber-700 rounded-xl bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 placeholder-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500 dark:focus:ring-amber-600 transition-all"
                          />
                          <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                            / {formatScore(q.points)}đ
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })
      ) : (
        <div className="relative overflow-hidden rounded-[2rem] bg-white dark:bg-[#1d1d1f] border border-black/5 dark:border-white/5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-10">
          <div className="text-center">
            <AlertCircle className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
            <p className="font-medium text-sm text-slate-500 dark:text-slate-400">
              Chưa tải được danh sách câu hỏi.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}


