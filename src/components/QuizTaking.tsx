"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Assignment, Question } from "@/lib/types";
import { MathText } from "@/components/MathText";
import { useTheme } from "@/providers/ThemeProvider";
import { Button } from "@/components/ui/Button";
import {
  Clock,
  CheckCircle2,
  XCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Zap,
  Volume2,
  VolumeX,
  RotateCcw,
} from "lucide-react";
import clsx from "clsx";
import Link from "next/link";
import { ExitWorkDialog } from "@/features/assignments/components/ExitWorkDialog";
import { useExitWork } from "@/features/assignments/hooks/useExitWork";
import { restoreWorkDraft, saveWorkDraft, useDraftSync } from "@/features/assignments/hooks/useDraftSync";
import { readDraftFields, type DraftFields } from "@/lib/workDraft";
import { useExitTracker } from "@/features/assignments/hooks/useExitTracker";
import { useAssignmentTimer } from "@/features/assignments/hooks/useAssignmentTimer";

interface Props {
  assignment: Assignment;
  questions: Question[];
  initialStudentName?: string;
}

async function requestQuizFeedback(sessionId: string, answer?: { questionId: string; choice: string }, keepalive = false) {
  const response = await fetch(`/api/student-sessions/${sessionId}/quiz-feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(answer ?? {}),
    signal: AbortSignal.timeout(6000),
    keepalive,
  });
  if (!response.ok) throw new Error("Quiz feedback unavailable");
  return await response.json() as { selected: string | null; feedback: Record<string, string>; explanations?: Record<string, string> };
}

function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const formatClock = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const secs = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${mins}:${secs}`;
};

export function QuizTaking({ assignment, questions: initialQuestions, initialStudentName }: Props) {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const [studentName, setStudentName] = useState(initialStudentName || "Học sinh");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const quizConfig = assignment.quizConfig || {};
  const instantFeedback = quizConfig.instantFeedback !== false && !assignment.hideScore;

  // Filter actual non-section questions
  const nonSectionQuestions = useMemo(() => {
    return initialQuestions.filter((q) => q.type !== "section");
  }, [initialQuestions]);

  // Prepared questions (shuffled if needed)
  const preparedQuestions = useMemo(() => {
    let list = [...nonSectionQuestions];
    if (quizConfig.shuffleQuestions) {
      list = shuffleArray(list);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonSectionQuestions, quizConfig.shuffleQuestions]);

  // Map each question's display options & letter mapping for shuffleOptions
  // Display letter (A, B, C, D) -> original index (0, 1, 2, 3) -> original letter
  const questionOptionsMap = useMemo(() => {
    const map: Record<
      string,
      {
        displayOptions: Array<{ letter: string; text: string; originalLetter: string }>;
      }
    > = {};

    for (const q of preparedQuestions) {
      const rawChoices = q.choices && q.choices.length > 0 ? q.choices : ["", "", "", ""];

      // Original options with their original letters (A=0, B=1, C=2, D=3)
      let items = rawChoices.map((text, idx) => ({
        originalLetter: String.fromCharCode(65 + idx),
        text,
      }));

      if (quizConfig.shuffleOptions) {
        items = shuffleArray(items);
      }

      // Re-assign display letters A, B, C, D based on current display order
      const displayOptions = items.map((item, idx) => ({
        letter: String.fromCharCode(65 + idx),
        text: item.text,
        originalLetter: item.originalLetter,
      }));

      map[q.id] = { displayOptions };
    }

    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preparedQuestions, quizConfig.shuffleOptions]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedbacks, setFeedbacks] = useState<Record<string, string>>({});
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const pendingFeedback = useRef(new Map<string, ReturnType<typeof requestQuizFeedback>>());
  const advanceVersion = useRef(0);
  const [startTime] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [sessionError, setSessionError] = useState(false);
  const [sessionMissing, setSessionMissing] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const submitInFlight = useRef(false);
  const hasAutoSubmitted = useRef(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Timer
  const hasTimer = Boolean(assignment.durationMinutes);
  const { remaining, timeUp, deadlineError, refreshDeadline } = useAssignmentTimer(sessionId, hasTimer && draftReady);
  const readyToWork = draftReady && (!hasTimer || remaining !== null);

  const currentQ = preparedQuestions[currentIndex];
  const totalQuestions = preparedQuestions.length;
  const selectedAnswer = currentQ ? answers[currentQ.id] : undefined;
  const correctAnswer = instantFeedback && currentQ ? feedbacks[currentQ.id] : undefined;
  const displayOptions = currentQ ? questionOptionsMap[currentQ.id]?.displayOptions : undefined;
  const currentFeedback = selectedAnswer && correctAnswer ? {
    isCorrect: selectedAnswer === correctAnswer,
    correctChoice: displayOptions?.find((option) => option.originalLetter === correctAnswer)?.letter ?? correctAnswer,
  } : undefined;
  const answeredCount = Object.keys(answers).length;

  const draftKey = useMemo(() => `quiz-draft-${assignment.id}`, [assignment.id]);
  const draftBaseline = useRef<DraftFields>({});
  const initializing = useRef(false);

  // Audio effects
  const playSound = useCallback((isCorrect: boolean) => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (isCorrect) {
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2); // G5
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
      } else {
        osc.frequency.setValueAtTime(320, ctx.currentTime);
        osc.frequency.setValueAtTime(240, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.2, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      }
    } catch {
      // AudioContext not allowed or not supported
    }
  }, [soundEnabled]);

  const loadFeedback = useCallback(async (id: string, questionId: string, choice: string, keepalive: boolean) => {
    const response = await requestQuizFeedback(id, { questionId, choice }, keepalive);
    const { selected, feedback, explanations } = response;
    setExplanations(current => ({ ...current, ...explanations }));
    const saved = selected ?? choice;
    if (saved !== choice) {
      setAnswers((current) => current[questionId] === choice ? { ...current, [questionId]: saved } : current);
    }
    setFeedbacks((current) => ({ ...current, ...feedback }));
    if (feedback[questionId]) playSound(saved === feedback[questionId]);
    return response;
  }, [playSound]);

  const persistQuizDraft = useCallback(async (id: string, changes: DraftFields, keepalive: boolean) => {
    if (!instantFeedback) return saveWorkDraft(id, changes, keepalive);
    const confirmed: DraftFields = {};
    for (const [questionId, choice] of Object.entries(changes)) {
      try {
        // Reuse the immediate click request instead of grading twice.
        const response = await (pendingFeedback.current.get(questionId) ?? loadFeedback(id, questionId, choice, keepalive));
        confirmed[questionId] = response.selected ?? choice;
      } catch (error) {
        console.warn("Retrying Quiz feedback after saving draft:", error);
        await saveWorkDraft(id, { [questionId]: choice }, keepalive);
        const response = await loadFeedback(id, questionId, choice, keepalive);
        confirmed[questionId] = response.selected ?? choice;
      } finally {
        pendingFeedback.current.delete(questionId);
      }
    }
    return confirmed;
  }, [instantFeedback, loadFeedback]);

  const draftSync = useDraftSync({
    sessionId, draftKey, current: answers, baseline: draftBaseline, ready: draftReady, paused: submitting, persist: persistQuizDraft,
  });
  const exitWork = useExitWork({ assignmentId: assignment.id, sessionId, draftKey, flushDraft: () => draftSync.flush() });

  useExitTracker(draftReady ? sessionId : null, submitting || Boolean(exitWork.busy));

  // Session registration & Draft restoration
  useEffect(() => {
    if (initializing.current) return;
    initializing.current = true;
    const savedName = localStorage.getItem(`student-name-${assignment.id}`) || initialStudentName;
    const savedSessionId = localStorage.getItem(`session-${assignment.id}`);

    if (savedName) setStudentName(savedName);

    const initOrResumeSession = async () => {
      let activeSessionId = savedSessionId;
      try {
        if (!activeSessionId) {
          const res = await fetch("/api/student-sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              assignmentId: assignment.id,
              studentName: savedName || studentName || "Học sinh",
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (res.ok) {
            const createdId: unknown = (await res.json()).sessionId;
            if (typeof createdId === "string" && createdId) {
              activeSessionId = createdId;
              localStorage.setItem(`session-${assignment.id}`, createdId);
              localStorage.setItem(`student-name-${assignment.id}`, savedName || studentName);
            }
          }
        } else {
          // Keep active status
          const response = await fetch("/api/student-sessions", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: activeSessionId, status: "active" }),
            signal: AbortSignal.timeout(10_000),
          });
          if (response.status === 404) {
            localStorage.removeItem(`session-${assignment.id}`);
            setSessionMissing(true);
            return;
          }
          if (!response.ok) throw new Error(`Resume failed (${response.status})`);
        }

        if (!activeSessionId) {
          setSessionError(true);
          return;
        }
        setSessionError(false);
        setSessionId(activeSessionId);

        const restored = await restoreWorkDraft(activeSessionId, draftKey, new AbortController().signal, true);
        const loadedDraft = readDraftFields(restored.current);
        draftBaseline.current = restored.baseline;
        setAnswers(loadedDraft);
        if (Object.keys(loadedDraft).length) {
          if (instantFeedback) {
            void requestQuizFeedback(activeSessionId).then(({ feedback, explanations }) => {
              setExplanations(current => ({ ...current, ...explanations }));
              setFeedbacks((current) => ({ ...current, ...feedback }));
            }).catch((error) => console.warn("Unable to restore Quiz feedback:", error));
          }
          const firstUnansweredIndex = preparedQuestions.findIndex((question) => !loadedDraft[question.id]);
          setCurrentIndex(firstUnansweredIndex === -1 ? Math.max(0, preparedQuestions.length - 1) : firstUnansweredIndex);
        }
        setDraftReady(true);
      } catch (err) {
        console.error("Failed to init or resume session:", err);
        setSessionError(true);
      }
    };

    initOrResumeSession();
  }, [assignment.id, initialStudentName, studentName, draftKey, preparedQuestions, instantFeedback]);

  // Submit handler
  const handleFinish = useCallback(
    async (finalAnswers: Record<string, string>) => {
      if (!readyToWork || submitInFlight.current) return;
      submitInFlight.current = true;
      setSubmitting(true);
      setSubmitError("");
      let submitted = false;
      try {
        const durationSeconds = Math.max(1, Math.floor((Date.now() - startTime) / 1000));
        const res = await fetch("/api/submissions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({
            assignmentId: assignment.id,
            studentName: studentName || "Học sinh",
            sessionId: sessionId || undefined,
            answers: finalAnswers,
            essayImages: {},
            durationSeconds,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.submissionId) {
          submitted = true;
          try {
            localStorage.removeItem(draftKey);
            localStorage.removeItem(`session-${assignment.id}`);
          } catch {}
          // Chuyển hướng trực tiếp sang trang Result chi tiết
          router.push(`/assignments/${assignment.id}/result?sid=${encodeURIComponent(data.submissionId)}`);
        } else {
          setSubmitError(res.status < 500 && data?.error ? data.error : "Chưa nộp được bài. Hãy kiểm tra kết nối rồi thử nộp lại.");
        }
      } catch {
        setSubmitError("Chưa nộp được bài. Hãy kiểm tra kết nối rồi thử nộp lại.");
      } finally {
        if (!submitted) {
          submitInFlight.current = false;
          setSubmitting(false);
        }
      }
    },
    [assignment.id, studentName, sessionId, startTime, readyToWork, draftKey, router]
  );

  // Time up auto finish
  useEffect(() => {
    if (timeUp && readyToWork && !exitWork.busy && !hasAutoSubmitted.current) {
      hasAutoSubmitted.current = true;
      void handleFinish(answers);
    }
  }, [timeUp, readyToWork, answers, handleFinish, exitWork.busy]);



  // Cleanup auto-advance timer on unmount
  useEffect(() => {
    return () => {
      advanceVersion.current++;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
    };
  }, []);

  // Options for current question (supports shuffleOptions)
  const currentOptions = useMemo(() => {
    if (!currentQ) return [];
    const questionConfig = questionOptionsMap[currentQ.id];
    if (questionConfig && questionConfig.displayOptions.length > 0) {
      return questionConfig.displayOptions;
    }
    const rawChoices = currentQ.choices && currentQ.choices.length > 0
      ? currentQ.choices
      : ["", "", "", ""];

    return rawChoices.map((text, idx) => ({
      letter: String.fromCharCode(65 + idx),
      text,
      originalLetter: String.fromCharCode(65 + idx),
    }));
  }, [currentQ, questionOptionsMap]);

  // Choice selection
  const handleSelectOption = (choiceLetter: string) => {
    if (!currentQ || selectedAnswer || submitting || !readyToWork || timeUp) return;

    // Find original letter to store in submission answers (matches DB answer_key)
    const selectedOption = currentOptions.find((opt) => opt.letter === choiceLetter);
    const originalLetter = selectedOption?.originalLetter || choiceLetter;

    const nextAnswers = { ...answers, [currentQ.id]: originalLetter };
    setAnswers(nextAnswers);

    const request = instantFeedback && sessionId
      ? loadFeedback(sessionId, currentQ.id, originalLetter, true) : null;
    if (request) {
      pendingFeedback.current.set(currentQ.id, request);
      void request.catch(error => console.warn("Quiz feedback pending retry:", error));
    }

    // Auto advance if configured
    if (quizConfig.autoAdvance) {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
      const waitTime = (quizConfig.autoAdvanceSeconds || 2) * 1000;
      const version = ++advanceVersion.current;
      const schedule = () => {
        if (version !== advanceVersion.current) return;
        autoAdvanceTimerRef.current = setTimeout(() => handleNext(nextAnswers), waitTime);
      };
      if (request) void request.then(schedule, () => { if (advanceVersion.current === version) console.warn("Auto advance paused"); });
      else schedule();
    }
  };

  const handlePrev = () => {
    advanceVersion.current++;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const handleNext = (overrideAnswers?: Record<string, string>) => {
    advanceVersion.current++;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    const effectiveAnswers = overrideAnswers || answers;
    if (currentIndex < totalQuestions - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      handleFinish(effectiveAnswers);
    }
  };

  // Check if any option is long or contains complex formula to expand to 1 full width column
  const isLongChoice = useMemo(() => {
    return currentOptions.some(
      (opt) =>
        opt.text &&
        (opt.text.length > 30 ||
          opt.text.includes("\n") ||
          opt.text.includes("$$") ||
          opt.text.includes("\\begin") ||
          opt.text.includes("\\frac") ||
          opt.text.includes("\\sqrt") ||
          opt.text.includes("\\int") ||
          opt.text.includes("\\sum"))
    );
  }, [currentOptions]);

  if (!currentQ || totalQuestions === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center p-8 rounded-[2rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-black/5 dark:border-white/10 max-w-md w-full">
          <Zap className="h-10 w-10 text-purple-600 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
            Chưa có câu hỏi trắc nghiệm
          </h2>
          <p className="text-xs text-slate-500 mt-1">Quiz này hiện chưa có nội dung câu hỏi.</p>
        </div>
      </div>
    );
  }

  const progressPercent = Math.round(((currentIndex + (selectedAnswer ? 1 : 0)) / totalQuestions) * 100);

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f5f7] dark:bg-[#000000] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Navbar */}

      <header className="sticky top-0 z-40 bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border-b border-black/5 dark:border-white/10 px-4 sm:px-6 py-3.5 transition-all">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
          {/* Left: Quiz Info */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-600 shadow-md shadow-purple-500/25 text-white">
              <Zap className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                {assignment.title}
              </h1>
              <div className="flex items-center gap-2 text-[11px] font-bold text-purple-600 dark:text-purple-400">
                <span>Câu {currentIndex + 1} / {totalQuestions}</span>
              </div>
            </div>
          </div>

          {/* Right: Controls & Timer */}
          <div className="flex items-center gap-2 sm:gap-3">
            {hasTimer && (
              <div
                className={clsx(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black border transition-all",
                  remaining !== null && remaining <= 300
                    ? "bg-red-500/10 text-red-600 border-red-500/20 animate-pulse"
                    : "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300 border-black/5 dark:border-white/10"
                )}
              >
                <Clock className="h-3.5 w-3.5" />
                <span aria-label={remaining === null ? "Đang đồng bộ thời gian" : undefined}>{remaining === null ? "—:—" : formatClock(remaining)}</span>
              </div>
            )}

            <button
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 transition-all"
              title={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"}
              aria-label={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button" aria-label="Rời bài làm" disabled={!draftReady || submitting}
              onClick={() => {
                if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
                advanceVersion.current++;
                exitWork.show();
              }}
              className={clsx(
                "flex items-center justify-center gap-1.5 rounded-full px-4 py-2 sm:py-2 text-xs sm:text-sm font-semibold transition-all duration-300 ease-spring border shadow-sm hover:-translate-y-0.5 active:scale-95",
                isDark ? "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white" : "bg-white border-black/[0.06] text-slate-700 hover:bg-slate-50"
              )}
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              <span className="hidden sm:inline">Thoát</span>
            </button>
          </div>
        </div>

        {/* Progress bar */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/5 dark:bg-white/5 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-purple-500 to-indigo-600 transition-all duration-500 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Main interactive question area */}
      <main className="flex-1 max-w-[1000px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col justify-center">
        {!draftReady && !sessionError && !sessionMissing && <p role="status" className="mb-3 text-sm text-slate-600 dark:text-slate-300">Đang mở phiên và tải bản nháp…</p>}
        {sessionMissing && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 p-4 dark:bg-amber-950/40">
            <p role="alert" className="text-sm font-semibold text-amber-900 dark:text-amber-200">Phiên làm bài cũ không còn. Quay lại trang bắt đầu để mở phiên hợp lệ.</p>
            <Button variant="brand" asChild><Link href={`/assignments/${assignment.id}/start`}>Về trang bắt đầu</Link></Button>
          </div>
        )}
        {deadlineError && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 p-4 dark:bg-amber-950/40">
            <p role="alert" className="text-sm font-semibold text-amber-900 dark:text-amber-200">Chưa lấy được thời gian còn lại của phiên.</p>
            <Button variant="outline" type="button" onClick={refreshDeadline}>Đồng bộ thời gian</Button>
          </div>
        )}
        {hasTimer && draftReady && remaining === null && !deadlineError && <p role="status" className="mb-3 text-sm text-slate-600 dark:text-slate-300">Đang đồng bộ thời gian làm bài…</p>}
        {sessionError && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 p-4 dark:bg-rose-950/40">
            <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">Chưa kết nối được phiên làm bài.</p>
            <Button variant="brand" type="button" onClick={() => window.location.reload()}>Tải lại quiz</Button>
          </div>
        )}
        {submitError && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 p-4 dark:bg-rose-950/40">
            <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">{submitError}</p>
            <Button variant="brand" type="button" disabled={submitting} onClick={() => void handleFinish(answers)}>Thử nộp lại</Button>
          </div>
        )}
        {/* Question Card */}
        <div className="relative rounded-[2.5rem] bg-white/90 dark:bg-[#18181b]/90 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-6 sm:p-10 mb-6 transition-all animate-fade-in min-w-0 max-w-full overflow-hidden">
          {/* Question Index Badge */}
          <div className="flex items-center justify-between mb-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
              <Sparkles className="h-3.5 w-3.5" />
              Câu {currentIndex + 1}
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {currentQ.points ? `${currentQ.points} điểm` : "1 điểm"}
            </span>
          </div>

          {/* Question Image if present */}
          {currentQ.imageUrl && (
            <div className="mb-6 overflow-hidden rounded-2xl border border-black/5 dark:border-white/10 max-h-[350px] bg-slate-50 dark:bg-black/30 flex items-center justify-center">
              <img
                src={currentQ.imageUrl}
                alt={`Hình minh họa câu ${currentIndex + 1}`}
                className="max-h-[350px] object-contain w-full"
                loading="lazy"
              />
            </div>
          )}

          {/* Question Stem rendered with KaTeX - Full container expansion, break-words and scroll handling */}
          <div className="w-full min-w-0 max-w-full text-base sm:text-lg md:text-xl font-bold text-slate-900 dark:text-white leading-relaxed select-text break-words [overflow-wrap:anywhere] [word-break:break-word] [&_.katex]:max-w-full [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-1">
            <MathText text={currentQ.content || ""} />
          </div>
        </div>

        {/* 4 Answer Options Grid (1 col on mobile or if formula is long, 2 cols on tablet/desktop) */}
        <div className={clsx("grid gap-3.5 sm:gap-4 mb-6", isLongChoice ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
          {currentOptions.map((opt) => {
            const isSelected = selectedAnswer === opt.originalLetter;
            const isCorrectOption = currentFeedback?.correctChoice === opt.letter;
            const isAnswered = Boolean(selectedAnswer);

            // Styling states
            let cardStyle = "bg-white/90 dark:bg-[#18181b]/90 border-black/5 dark:border-white/10 hover:border-purple-500/40 hover:shadow-lg hover:-translate-y-0.5";
            let letterStyle = "bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300";

            if (currentFeedback) {
              if (isCorrectOption) {
                // Correct answer is highlighted in GREEN (solid, no pulsing)
                cardStyle = "bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500 text-emerald-950 dark:text-emerald-100 shadow-sm";
                letterStyle = "bg-emerald-500 text-white font-extrabold";
              } else if (isSelected && !currentFeedback?.isCorrect) {
                // Selected wrong answer is highlighted in RED (solid, no pulsing)
                cardStyle = "bg-red-500/15 dark:bg-red-500/20 border-red-500 ring-2 ring-red-500 text-red-950 dark:text-red-100 shadow-sm";
                letterStyle = "bg-red-500 text-white font-extrabold";
              } else {
                // Other non-target options are dimmed out
                cardStyle = "bg-slate-100/50 dark:bg-white/5 border-transparent text-slate-600 dark:text-slate-300 pointer-events-none transition-opacity duration-300";
                letterStyle = "bg-slate-200/50 dark:bg-white/5 text-slate-600 dark:text-slate-300";
              }
            } else if (isSelected) {
              cardStyle = "border-[#0066cc] bg-blue-50 ring-2 ring-blue-500/30 dark:bg-blue-950/45";
              letterStyle = "bg-[#0066cc] text-white";
            }

            return (
              <button
                key={opt.letter}
                type="button"
                disabled={isAnswered || submitting || !readyToWork || timeUp}
                onClick={() => handleSelectOption(opt.letter)}
                className={clsx(
                  "group relative flex items-start gap-3.5 p-4 sm:p-5 rounded-[2rem] border backdrop-blur-xl text-left transition-all duration-300 w-full min-h-[68px] h-auto select-text active:scale-[0.99] outline-none",
                  cardStyle,
                  !readyToWork && "cursor-not-allowed opacity-60",
                )}
                aria-label={`Đáp án ${opt.letter}`}
              >
                {/* Option Letter Indicator */}
                <div
                  className={clsx(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-xs sm:text-sm font-black transition-all",
                    letterStyle
                  )}
                >
                  {isAnswered && isCorrectOption ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : currentFeedback && isSelected && !currentFeedback.isCorrect ? (
                    <XCircle className="h-5 w-5" />
                  ) : (
                    opt.letter
                  )}
                </div>

                {/* Option Text with KaTeX - Full box expansion, no scrollbars inside */}
                <div className="flex-1 min-w-0 max-w-full pt-1 text-sm sm:text-base font-semibold leading-relaxed break-words [overflow-wrap:anywhere] [word-break:break-word] select-text [&_.katex]:max-w-full [&_.katex-display]:my-1 [&_.katex-display]:max-w-full [&_.katex-display]:overflow-x-auto">
                  <MathText text={opt.text} />
                </div>
              </button>
            );
          })}
        </div>

        {/* Feedback for the selected option */}
        {currentFeedback && (
          <div role="status"
            className={clsx(
              "rounded-[2rem] p-4 sm:p-5 mb-5 min-w-0 animate-slide-up shadow-xl backdrop-blur-2xl border transition-all",
              currentFeedback.isCorrect
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                : "bg-red-500/10 border-red-500/30 text-red-900 dark:text-red-200"
            )}
          >
            <div className="flex items-center gap-3">
              <div
                className={clsx(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white",
                  currentFeedback.isCorrect ? "bg-emerald-600" : "bg-red-600"
                )}
              >
                {currentFeedback.isCorrect ? (
                  <CheckCircle2 className="h-6 w-6" />
                ) : (
                  <XCircle className="h-6 w-6" />
                )}
              </div>
              <div>
                <p className="text-sm font-black">
                  {currentFeedback.isCorrect ? "Chính xác! Làm tốt lắm 🎉" : "Chưa chính xác!"}
                </p>
                <p className="text-sm mt-0.5">Đáp án đúng là {currentFeedback.correctChoice}.</p>
              </div>
            </div>
            <div className="mt-3 border-t border-black/10 dark:border-white/15 pt-3 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
              <p className="mb-1 font-bold">{explanations[currentQ.id] ? "Giải thích" : "Phương án đúng"}</p>
              <MathText text={explanations[currentQ.id] || displayOptions?.find(opt => opt.originalLetter === correctAnswer)?.text || ""} />
            </div>
          </div>
        )}

        {/* Navigation Bar (Quay lại câu trước & Tiến tới câu tiếp theo) */}
        <div className="flex items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentIndex === 0 || submitting}
            className={clsx(
              "inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold border transition-all duration-300 ease-spring active:scale-95 shadow-xs",
              currentIndex > 0 && !submitting
                ? "bg-white/90 dark:bg-[#18181b]/90 border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 hover:border-purple-400/40 hover:-translate-y-0.5"
                : "opacity-40 cursor-not-allowed bg-slate-100/50 dark:bg-white/5 border-transparent text-slate-400"
            )}
            aria-label="Quay lại câu trước"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Câu trước</span>
          </button>

          {/* Nếu câu hiện tại đã làm (có feedback), cho phép tiến tới câu tiếp theo ngay cả khi chưa hết đếm ngược */}
          {Boolean(selectedAnswer) && (
            <button
              type="button"
              onClick={() => handleNext()}
              disabled={submitting}
              className={clsx(
                "inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold border transition-all duration-300 ease-spring active:scale-95 shadow-xs",
                "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25 hover:bg-purple-500/20 hover:border-purple-500/40 hover:-translate-y-0.5"
              )}
              aria-label={currentIndex < totalQuestions - 1 ? "Tiến tới câu tiếp theo" : "Xem kết quả"}
            >
              <span>{currentIndex < totalQuestions - 1 ? "Câu tiếp theo" : "Xem kết quả"}</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          )}
        </div>

      </main>

      {exitWork.open && !submitting && <ExitWorkDialog answered={answeredCount} total={totalQuestions}
        busy={exitWork.busy} error={exitWork.error} onClose={exitWork.close}
        onExit={(save) => { void exitWork.exit(save); }} />}
    </div>
  );
}
