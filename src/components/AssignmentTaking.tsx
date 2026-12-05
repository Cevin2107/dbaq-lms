"use client";

import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { Assignment, Question } from "@/lib/types";
import { getActualQuestions } from "@/lib/utils";
import { TabSwitchWarning } from "@/components/TabSwitchWarning";
import { AutoSaveIndicator } from "@/components/AutoSaveIndicator";
import { Clock, Moon, Sun } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { AssignmentQuestion } from "@/components/AssignmentQuestion";
import { useTheme } from "@/providers/ThemeProvider";
import { useToast } from "@/components/ui/Toast";
import { Footer } from "@/components/Footer";
import { hasCompleteAnswer } from "@/features/assignments/assignmentStatus";

interface Props {
  assignment: Assignment;
  questions: Question[];
  initialStudentName?: string;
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

const formatVietnamTime = (date: Date) => {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  };
  return new Intl.DateTimeFormat('vi-VN', options).format(date);
};

function readDraftAnswers(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] =>
    entry[0] !== "__sessionMeta" && typeof entry[1] === "string"));
}

function changedAnswers(answers: Record<string, string>, baseline: string) {
  const saved = JSON.parse(baseline) as Record<string, string>;
  return Object.fromEntries(Object.entries(answers).filter(([id, answer]) => saved[id] !== answer));
}

