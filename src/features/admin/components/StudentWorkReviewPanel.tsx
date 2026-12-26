import { memo, useEffect, useState } from "react";
import { countActualQuestions } from "@/lib/utils";
import { formatDuration } from "@/lib/sessionTime";
import { RegradeModal, RegradeInstruction } from "@/components/RegradeControls";
import { getSubAnswerKey, StudentAnswerReviewList, type ReviewQuestion } from "./StudentAnswerReviewList";
import { readTrueFalseChoices } from "@/lib/trueFalseChoices";
import { Edit3 } from "lucide-react";

const ReviewAnswers = memo(StudentAnswerReviewList);

function WorkTimer({ seconds, sampledAt, live }: { seconds: number; sampledAt: number; live: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);

  const elapsed = live ? Math.max(0, Math.floor((now - sampledAt) / 1000)) : 0;
  return <span className="tabular-nums">{formatDuration(seconds + elapsed)}</span>;
}

interface StudentWorkReviewPanelProps {
  questions: ReviewQuestion[];
  isSubmitted: boolean;
  isLive: boolean;
  submissionId?: string;
  submissionScore?: number;
  durationSeconds: number;
  sampledAt: number;
  answeredCountOverride?: number;
  exitCount?: number;
  onGraded: () => Promise<void>;
}

type RegradeAnswerState = {
  isCorrect: boolean;
  pointsAwarded: number;
  subAnswers?: Record<string, boolean>;
  edited?: boolean;
};

