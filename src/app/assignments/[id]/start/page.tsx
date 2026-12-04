"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Copy, LogIn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Footer } from "@/components/Footer";
import { MathText } from "@/components/MathText";
import { isAssignmentClosed } from "@/features/assignments/assignmentStatus";
import type { Assignment } from "@/lib/types";

const vietnamDate = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
type Draft = { id: string; started_at: string };
type DraftCheck = { key: string; draft: Draft | null; failed?: boolean };

export default function StartAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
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
    if (!draft || pending.current || !window.confirm("Bỏ bài làm đang dở? Các câu trả lời chưa nộp sẽ bị xóa.")) return;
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
  return (
    <div className="flex min-h-dvh flex-col bg-[#f5f5f7] dark:bg-black">
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 py-6 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full text-sm font-semibold text-[#0066cc] dark:text-blue-300"><ArrowLeft className="size-4" aria-hidden /> Danh sách bài</Link>
          <Button variant="outline" size="sm" disabled={availability !== "ready"} onClick={async () => {
            try { await navigator.clipboard.writeText(window.location.href); setShared(true); }
            catch { setError("Không thể sao chép link."); }
          }}><Copy className="size-4" /> {shared ? "Đã sao chép" : "Sao chép link"}</Button>
        </div>
        <section className="space-y-4 rounded-[2rem] border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1d1d1f] sm:p-7">
          <div>
            <p className="text-xs font-semibold text-[#0066cc] dark:text-blue-300">{assignment?.type === "QUIZ" ? "Quiz" : "Bài tập"}</p>
            <h1 className="mt-1 break-words text-2xl font-bold tracking-tight"><MathText text={assignment?.title || "Chuẩn bị làm bài"} /></h1>
            {assignment && <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
              <span>{assignment.subject}{assignment.grade ? ` · ${assignment.grade}` : ""}</span>
              {assignment.durationMinutes && <span>{assignment.durationMinutes} phút</span>}
              {Number.isFinite(deadline) && <span>Hạn {vietnamDate.format(deadline)}</span>}
              {!assignment.hideScore && <span>{assignment.totalScore} điểm</span>}
            </p>}
          </div>
          {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">{error}</p>}
          {availability === "loading" ? <p role="status" className="text-sm">Đang tải thông tin bài…</p>
            : availability === "missing" ? <p role="status" className="text-sm">Bài tập hiện không khả dụng.</p>
            : availability === "failed" ? <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Thử tải lại bài</Button>
            : closed ? <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Bài tập đã hết hạn làm.</p>
            : checkingUser ? <p role="status" className="text-sm">Đang kiểm tra tài khoản…</p>
            : <form className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10" onSubmit={(event) => { event.preventDefault(); void start(); }}>
              {signedIn ? <p className="text-sm text-slate-600 dark:text-slate-400">Làm bài với tên <strong className="text-slate-950 dark:text-white">{name}</strong>.</p> : (
                <>
                  <label className="block text-sm font-semibold">Họ và tên
                    <input autoComplete="name" required minLength={2} disabled={working} value={studentName} onChange={(event) => { setStudentName(event.target.value); setError(""); setCheck(null); }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 dark:border-white/10" />
                  </label>
                  <Link href={`/login?redirect=${encodeURIComponent(`/assignments/${assignmentId}/start`)}`}
                    className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#0066cc] hover:underline dark:text-blue-300"><LogIn className="size-4" /> Đăng nhập để lưu lịch sử</Link>
                </>
              )}
              {checkingDraft && <p role="status" className="text-sm">Đang kiểm tra bài làm đang dở…</p>}
              {checkFailed && <div className="space-y-2"><p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Chưa kiểm tra được bài đang dở.</p>
                <Button type="button" variant="outline" onClick={() => { setCheck(null); setRetry((value) => value + 1); }}>Thử lại</Button></div>}
              {draft && <div className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900 dark:bg-blue-950/60 dark:text-blue-200">
                <p className="font-semibold">Có bài làm đang dở</p>
                <p>Bắt đầu lúc {vietnamDate.format(new Date(draft.started_at))}</p>
              </div>}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="brand" loading={working} disabled={name.length < 2 || checkingDraft || checkFailed}>
                  {draft ? "Tiếp tục bài làm" : "Bắt đầu làm bài"} <ArrowRight className="size-4" aria-hidden />
                </Button>
                {draft && <Button type="button" variant="outline" disabled={working} onClick={discard}>Bỏ bài đang dở</Button>}
              </div>
            </form>}
        </section>
      </main>
      <Footer />
    </div>
  );
}
