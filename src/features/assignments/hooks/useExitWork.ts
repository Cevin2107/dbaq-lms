"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toast";

export async function saveWorkDraft(sessionId: string, answers: Record<string, string>) {
  if (!Object.keys(answers).length) return;
  const response = await fetch(`/api/student-sessions/${sessionId}/draft`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ draftAnswers: answers }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Draft save failed (${response.status})`);
}

export function useExitWork({ assignmentId, sessionId, draftKey, flushDraft }: {
  assignmentId: string;
  sessionId: string | null;
  draftKey: string;
  flushDraft: () => Promise<void>;
}) {
  const router = useRouter();
  const { addToast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"save" | "discard" | null>(null);
  const [error, setError] = useState("");
  const pending = useRef(false);

  async function exit(save: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(save ? "save" : "discard");
    setError("");
    try {
      if (save) {
        await flushDraft();
        if (!sessionId) throw new Error("Missing work session");
        const response = await fetch("/api/student-sessions", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, status: "exited" }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`Pause failed (${response.status})`);
        if ((await response.json()).skipped) throw new Error("Work session is already submitted");
      } else if (sessionId) {
        const response = await fetch(`/api/student-sessions/${sessionId}`, {
          method: "DELETE",
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok && response.status !== 404) throw new Error(`Discard failed (${response.status})`);
      }
    } catch {
      setError(save
        ? "Chưa lưu được bản nháp lên hệ thống. Câu trả lời vẫn còn trên màn hình. Hãy thử lại hoặc tiếp tục làm bài."
        : "Chưa xóa được bản nháp. Bài làm vẫn đang mở để bạn có thể thử lại hoặc tiếp tục.");
      pending.current = false;
      setBusy(null);
      return;
    }

    try {
      if (!save) localStorage.removeItem(draftKey);
      localStorage.removeItem(`session-${assignmentId}`);
      localStorage.removeItem(`student-name-${assignmentId}`);
    } catch (cause) {
      console.warn("Unable to clear the local work session", cause);
    }
    addToast({ title: save ? "Đã lưu bản nháp" : "Đã xóa bản nháp", variant: "info" });
    router.push("/");
  }

  return {
    open, busy, error, exit,
    show: () => { setError(""); setOpen(true); },
    close: () => { if (!pending.current) setOpen(false); },
  };
}