export const StudentWorkReviewPanel = memo(function StudentWorkReviewPanel({
  questions,
  isSubmitted,
  isLive,
  submissionId,
  submissionScore,
  durationSeconds,
  sampledAt,
  answeredCountOverride,
  exitCount,
  onGraded,
}: StudentWorkReviewPanelProps) {
  const [regradingMode, setRegradingMode] = useState(false);
  const [regrading, setRegrading] = useState(false);
  const [regradeAnswers, setRegradeAnswers] = useState<Map<string, RegradeAnswerState>>(new Map());
  const [gradeNotice, setGradeNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const answeredCountFromQuestions = questions.filter((q) => {
    if (q.type === "essay" && q.studentImageUrl) return true;
    if (!q.studentAnswer || q.type === "section") return false;
    if (q.type === "true_false") {
      try {
        const parsed = typeof q.studentAnswer === "string" ? JSON.parse(q.studentAnswer) : q.studentAnswer;
        return Boolean(parsed && typeof parsed === "object" && Object.keys(parsed).length > 0);
      } catch {
        return false;
      }
    }
    return true;
  }).length;
  const answeredCount =
    typeof answeredCountOverride === "number" ? answeredCountOverride : answeredCountFromQuestions;
  const totalQuestions = countActualQuestions(questions);
  const startRegrading = () => {
    setGradeNotice(null);
    const initialAnswers = new Map<string, RegradeAnswerState>();
    questions.forEach((q) => {
      if (q.type === "section") return;
      const choices = q.type === "true_false" && q.subQuestions
        ? readTrueFalseChoices(q.studentAnswer, q.subQuestions) : [];
      const subAnswers = q.type === "true_false" && q.subQuestions?.length
        ? Object.fromEntries(q.subQuestions.map((sub, index) => {
          const key = getSubAnswerKey(sub);
          const correct = q.regradeSubAnswers?.[index] ?? (key !== null && choices[index] === key);
          return [index, correct];
        }))
        : undefined;
      initialAnswers.set(q.questionId, {
        isCorrect: q.isCorrect ?? false,
        pointsAwarded: q.pointsAwarded ?? 0,
        subAnswers,
      });
    });

    setRegradeAnswers(initialAnswers);
    setRegradingMode(true);
  };

  const cancelRegrading = () => {
    setRegradingMode(false);
    setRegradeAnswers(new Map());
  };

  const toggleAnswerCorrectness = (questionId: string, points: number) => {
    const newAnswers = new Map(regradeAnswers);
    const current = newAnswers.get(questionId);

    if (!current) return;

    const newIsCorrect = !current.isCorrect;
    newAnswers.set(questionId, {
      isCorrect: newIsCorrect,
      pointsAwarded: newIsCorrect ? points : 0,
      subAnswers: current.subAnswers && Object.fromEntries(Object.keys(current.subAnswers).map((index) => [index, newIsCorrect])),
      edited: true,
    });

    setRegradeAnswers(newAnswers);
  };

  const setAnswerPoints = (questionId: string, pointsAwarded: number, totalPoints: number) => {
    const safePoints = Math.max(0, Math.min(pointsAwarded, totalPoints));
    const newAnswers = new Map(regradeAnswers);
    newAnswers.set(questionId, {
      isCorrect: safePoints > 0,
      pointsAwarded: safePoints,
      subAnswers: newAnswers.get(questionId)?.subAnswers,
      edited: true,
    });
    setRegradeAnswers(newAnswers);
  };

  const setSubQuestionAnswer = (
    questionId: string,
    subQuestionIndex: number,
    isCorrect: boolean,
    totalPoints: number,
    totalSubQuestions: number
  ) => {
    const newAnswers = new Map(regradeAnswers);
    const current = newAnswers.get(questionId);
    if (!current?.subAnswers || !totalSubQuestions || current.subAnswers[subQuestionIndex] === isCorrect) return;
    const subAnswers = { ...current.subAnswers, [subQuestionIndex]: isCorrect };
    const correctCount = Object.values(subAnswers).filter(Boolean).length;
    newAnswers.set(questionId, {
      subAnswers,
      pointsAwarded: Math.round(correctCount / totalSubQuestions * totalPoints * 1000) / 1000,
      isCorrect: correctCount === totalSubQuestions,
      edited: true,
    });
    setRegradeAnswers(newAnswers);
  };

  const submitRegrade = async () => {
    if (!submissionId) return;

    const answers = Array.from(regradeAnswers.entries()).filter(([, answer]) => answer.edited).map(([questionId, data]) => ({
      questionId,
      isCorrect: data.isCorrect,
      pointsAwarded: data.pointsAwarded,
      subAnswers: data.subAnswers,
    }));
    if (!answers.length) {
      cancelRegrading();
      return;
    }

    setRegrading(true);
    try {
      const res = await fetch(`/api/admin/submissions/${submissionId}/regrade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });

      const result = await res.json().catch(() => null);
      if (!res.ok || typeof result?.newScore !== "number") {
        setGradeNotice({ text: result?.error || "Không thể cập nhật điểm. Vui lòng thử lại.", error: true });
        return;
      }
      setGradeNotice({ text: result.overridden
        ? `Đã lưu điểm từng câu (tổng ${result.calculatedScore}/10). Điểm chính thức vẫn là ${result.newScore.toLocaleString("vi-VN")}/10 theo Zalo. Để dùng điểm từng câu, nhắn /suadiem Tên bài | Họ tên | tự động.`
        : `Đã lưu điểm mới: ${result.newScore}/10` });
      setRegradingMode(false);
      setRegradeAnswers(new Map());
      await onGraded();
    } catch {
      setGradeNotice({ text: "Không thể cập nhật điểm. Vui lòng thử lại.", error: true });
    } finally {
      setRegrading(false);
    }
  };

  const correctCount = questions.filter((q) => q.type !== "section" && q.isCorrect === true).length;
  const incorrectCount = questions.filter((q) => q.type !== "section" && q.isCorrect === false).length;
  const unansweredCount = Math.max(0, totalQuestions - answeredCount);
  const progressPercent = totalQuestions > 0 ? Math.min(100, Math.round((answeredCount / totalQuestions) * 100)) : 0;
  const summaryLabel = "text-xs font-medium text-slate-600 dark:text-slate-400";
  const summaryValue = "mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white";

  return (
    <div className="space-y-4 sm:space-y-5">
      <section aria-label="Tổng quan bài làm" className="rounded-[2rem] border border-black/5 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1d1d1f] sm:p-5">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 sm:gap-5">
          <div>
            <dt className={summaryLabel}>Đã trả lời</dt>
            <dd className={summaryValue}>{answeredCount}<span className="text-sm font-medium text-slate-500 dark:text-slate-400">/{totalQuestions}</span></dd>
          </div>
          <div>
            <dt className={summaryLabel}>Thời gian làm bài</dt>
            <dd className={summaryValue}><WorkTimer seconds={durationSeconds} sampledAt={sampledAt} live={isLive} /></dd>
          </div>
          <div>
            <dt className={summaryLabel}>{isSubmitted ? "Điểm bài làm" : "Kết quả tạm tính"}</dt>
            <dd className={summaryValue}>
              {isSubmitted ? (
                <>{(submissionScore ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}<span className="text-sm font-medium text-slate-500 dark:text-slate-400">/10</span></>
              ) : (
                <span className="text-sm">
                  <span className="text-emerald-700 dark:text-emerald-300">{correctCount} đúng</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="text-rose-700 dark:text-rose-300">{incorrectCount} sai</span>
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className={summaryLabel}>Số lần rời màn hình</dt>
            <dd className={summaryValue}>
              {exitCount ?? 0}
              {(exitCount ?? 0) > 2 && <span className="ml-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">Cảnh báo</span>}
            </dd>
          </div>
        </dl>
        {totalQuestions > 0 && (
          <div className="mt-4 space-y-2 border-t border-black/5 pt-4 dark:border-white/10">
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10" role="progressbar"
              aria-label="Tiến độ trả lời" aria-valuenow={progressPercent}>
              <div className="h-full rounded-full bg-[#0066cc] dark:bg-blue-400" style={{ width: `${progressPercent}%` }} />
            </div>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              {isSubmitted && <><span className="text-emerald-700 dark:text-emerald-300">{correctCount} đúng</span><span className="text-rose-700 dark:text-rose-300">{incorrectCount} sai</span></>}
              {unansweredCount > 0 && <span>{unansweredCount} câu chưa trả lời</span>}
            </p>
          </div>
        )}
      </section>

      {/* ✏️ Regrade Section */}
      {isSubmitted && submissionId && (
        <div className="relative overflow-hidden rounded-[2rem] bg-white dark:bg-[#1d1d1f] border border-black/5 dark:border-white/5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] p-4 sm:p-5">
          <div className="absolute inset-0 bg-gradient-to-br from-violet-50/30 via-transparent to-fuchsia-50/30 dark:from-violet-900/5 dark:via-transparent dark:to-fuchsia-900/5 pointer-events-none" />

          <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-50 to-fuchsia-50 dark:from-violet-900/30 dark:to-fuchsia-900/30 text-violet-600 dark:text-violet-400">
                <Edit3 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Chấm điểm</p>
                <p className="text-[12px] text-slate-500 dark:text-slate-400">Điều chỉnh điểm số cho từng câu hỏi</p>
              </div>
            </div>

            {!regradingMode ? (
              <button
                onClick={startRegrading}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-[14px] font-bold text-white bg-gradient-to-r from-[#0066cc] to-[#0071e3] rounded-full shadow-lg shadow-blue-500/25 hover:shadow-xl hover:shadow-blue-500/30 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-300"
              >
                <Edit3 className="h-4 w-4" />
                Chấm lại điểm
              </button>
            ) : (
              <RegradeModal
                isOpen={regradingMode}
                isRegrading={regrading}
                onSave={submitRegrade}
                onCancel={cancelRegrading}
              />
            )}
          </div>
          <RegradeInstruction show={regradingMode} />
          {gradeNotice && (
            <p role={gradeNotice.error ? "alert" : "status"} className={`relative mt-3 text-sm ${gradeNotice.error ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
              {gradeNotice.text}
            </p>
          )}
        </div>
      )}

      <h3 className="px-1 text-sm font-bold text-slate-900 dark:text-white sm:text-base">Câu trả lời</h3>
      <ReviewAnswers
        questions={questions}
        isSubmitted={isSubmitted}
        regradingMode={regradingMode}
        regradeAnswers={regradeAnswers}
        onToggleAnswerCorrectness={regradingMode ? toggleAnswerCorrectness : undefined}
        onSetAnswerPoints={regradingMode ? setAnswerPoints : undefined}
        onSetSubQuestionAnswer={regradingMode ? setSubQuestionAnswer : undefined}
      />
    </div>
  );
});