export function AssignmentTaking({ assignment, questions: initialQuestions, initialStudentName }: Props) {
  const router = useRouter();
  const [studentName, setStudentName] = useState<string | null>(initialStudentName || null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const hasTimer = Boolean(assignment.durationMinutes);
  const [remaining, setRemaining] = useState(hasTimer ? (assignment.durationMinutes ?? 0) * 60 : 0);
  const [currentVietnamTime, setCurrentVietnamTime] = useState(new Date());
  const [serverDeadline, setServerDeadline] = useState<Date | null>(null);
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [essayImages, setEssayImages] = useState<Record<string, string>>({});
  const [essayImageUploading, setEssayImageUploading] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submitInFlight = useRef(false);
  const [loadedDraftSession, setLoadedDraftSession] = useState<string | null>(null);
  const [startTime] = useState(Date.now());
  const draftKey = useMemo(() => `assignment-draft-${assignment.id}`, [assignment.id]);
  const hasAutoSubmitted = useRef(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [showMobileQuestionMap, setShowMobileQuestionMap] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [lastSaveTime, setLastSaveTime] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const questionsRef = useRef(questions);
  const lastSyncedAnswersStr = useRef("{}");
  const draftWrite = useRef<Promise<void>>(Promise.resolve());
  const draftReady = sessionId !== null && sessionId === loadedDraftSession;

  // Lắng nghe trạng thái kết nối mạng
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const isDark = theme === "dark";

  useEffect(() => {
    setIsMounted(true);
    if (typeof window === "undefined") return;
    const savedName = localStorage.getItem(`student-name-${assignment.id}`) || initialStudentName;
    const savedSessionId = localStorage.getItem(`session-${assignment.id}`);
    
    if (!savedName || !savedSessionId) {
      router.push(`/assignments/${assignment.id}/start`);
      return;
    }
    
    setStudentName(savedName);
    setSessionId(savedSessionId);

    fetch("/api/student-sessions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: savedSessionId, status: "active" }),
    })
      .then(() => fetch(`/api/student-sessions/check-deadline?sessionId=${savedSessionId}`))
      .then(res => {
        if (res.status === 404) {
          localStorage.removeItem(`session-${assignment.id}`);
          router.push(`/assignments/${assignment.id}/start`);
          throw new Error("Session not found");
        }
        return res.json();
      })
      .then(data => {
        if (data.deadlineAt) setServerDeadline(new Date(data.deadlineAt));
      })
      .catch(err => console.error(err));
  }, [assignment.id, router, initialStudentName]);

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  useEffect(() => {
    const id = setInterval(() => setCurrentVietnamTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!sessionId || submitting || hasSubmitted) return;
    const fetchDeadline = async () => {
      try {
        const res = await fetch(`/api/student-sessions/check-deadline?sessionId=${sessionId}`);
        if (!res.ok) {
          if (res.status === 404) {
            localStorage.removeItem(`session-${assignment.id}`);
            router.push(`/assignments/${assignment.id}/start`);
          }
          return;
        }
        const data = await res.json();
        if (data.deadlineAt) {
          setServerDeadline(prev => {
            const newD = new Date(data.deadlineAt);
            if (!prev || Math.abs(newD.getTime() - prev.getTime()) > 1000) return newD;
            return prev;
          });
        }
      } catch (err) { }
    };
    const id = setInterval(fetchDeadline, 15000);
    return () => clearInterval(id);
  }, [sessionId, submitting, hasSubmitted, assignment.id, router]);

  useEffect(() => {
    if (!sessionId || submitting || hasSubmitted) return;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const channel = supabase
      .channel(`assignment-${assignment.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'assignments', filter: `id=eq.${assignment.id}` }, async (payload: any) => {
        if (payload.new.duration_minutes !== undefined) {
          try {
            const res = await fetch(`/api/student-sessions/check-deadline?sessionId=${sessionId}`);
            if (res.ok) {
              const data = await res.json();
              if (data.deadlineAt) setServerDeadline(new Date(data.deadlineAt));
            }
          } catch (err) {}
        }
      }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [assignment.id, sessionId, submitting, hasSubmitted]);

  useEffect(() => {
    if (!serverDeadline) return;
    const id = setInterval(() => {
      const remainingMs = serverDeadline.getTime() - Date.now();
      setRemaining(Math.max(0, Math.floor(remainingMs / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, [serverDeadline]);

  useEffect(() => {
    if (!sessionId) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 6000);
    let disposed = false;
    async function loadDraft() {
      let local: Record<string, string> = {};
      let localSynced = false;
      let pending: Record<string, string> | undefined;
      try {
        const saved = JSON.parse(localStorage.getItem(draftKey) ?? "null");
        if (saved && (!saved.sessionId || saved.sessionId === sessionId)) {
          local = readDraftAnswers(saved.answers);
          localSynced = saved.synced === true;
          if (saved.pending) pending = readDraftAnswers(saved.pending);
        }
      } catch (err) {
        console.warn("Unable to read local assignment draft", err);
      }
      let restored = local;
      let synced = localSynced ? local : pending
        ? Object.fromEntries(Object.entries(local).filter(([id]) => !Object.hasOwn(pending, id)))
        : {};
      try {
        const res = await fetch(`/api/student-sessions/${sessionId}/draft`, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error(`Draft request failed (${res.status})`);
        synced = readDraftAnswers((await res.json()).draftAnswers);
        restored = { ...synced, ...(pending ?? (localSynced ? {} : local)) };
      } catch (err) {
        if (!disposed) console.warn("Using local assignment draft", err);
      } finally {
        window.clearTimeout(timeout);
      }
      if (disposed) return;
      lastSyncedAnswersStr.current = JSON.stringify(synced);
      setAnswers(restored);
      setLoadedDraftSession(sessionId);
    }
    void loadDraft();
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [sessionId, draftKey]);

  useEffect(() => {
    if (!draftReady || hasSubmitted || Object.keys(answers).length === 0) return;
    try {
      const pending = changedAnswers(answers, lastSyncedAnswersStr.current);
      localStorage.setItem(draftKey, JSON.stringify({ sessionId, answers, pending, synced: !Object.keys(pending).length }));
      setLastSaveTime(Date.now());
    } catch (err) {
      console.error("Local storage save error:", err);
    }
  }, [answers, sessionId, draftKey, draftReady, hasSubmitted]);

  useEffect(() => {
    if (!draftReady || !sessionId || !isOnline || hasSubmitted || submitting) return;

    const currentAnswersStr = JSON.stringify(answers);
    if (currentAnswersStr === lastSyncedAnswersStr.current || !Object.keys(answers).length) return;
    let disposed = false;
    let timer: number;
    const syncWithServer = () => {
      draftWrite.current = draftWrite.current.then(async () => {
        if (disposed) return;
        const pending = changedAnswers(answers, lastSyncedAnswersStr.current);
        if (!Object.keys(pending).length) return;
        try {
          setIsSaving(true);
          const res = await fetch(`/api/student-sessions/${sessionId}/draft`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ draftAnswers: pending }),
          });
          if (res.status === 409) return;
          if (!res.ok) throw new Error(`Draft sync failed (${res.status})`);
          lastSyncedAnswersStr.current = currentAnswersStr;
          if (!disposed && !submitInFlight.current) {
            localStorage.setItem(draftKey, JSON.stringify({ sessionId, answers, synced: true }));
          }
        } catch (err) {
          console.error("Sync draft error:", err);
          if (!disposed) timer = window.setTimeout(syncWithServer, 5000);
        } finally {
          setIsSaving(false);
        }
      });
    };

    timer = window.setTimeout(syncWithServer, 1000);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [answers, draftKey, draftReady, sessionId, isOnline, hasSubmitted, submitting]);

  // Đồng bộ realtime tức thì khi giáo viên/admin thay đổi câu hỏi, số câu, hình ảnh, đáp án...
  useEffect(() => {
    if (!sessionId || submitting || hasSubmitted) return;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    const fetchQuestions = async () => {
      try {
        const res = await fetch(`/api/assignments/${assignment.id}/questions?t=${Date.now()}`, {
          cache: "no-store",
          headers: {
            "Cache-Control": "no-cache, no-store, must-revalidate",
            Pragma: "no-cache",
          },
        });
        if (!res.ok) return;
        const data = await res.json();
        const newQs = data.questions as Question[];
        if (!newQs || !Array.isArray(newQs)) return;

        // So sánh sâu để phát hiện mọi thay đổi: nội dung, số câu, hình ảnh, lựa chọn, subQuestions...
        const currentQs = questionsRef.current;
        const isDifferent =
          newQs.length !== currentQs.length ||
          JSON.stringify(newQs) !== JSON.stringify(currentQs);

        if (isDifferent) {
          setQuestions(newQs);
        }
      } catch (err) {
        console.error("Error syncing questions in realtime:", err);
      }
    };

    // 1. Kênh Realtime kết hợp Broadcast siêu tốc và Postgres CDC
    const channelName = `assignment-sync-${assignment.id}`;
    const channel = supabase
      .channel(channelName)
      // Nhận broadcast tức thì từ Admin khi vừa bấm lưu/xóa/thêm (<50ms)
      .on("broadcast", { event: "questions_updated" }, () => {
        fetchQuestions();
      })
      // Nhận postgres CDC trực tiếp từ bảng questions
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "questions",
          filter: `assignment_id=eq.${assignment.id}`,
        },
        () => {
          fetchQuestions();
        }
      )
      .subscribe();

    // 2. Tự động đồng bộ ngay khi học sinh quay lại tab hoặc cửa sổ
    const handleFocus = () => fetchQuestions();
    const handleVisibilityChange = () => {
      if (!document.hidden) fetchQuestions();
    };
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // 3. Heartbeat polling nhẹ nhàng định kỳ mỗi 8s (đề phòng mạng lag tạm thời)
    const pollInterval = setInterval(fetchQuestions, 8000);

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      supabase.removeChannel(channel);
    };
  }, [assignment.id, sessionId, submitting, hasSubmitted]);

  const timeUp = hasTimer && remaining === 0;
  const locked = timeUp;
  const nonSectionQuestions = useMemo(() => getActualQuestions(questions), [questions]);
  const completedIds = useMemo(() => new Set(nonSectionQuestions
    .filter((question) => hasCompleteAnswer(question, answers[question.id], essayImages[question.id]))
    .map((question) => question.id)), [nonSectionQuestions, answers, essayImages]);
  const answeredCount = completedIds.size;
  const firstUnanswered = nonSectionQuestions.find((question) => !completedIds.has(question.id));

  const handleSubmit = useCallback(async () => {
    if (submitInFlight.current || !draftReady || !studentName || !sessionId) return;
    submitInFlight.current = true;
    setSubmitting(true);
    setSubmitError("");
    let submitted = false;
    try {
      const durationSeconds = Math.floor((Date.now() - startTime) / 1000);
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({ assignmentId: assignment.id, studentName, sessionId, answers, essayImages, durationSeconds }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.submissionId) {
        setSubmitError(res.status < 500 && data?.error ? data.error : "Chưa nộp được bài. Hãy kiểm tra kết nối rồi thử nộp lại.");
        return;
      }
      submitted = true;
      setHasSubmitted(true);
      try { localStorage.removeItem(draftKey); } catch (err) { console.warn("Unable to clear local assignment draft", err); }
      window.location.href = `/assignments/${assignment.id}/result?sid=${encodeURIComponent(data.submissionId)}`;
    } catch {
      setSubmitError("Chưa nộp được bài. Hãy kiểm tra kết nối rồi thử nộp lại.");
    } finally {
      if (!submitted) {
        submitInFlight.current = false;
        setSubmitting(false);
      }
    }
  }, [assignment.id, studentName, sessionId, draftReady, answers, essayImages, startTime, draftKey]);

  useEffect(() => {
    if (timeUp && draftReady && studentName && !hasAutoSubmitted.current) {
      hasAutoSubmitted.current = true;
      void handleSubmit();
    }
  }, [timeUp, draftReady, studentName, handleSubmit]);

  useEffect(() => {
    if (!sessionId || !studentName) return;
    let hasExited = false;
    const handleVC = () => {
      if (document.hidden && !hasSubmitted && !hasExited) {
        fetch("/api/student-sessions", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId, status: "exited" }) }).catch(e => e);
        hasExited = true;
      } else if (!document.hidden && hasExited && !hasSubmitted) {
        fetch("/api/student-sessions", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId, status: "active" }) }).catch(e => e);
        hasExited = false;
      }
    };
    const handleBU = () => {
      if (!hasSubmitted) fetch("/api/student-sessions", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId, status: "exited" }) }).catch(e=>e);
    };
    document.addEventListener("visibilitychange", handleVC);
    window.addEventListener("beforeunload", handleBU);
    return () => { document.removeEventListener("visibilitychange", handleVC); window.removeEventListener("beforeunload", handleBU); };
  }, [sessionId, studentName, hasSubmitted]);

  useEffect(() => {
    if (!sessionId || !studentName || hasSubmitted) return;

    const tick = () => {
      if (document.hidden) return;
      fetch("/api/student-sessions/activity", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      }).catch((e) => e);
    };

    // Send one heartbeat immediately and continue periodically while visible.
    tick();
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, [sessionId, studentName, hasSubmitted]);

  const setChoice = useCallback((questionId: string, value: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: value }));
    if (sessionId) {
      fetch("/api/student-sessions/activity", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId }) }).catch(e=>e);
    }
  }, [sessionId]);

  const handleSetEssayImageUploading = useCallback((qid: string, isUploading: boolean) => {
    setEssayImageUploading(prev => ({ ...prev, [qid]: isUploading }));
  }, []);

  const handleSetEssayImage = useCallback((qid: string, url: string | null) => {
    setEssayImages(prev => {
      if (!url) { const p = { ...prev }; delete p[qid]; return p; }
      return { ...prev, [qid]: url };
    });
  }, []);

  const scrollToQuestion = (questionId: string) => {
    const el = document.getElementById(`q-${questionId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleExitClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (answeredCount > 0) {
      setShowExitConfirm(true);
    } else {
      handleExitConfirm(false);
    }
  };

  const handleExitConfirm = async (saveProgress: boolean) => {
    if (saveProgress && sessionId) {
      try { await fetch("/api/student-sessions", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId, status: "exited" }) }); } catch(e){}
      localStorage.removeItem(`session-${assignment.id}`);
      localStorage.removeItem(`student-name-${assignment.id}`);
    } else {
      if (sessionId) {
        try { await fetch(`/api/student-sessions/${sessionId}`, { method: "DELETE" }); } catch(e){}
      }
      localStorage.removeItem(draftKey);
      localStorage.removeItem(`session-${assignment.id}`);
      localStorage.removeItem(`student-name-${assignment.id}`);
    }
    setShowExitConfirm(false);
    addToast({
      title: "Đã thoát bài làm",
      description: saveProgress ? "Tiến trình làm bài của bạn đã được lưu lại." : "Đã thoát khỏi trang bài làm.",
      variant: "info",
      duration: 3500,
    });
    router.push("/");
  };

  return (
    <main className={clsx(
      "min-h-[100dvh] transition-colors duration-500 font-sans relative",
      isDark ? "bg-[#000000] text-slate-100" : "bg-[#f5f5f7] text-slate-800"
    )}>
      {isDark && (
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-[-10%] left-[-5%] w-[45%] h-[45%] bg-blue-900/15 blur-[140px] rounded-full mix-blend-screen" />
          <div className="absolute bottom-[-10%] right-[-5%] w-[45%] h-[45%] bg-indigo-900/15 blur-[140px] rounded-full mix-blend-screen" />
        </div>
      )}

      <TabSwitchWarning sessionId={sessionId} />
      <AutoSaveIndicator lastSaveTime={lastSaveTime} isSaving={isSaving} isOnline={isOnline} />
      
      {/* Top Navigation */}
      <div className={clsx(
        "sticky top-0 z-40 transition-all duration-300",
        isDark ? "bg-[#161618]/85 border-b border-white/10 backdrop-blur-2xl shadow-[0_4px_24px_rgba(0,0,0,0.45)]" : "bg-white/80 border-b border-black/[0.05] backdrop-blur-2xl shadow-[0_4px_24px_rgba(0,0,0,0.03)]"
      )}>
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8">
          <div className="flex items-center justify-between gap-4 py-3 sm:py-3.5">
            <div className="flex-1 min-w-0 flex items-center gap-3">
              <div className={clsx("hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl shadow-sm bg-[#0066cc] text-white")}>
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <div className="min-w-0" suppressHydrationWarning>
                <h1 className={clsx("truncate text-sm sm:text-base font-extrabold tracking-tight", isDark ? "text-white" : "text-[#1d1d1f]")}>
                  {assignment.title}
                </h1>
                <p className={clsx("text-[11px] sm:text-xs font-medium truncate mt-0.5", isDark ? "text-slate-400" : "text-slate-500")}>
                  {assignment.subject} {assignment.grade && `• ${assignment.grade}`} {studentName && `• ${studentName}`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <button onClick={toggleTheme} className={clsx(
                "p-2 rounded-full transition-all duration-300 ease-spring hidden sm:block border",
                isDark ? "bg-white/5 border-white/10 text-amber-400 hover:bg-white/10" : "bg-black/[0.03] border-black/[0.05] text-slate-600 hover:bg-black/[0.06]"
              )}>
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              
              {isMounted && hasTimer && (
                <div className={clsx(
                  "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-bold tabular-nums shadow-sm transition-all duration-300 border",
                  remaining <= 300 
                    ? isDark ? "bg-rose-500/20 text-rose-400 border-rose-500/30 shadow-[0_0_20px_rgba(244,63,94,0.3)] animate-pulse" : "bg-rose-50 text-rose-700 border-rose-200 shadow-sm animate-pulse" 
                    : remaining <= 900 
                      ? isDark ? "bg-amber-500/20 text-amber-400 border-amber-500/30" : "bg-amber-50 text-amber-700 border-amber-200" 
                      : isDark ? "bg-white/5 border-white/10 text-slate-200" : "bg-black/[0.03] border-black/[0.05] text-slate-700"
                )}>
                  <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  {formatClock(remaining)}
                </div>
              )}
              
              <button
                onClick={handleExitClick}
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
        </div>

        {/* Global Progress Line */}
        <div className={clsx("h-[3px] w-full", isDark ? "bg-slate-800" : "bg-slate-100")}>
          <div
            className="h-full bg-[#0066cc] transition-all duration-700 ease-out"
            style={{ width: `${nonSectionQuestions.length > 0 ? (answeredCount / nonSectionQuestions.length) * 100 : 0}%` }}
          />
        </div>
      </div>

      {showExitConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-md" onClick={() => setShowExitConfirm(false)} />
          <div className={clsx("relative z-10 w-full max-w-sm rounded-[2rem] p-6 shadow-[0_8px_32px_rgba(0,0,0,0.12)] animate-in zoom-in-95 duration-200 border", isDark ? "bg-[#1d1d1f] border-white/5" : "bg-white/90 backdrop-blur-xl border-black/5")}>
            <div className="mb-6 flex flex-col items-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/20 text-amber-500 mb-4 ring-8 ring-amber-500/10">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <h3 className={clsx("text-[19px] font-bold tracking-[-0.01em] mb-1", isDark ? "text-white" : "text-slate-900")}>Thoát bài ngay?</h3>
              <p className={clsx("text-[15px]", isDark ? "text-slate-400" : "text-slate-500")}>Bạn đã làm {answeredCount}/{nonSectionQuestions.length} câu. Tiến trình có thể lưu lại được.</p>
            </div>
            <div className="space-y-3">
              <button onClick={() => handleExitConfirm(true)} className="w-full rounded-full bg-[#0066cc] hover:bg-[#005bb5] px-4 py-3.5 text-[15px] font-bold text-white transition-all shadow-sm hover:shadow-md active:scale-[0.98]">
                Lưu và thoát (Tiếp tục sau)
              </button>
              <button onClick={() => handleExitConfirm(false)} className={clsx("w-full rounded-full border px-4 py-3.5 text-[15px] font-bold transition-all active:scale-[0.98]", isDark ? "border-red-500/20 text-red-400 bg-red-500/10 hover:bg-red-500/20" : "border-red-200 text-red-600 bg-red-50 hover:bg-red-100")}>
                Xoá bài (Làm lại từ đầu)
              </button>
              <button onClick={() => setShowExitConfirm(false)} className={clsx("w-full rounded-full px-4 py-3.5 text-[15px] font-bold transition-all active:scale-[0.98]", isDark ? "text-slate-400 hover:text-white hover:bg-white/10" : "text-slate-500 hover:text-slate-800 hover:bg-slate-100")} >
                Hủy, quay lại bài
              </button>
            </div>
          </div>
        </div>
      )}

      {showSubmitConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-md" onClick={() => setShowSubmitConfirm(false)} />
          <div className={clsx("relative z-10 w-full max-w-sm rounded-[2rem] p-6 shadow-[0_8px_32px_rgba(0,0,0,0.12)] animate-in zoom-in-95 duration-200 border", isDark ? "bg-[#1d1d1f] border-white/5" : "bg-white/90 backdrop-blur-xl border-black/5")}>
            <div className="mb-6 flex flex-col items-center text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-500/20 text-[#0066cc] dark:text-blue-400 mb-4 ring-8 ring-blue-500/10">
                <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                </svg>
              </div>
              <h3 className={clsx("text-[19px] font-bold tracking-[-0.01em] mb-1", isDark ? "text-white" : "text-slate-900")}>Nộp bài tập?</h3>
              <p className={clsx("text-[15px] mb-3", isDark ? "text-slate-400" : "text-slate-500")}>
                Bạn có chắc chắn muốn nộp bài không? Hành động này không thể hoàn tác.
              </p>
              
              <div className={clsx("rounded-2xl p-3 w-full text-[13px] font-semibold text-center", isDark ? "bg-slate-800" : "bg-slate-50")}>
                <p className={isDark ? "text-slate-300" : "text-slate-700"}>
                  Đã làm: {answeredCount}/{nonSectionQuestions.length} câu
                </p>
                {answeredCount < nonSectionQuestions.length && (
                  <p className="text-rose-500 mt-1.5 font-bold">
                    ⚠️ Còn {nonSectionQuestions.length - answeredCount} câu chưa hoàn thành!
                  </p>
                )}
              </div>
            </div>
            <div className="space-y-3">
              <button 
                onClick={() => {
                  setShowSubmitConfirm(false);
                  void handleSubmit();
                }} 
                className="w-full rounded-full bg-[#0066cc] hover:bg-[#005bb5] px-4 py-3.5 text-[15px] font-bold text-white transition-all shadow-sm hover:shadow-md active:scale-[0.98]"
              >
                Xác nhận nộp bài
              </button>
              <button 
                onClick={() => {
                  setShowSubmitConfirm(false);
                  if (firstUnanswered) scrollToQuestion(firstUnanswered.id);
                }}
                className={clsx("w-full rounded-full px-4 py-3.5 text-[15px] font-bold transition-all active:scale-[0.98]", isDark ? "text-slate-400 hover:text-white hover:bg-white/10" : "text-slate-500 hover:text-slate-800 hover:bg-slate-100")}
              >
                {firstUnanswered ? "Xem câu chưa hoàn thành" : "Tiếp tục kiểm tra bài"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 py-6 sm:py-8 lg:py-10">
        <div className="grid gap-6 lg:gap-8 lg:grid-cols-[1fr,340px] items-start">
          
          <div className="space-y-4 sm:space-y-6 min-w-0 pb-20 lg:pb-0">
            {questions.map((q, idx) => {
              const questionNumber = questions.slice(0, idx + 1).filter(q2 => q2.type !== 'section').length;
              return (
                <AssignmentQuestion
                  key={q.id}
                  q={q}
                  idx={idx}
                  questionNumber={questionNumber}
                  answer={answers[q.id]}
                  essayImage={essayImages[q.id]}
                  essayImageUploading={essayImageUploading[q.id] || false}
                  locked={locked || !draftReady || submitting}
                  onSetChoice={setChoice}
                  onSetEssayImageUploading={handleSetEssayImageUploading}
                  onSetEssayImage={handleSetEssayImage}
                  theme={theme}
                />
              );
            })}

            <div className={clsx(
              "rounded-[2rem] border p-6 sm:p-8 text-center transition-all duration-300 shadow-[0_4px_20px_rgba(0,0,0,0.03)] mt-8",
              isDark ? "bg-[#1d1d1f]/80 backdrop-blur-xl border-white/5" : "bg-white/80 backdrop-blur-xl border-black/5"
            )}>
              <div className="mb-6">
                <div className="inline-flex items-center justify-center p-3 sm:p-4 rounded-full bg-[#0066cc]/10 text-[#0066cc] dark:bg-blue-500/20 dark:text-blue-400 mb-4">
                  <svg className="w-8 h-8 sm:w-10 sm:h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h3 className={clsx("text-[19px] sm:text-xl font-bold tracking-[-0.01em] mb-1", isDark ? "text-white" : "text-slate-900")}>Hoàn thành bài làm</h3>
                <p className={clsx("text-[15px] font-medium", isDark ? "text-slate-400" : "text-slate-500")}>
                  Đã làm <span className={clsx("font-bold", isDark ? "text-white" : "text-slate-900")}>{answeredCount}</span>/{nonSectionQuestions.length} câu
                </p>
                {answeredCount < nonSectionQuestions.length && !locked && (
                  <p className="mt-1 text-[14px] font-bold text-amber-500">Còn {nonSectionQuestions.length - answeredCount} câu chưa làm!</p>
                )}
                {submitError && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700 dark:text-rose-300">{submitError}</p>}
              </div>
              <button
                className={clsx(
                  "w-full sm:w-auto min-w-[200px] rounded-full px-8 py-4 text-[15px] sm:text-base font-bold transition-all duration-300 shadow-sm active:scale-[0.98]",
                  !draftReady || submitting || (locked && !submitError)
                    ? isDark ? "cursor-not-allowed bg-slate-700 text-slate-500 shadow-none border border-slate-600" : "cursor-not-allowed bg-slate-100 text-slate-400 shadow-none"
                    : "bg-[#0066cc] text-white hover:bg-[#005bb5] hover:shadow-md"
                )}
                type="button"
                disabled={!draftReady || submitting || (locked && !submitError)}
                onClick={() => { if (locked) void handleSubmit(); else setShowSubmitConfirm(true); }}
              >
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Đang nộp bài...
                  </span>
                ) : submitError ? "Thử nộp lại" : locked ? "Đã khóa" : !draftReady ? "Đang tải bản nháp…" : "Nộp bài ngay"}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-6 lg:sticky lg:top-24 lg:max-h-[calc(100vh-6rem)]">
            
            {/* Realtime Vietnam Clock */}
            {isMounted && (
              <div className={clsx("rounded-[2.25rem] border p-5 text-center shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)] relative overflow-hidden backdrop-blur-2xl transition-all", isDark ? "bg-[#18181b]/80 border-white/10" : "bg-white/80 border-white/80")}>
                <div className="absolute top-0 right-0 p-3 opacity-15 text-[#0066cc] dark:text-[#2997ff]">
                  <Clock className="w-16 h-16" />
                </div>
                <p className={clsx("text-xs font-bold uppercase tracking-widest relative z-10", isDark ? "text-blue-400" : "text-[#0066cc]")}>Giờ chuẩn Việt Nam</p>
                <p className={clsx("mt-1.5 font-mono text-[1.75rem] font-extrabold tabular-nums relative z-10 tracking-tight", isDark ? "text-white" : "text-[#1d1d1f]")}>
                  {formatVietnamTime(currentVietnamTime)}
                </p>
              </div>
            )}

            {/* Timer Panel */}
            {isMounted && hasTimer && (
              <div className={clsx(
                "rounded-[2.25rem] border p-6 text-center transition-all duration-500 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)] backdrop-blur-2xl",
                timeUp 
                  ? isDark ? "border-rose-500/30 bg-rose-500/10 shadow-[0_0_24px_rgba(244,63,94,0.2)]" : "border-rose-200 bg-rose-50"
                  : remaining <= 300 
                    ? isDark ? "border-rose-500/30 bg-rose-500/10 animate-pulse" : "border-rose-200 bg-rose-50 animate-pulse"
                    : remaining <= 900 
                      ? isDark ? "border-amber-500/30 bg-amber-500/10" : "border-amber-200 bg-amber-50"
                      : isDark ? "border-white/10 bg-[#18181b]/80" : "border-white/80 bg-white/80"
              )}>
                <p className={clsx(
                  "text-[10px] font-bold uppercase tracking-[0.2em] mb-2",
                  timeUp || remaining <= 300 ? "text-rose-500" : remaining <= 900 ? "text-amber-500" : isDark ? "text-slate-400" : "text-slate-500"
                )}>
                  Thời gian còn lại
                </p>
                <p className={clsx(
                  "font-mono text-5xl font-extrabold tabular-nums tracking-tight",
                  timeUp || remaining <= 300 ? "text-rose-500 drop-shadow-[0_0_12px_rgba(244,63,94,0.4)]" : remaining <= 900 ? "text-amber-500" : isDark ? "text-white" : "text-[#1d1d1f]"
                )}>
                  {formatClock(remaining)}
                </p>
                {timeUp && <p className="mt-2 text-sm font-bold text-rose-500 animate-pulse">Đã hết giờ làm bài!</p>}
                
                {!timeUp && hasTimer && (
                  <div className={clsx("mt-5 h-2 w-full rounded-full overflow-hidden shadow-inner", isDark ? "bg-white/5" : "bg-black/5")}>
                    <div
                      className={clsx(
                        "h-full rounded-full transition-all duration-1000 ease-linear",
                        remaining <= 300 ? "bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.6)]" : remaining <= 900 ? "bg-amber-500" : "bg-[#0066cc]"
                      )}
                      style={{ width: `${(remaining / ((assignment.durationMinutes ?? 1) * 60)) * 100}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Question Map */}
            <div className={clsx("rounded-[2.25rem] border p-5 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)] backdrop-blur-2xl flex-1 min-h-0 flex flex-col", isDark ? "bg-[#18181b]/80 border-white/10" : "bg-white/80 border-white/80")}>
              <div className="flex items-center justify-between mb-4 shrink-0">
                <p className={clsx("text-xs font-bold uppercase tracking-wider", isDark ? "text-slate-400" : "text-slate-500")}>Bản đồ câu hỏi</p>
                <span className={clsx("text-xs font-bold px-3 py-1 rounded-full border", isDark ? "bg-white/5 text-slate-300 border-white/10" : "bg-black/[0.03] text-slate-700 border-black/[0.05]")}>
                  {answeredCount}/{nonSectionQuestions.length}
                </span>
              </div>
              
              <div className="grid grid-cols-5 gap-2 overflow-y-auto pr-1 pb-2 scrollbar-thin flex-1 min-h-0">
                {nonSectionQuestions.map((q, idx) => {
                  const done = completedIds.has(q.id);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => scrollToQuestion(q.id)}
                      className={clsx(
                        "flex h-10 w-full items-center justify-center rounded-xl text-xs sm:text-[13px] font-bold transition-all duration-200 relative overflow-hidden active:scale-95",
                        done
                          ? "bg-[#0066cc] text-white shadow-md shadow-blue-500/25 hover:bg-[#005bb5] hover:scale-105"
                          : isDark 
                            ? "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200 border border-white/5" 
                            : "bg-black/[0.02] text-slate-600 border border-black/[0.05] hover:border-[#0066cc]/40 hover:bg-[#0066cc]/5 hover:text-[#0066cc]"
                      )}
                    >
                      {/* Active indicator dot */}
                      {done && <div className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-white/70" />}
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {nonSectionQuestions.length > 0 && (
                <div className="mt-4 pt-4 border-t border-black/[0.05] dark:border-white/5 flex flex-wrap justify-center gap-4 text-[11px] font-bold shrink-0">
                  <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-md bg-[#0066cc] shadow-sm" />Đã làm</span>
                  <span className="flex items-center gap-1.5"><span className={clsx("h-3 w-3 rounded-md border", isDark ? "bg-white/5 border-white/10" : "bg-black/[0.03] border-black/[0.05]")} />Chưa làm</span>
                </div>
              )}
            </div>

          </div>
        </div>
      </div>

      <Footer className="mt-12" />
      
      {/* Mobile Floating Question Map Button */}
      {!hasSubmitted && !locked && (
        <div className="fixed bottom-5 right-5 lg:hidden z-30">
          <button
            onClick={() => setShowMobileQuestionMap(true)}
            className="flex items-center gap-2 px-4 py-3 rounded-full bg-[#0066cc] text-white font-bold text-xs shadow-lg shadow-blue-500/30 active:scale-95 transition-all border border-blue-400/20"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
            <span>Câu hỏi ({answeredCount}/{nonSectionQuestions.length})</span>
          </button>
        </div>
      )}

      {/* Mobile Question Map Drawer */}
      {showMobileQuestionMap && (
        <div className="fixed inset-0 z-[90] lg:hidden animate-fade-in">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-md transition-opacity"
            onClick={() => setShowMobileQuestionMap(false)}
          />
          <div className={clsx(
            "fixed inset-x-0 bottom-0 max-h-[80vh] rounded-t-[2rem] p-6 shadow-2xl overflow-y-auto flex flex-col border-t transition-transform animate-slide-up",
            isDark ? "bg-[#1d1d1f] border-white/10 text-white" : "bg-white border-black/5 text-slate-900"
          )}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-base">Danh sách câu hỏi</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Đã làm: {answeredCount}/{nonSectionQuestions.length} câu</p>
              </div>
              <button
                onClick={() => setShowMobileQuestionMap(false)}
                className="p-2 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-5 sm:grid-cols-6 gap-2.5 my-2">
              {nonSectionQuestions.map((q, idx) => {
                const done = completedIds.has(q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      scrollToQuestion(q.id);
                      setShowMobileQuestionMap(false);
                    }}
                    className={clsx(
                      "flex h-11 w-full items-center justify-center rounded-xl text-sm font-bold transition-all relative overflow-hidden active:scale-95",
                      done
                        ? "bg-[#0066cc] text-white shadow-sm"
                        : isDark
                          ? "bg-white/5 text-slate-300 border border-white/10"
                          : "bg-slate-100 text-slate-600 border border-slate-200"
                    )}
                  >
                    {done && <div className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-white" />}
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-around text-xs font-semibold">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-md bg-[#0066cc]" />Đã làm</span>
              <span className="flex items-center gap-1.5"><span className={clsx("h-3 w-3 rounded-md border", isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200")} />Chưa làm</span>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
