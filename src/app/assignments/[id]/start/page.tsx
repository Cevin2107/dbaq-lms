"use client";

import { useConfirmation } from "@/components/ui/Confirmation";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, CalendarClock, Check, Clock3, Copy, FileClock, LogIn, Trophy, UserRound, Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Footer } from "@/components/Footer";
import { MathText } from "@/components/MathText";
import { isAssignmentClosed } from "@/features/assignments/assignmentStatus";
import type { Assignment } from "@/lib/types";

const vietnamDate = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
type Draft = { id: string; started_at: string };
type DraftCheck = { key: string; draft: Draft | null; failed?: boolean };

export default function StartAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const askConfirmation = useConfirmation();
  const [assignmentId, setAssignmentId] = useState("");
  const router = useRouter();
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [studentName, setStudentName] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [checkingUser, setCheckingUser] = useState(true);
  const [availability, setAvailability] = useState<"loading" | "ready" | "missing" | "failed">("loading");
  const [check, setCheck] = useState<DraftCheck | null>(null);
  const [retry, setRetry] = useState(0);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [shared, setShared] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const pending = useRef(false);
  const name = studentName.trim();
  const draftKey = `${assignmentId}:${name}`;
  const draft = check?.key === draftKey ? check.draft : null;
  const checkFailed = check?.key === draftKey && check.failed;
  const checkingDraft = availability === "ready" && name.length >= 2 && check?.key !== draftKey;
  const closed = isAssignmentClosed(assignment?.dueAt, now);
  useEffect(() => { void params.then(({ id }) => setAssignmentId(id)); }, [params]);

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function lookupUser() {
      try {
        const { createSupabaseBrowserClient } = await import("@/lib/supabaseClient");
        const { data } = await createSupabaseBrowserClient().auth.getUser();
        if (!cancelled && data.user) {
          setSignedIn(true);
          setStudentName(data.user.user_metadata?.full_name || data.user.email || "Học sinh");
        }
      } catch (error) {
        console.error("Could not check student sign-in", error);
      } finally {
        if (!cancelled) setCheckingUser(false);
      }
    }
    void lookupUser();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!assignmentId) return;
    const controller = new AbortController();
    setAvailability("loading");
    fetch(`/api/assignments/${assignmentId}`, { signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) { setAvailability("missing"); return; }
        if (!response.ok) throw new Error("Could not load assignment");
        setAssignment(await response.json());
        setAvailability("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setAvailability("failed");
      });
    return () => controller.abort();
  }, [assignmentId, retry]);

  useEffect(() => {
    if (checkingUser || availability !== "ready" || name.length < 2 || closed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const query = new URLSearchParams({ assignmentId, studentName: name, findIncomplete: "true" });
      try {
        const response = await fetch(`/api/student-sessions?${query}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Could not check draft");
        const result = await response.json();
        if (!controller.signal.aborted) setCheck({ key: draftKey, draft: result.hasIncomplete ? result.session : null });
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error(error);
          setCheck({ key: draftKey, draft: null, failed: true });
        }
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [assignmentId, name, draftKey, availability, checkingUser, closed, retry]);

  async function start() {
    if (pending.current || !assignment || checkingUser || checkingDraft || checkFailed || name.length < 2 ||
        isAssignmentClosed(assignment.dueAt, Date.now())) return;
    pending.current = true;
    setWorking(true);
    setError("");
    try {
      const response = await fetch("/api/student-sessions", {
        method: draft ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft ? { sessionId: draft.id, status: "active" } : {
          assignmentId, studentName: name, status: "active", isGuest: !signedIn,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Không thể mở bài làm.");
      const sessionId = draft?.id ?? result.sessionId;
      if (!sessionId) throw new Error("Không tìm thấy phiên làm bài.");
      localStorage.setItem(`session-${assignmentId}`, sessionId);
      localStorage.setItem(`student-name-${assignmentId}`, name);
      if (signedIn) localStorage.removeItem(`is-guest-${assignmentId}`);
      else localStorage.setItem(`is-guest-${assignmentId}`, "true");
      router.push(`/assignments/${assignmentId}`);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Không thể mở bài làm.");
      setWorking(false);
      pending.current = false;
    }
  }

  async function discard() {
    if (!draft || pending.current || !(await askConfirmation("Bỏ bài làm đang dở? Các câu trả lời chưa nộp sẽ bị xóa."))) return;
    pending.current = true;
    setWorking(true);
    setError("");
    try {
      const response = await fetch(`/api/student-sessions/${draft.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Chưa bỏ được bài đang dở. Hãy thử lại.");
      setCheck({ key: draftKey, draft: null });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Chưa bỏ được bài đang dở.");
    } finally {
      setWorking(false);
      pending.current = false;
    }
  }

  const deadline = Date.parse(assignment?.dueAt ?? "");
  const draftStarted = Date.parse(draft?.started_at ?? "");
  const isQuiz = assignment?.type === "QUIZ";
  const subject = [assignment?.subject, assignment?.grade].filter(Boolean).join(" · ");
  const details = assignment ? [
    ...(assignment.durationMinutes ? [{ label: "Thời gian làm", value: `${assignment.durationMinutes} phút`, icon: Clock3 }] : []),
    ...(Number.isFinite(deadline) ? [{ label: "Hạn nộp", value: vietnamDate.format(deadline), icon: CalendarClock }] : []),
    ...(!assignment.hideScore ? [{ label: "Điểm tối đa", value: `${assignment.totalScore} điểm`, icon: Trophy }] : []),
  ] : [];
  return (
    <div className="flex min-h-dvh flex-col bg-[#f5f5f7] bg-[radial-gradient(ellipse_at_12%_5%,#dfeaff_0%,transparent_48%)] dark:bg-black dark:bg-[radial-gradient(ellipse_at_12%_5%,#102345_0%,transparent_48%)]">
      <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-4 pb-10 pt-5 sm:px-6 sm:pb-16 sm:pt-9 md:px-8 lg:pt-12">
        <nav aria-label="Điều hướng bài tập" className="mx-auto mb-4 flex max-w-[1156px] flex-wrap items-center justify-between gap-2 sm:mb-6">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full pr-3 text-sm font-semibold text-[#0066cc] transition-colors hover:text-[#004d99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066cc] dark:text-blue-300 dark:hover:text-blue-100">
            <ArrowLeft className="size-4" aria-hidden /> Danh sách bài
          </Link>
          <Button variant="outline" disabled={availability !== "ready"} className="min-h-10 border-white/70 bg-white/70 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80" onClick={async () => {
            try { await navigator.clipboard.writeText(window.location.href); setShared(true); }
            catch { setError("Không thể sao chép link."); }
          }}>
            {shared ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            <span aria-live="polite">{shared ? "Đã sao chép" : "Sao chép link"}</span>
          </Button>
        </nav>

        <div className="mx-auto grid min-w-0 max-w-[1156px] gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,0.48fr)]">
          <section aria-labelledby="assignment-title" className="relative isolate flex min-h-[16rem] min-w-0 flex-col justify-between gap-8 overflow-hidden rounded-[2rem] border border-blue-300/20 bg-[#061735] p-5 text-white shadow-[0_18px_60px_-26px_rgba(0,39,111,0.72)] sm:min-h-[23rem] sm:p-8 lg:min-h-[28rem] lg:p-10">
            <Image src="/assignment-start-hero.webp" alt="" fill priority unoptimized
              className="-z-20 object-cover object-[60%_52%] sm:object-center" />
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-r from-[#06152e]/95 via-[#06152e]/70 to-[#06152e]/15 sm:via-[#06152e]/55 sm:to-transparent" />
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-2/5 bg-gradient-to-t from-[#06152e]/90 to-transparent" />
            <div className="min-w-0 lg:my-auto">
              <p className="inline-flex min-h-8 items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 text-xs font-semibold text-blue-100 backdrop-blur-xl">
                {isQuiz ? <Zap className="size-3.5" aria-hidden /> : <BookOpen className="size-3.5" aria-hidden />}
                {isQuiz ? "Quiz" : "Bài tập"}
              </p>
              <h1 id="assignment-title" className="mt-4 max-w-[28rem] text-balance break-words text-[clamp(1.75rem,4.2vw,3.15rem)] font-bold leading-[1.12] tracking-[-0.035em] sm:mt-5">
                <MathText text={assignment?.title || "Thông tin bài tập"} />
              </h1>
              {subject && <p className="mt-3 text-sm font-medium text-blue-100 sm:text-base">{subject}</p>}
            </div>

            {details.length > 0 && <dl className="flex flex-wrap gap-2.5">
              {details.map(({ label, value, icon: Icon }) => (
                <div key={label} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-white/15 bg-[#0b2449]/85 px-3 py-2.5 shadow-sm backdrop-blur-xl">
                  <Icon className="size-4 shrink-0 text-sky-200" aria-hidden />
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-blue-100">{label}</dt>
                    <dd className="break-words text-sm font-semibold tabular-nums">{value}</dd>
                  </div>
                </div>
              ))}
            </dl>}
          </section>

          <section aria-labelledby="assignment-start-title" className="flex min-w-0 flex-col justify-center gap-5 rounded-[2rem] border border-white/80 bg-white/85 p-5 shadow-[0_14px_42px_-28px_rgba(15,23,42,0.35)] backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/85 sm:p-7 lg:p-8">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-[1.25rem] bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300">
                <UserRound className="size-5" aria-hidden />
              </span>
              <h2 id="assignment-start-title" className="text-lg font-bold tracking-tight text-slate-950 dark:text-white sm:text-xl">Chuẩn bị làm bài</h2>
            </div>
            {error && <p role="alert" className="rounded-2xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">{error}</p>}
            {availability === "loading" || (availability === "ready" && checkingUser && !closed) ? (
              <div role="status" className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
                <div aria-hidden="true" className="mb-3 space-y-2 motion-safe:animate-pulse">
                  <div className="h-3 w-3/5 rounded-full bg-slate-200 dark:bg-white/15" />
                  <div className="h-3 w-2/5 rounded-full bg-slate-200 dark:bg-white/15" />
                </div>
                {availability === "loading" ? "Đang tải thông tin bài…" : "Đang kiểm tra tài khoản…"}
              </div>
            ) : availability === "missing" ? <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Bài tập hiện không khả dụng.</p>
              : availability === "failed" ? <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Thử tải lại bài</Button>
              : closed ? <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">Bài tập đã hết hạn làm.</p>
              : <form className="min-w-0 space-y-4" onSubmit={(event) => { event.preventDefault(); void start(); }}>
                {signedIn ? (
                  <div className="rounded-[1.25rem] border border-slate-200 bg-slate-50/80 px-4 py-3.5 dark:border-white/10 dark:bg-white/5">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Làm bài với tên</p>
                    <p className="mt-0.5 break-words font-semibold text-slate-950 dark:text-white">{name}</p>
                  </div>
                ) : <label className="block text-sm font-semibold text-slate-900 dark:text-slate-100">Họ và tên
                  <input autoComplete="name" placeholder="Nhập họ và tên của bạn" required minLength={2} disabled={working}
                    value={studentName} onChange={(event) => { setStudentName(event.target.value); setError(""); setCheck(null); }}
                    className="mt-1.5 min-h-12 w-full rounded-[1.25rem] border border-slate-200 bg-slate-50/80 px-4 text-base outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-white/5" />
                </label>}
                {checkingDraft && <p role="status" className="text-sm text-slate-600 dark:text-slate-400">Đang kiểm tra bài làm đang dở…</p>}
                {checkFailed && <div className="space-y-2 rounded-2xl bg-rose-50 p-3 dark:bg-rose-950/50">
                  <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Chưa kiểm tra được bài đang dở.</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => { setCheck(null); setRetry((value) => value + 1); }}>Thử lại</Button>
                </div>}
                {draft && <div className="flex items-start gap-3 rounded-2xl bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
                  <FileClock className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div>
                    <p className="font-semibold">Có bài làm đang dở</p>
                    {Number.isFinite(draftStarted) && <p className="mt-0.5 text-xs">Bắt đầu lúc {vietnamDate.format(draftStarted)}</p>}
                  </div>
                </div>}
                <Button type="submit" variant="brand" size="lg" className="min-h-12 w-full justify-between px-5" loading={working}
                  disabled={name.length < 2 || checkingDraft || checkFailed}>
                  {draft ? "Tiếp tục bài làm" : "Bắt đầu làm bài"} <ArrowRight className="size-4" aria-hidden />
                </Button>
                {draft && <Button type="button" variant="ghost" className="w-full text-rose-700 dark:text-rose-300" disabled={working} onClick={discard}>Bỏ bài đang dở</Button>}
                {!signedIn && <Link href={`/login?redirect=${encodeURIComponent(`/assignments/${assignmentId}/start`)}`}
                  className="flex min-h-10 items-center justify-center gap-2 rounded-full text-sm font-semibold text-[#0066cc] hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066cc] dark:text-blue-300 dark:hover:bg-blue-950/40">
                  <LogIn className="size-4" aria-hidden /> Đăng nhập để lưu lịch sử
                </Link>}
              </form>}
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
