import { useCallback, useEffect, useState } from "react";

type DeadlineSample = { sessionId: string; remainingMs: number; sampledAt: number };

export function useAssignmentTimer(sessionId: string | null, enabled: boolean) {
  const [sample, setSample] = useState<DeadlineSample | null>(null);
  const [now, setNow] = useState(0);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const refreshDeadline = useCallback(() => setRetry((value) => value + 1), []);

  useEffect(() => {
    if (!enabled || !sessionId) return;
    let stopped = false;
    let request: AbortController | null = null;
    const read = async () => {
      if (request || stopped) return;
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(`/api/student-sessions/check-deadline?sessionId=${encodeURIComponent(sessionId)}`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Deadline request failed (${response.status})`);
        const data = await response.json();
        const fallback = Date.parse(data.deadlineAt) - (Date.parse(data.currentTime) || Date.now());
        const remainingMs = typeof data.remainingSeconds === "number" ? data.remainingSeconds * 1000 : fallback;
        if (!Number.isFinite(remainingMs)) throw new Error("Missing session deadline");
        if (!stopped) {
          const sampledAt = performance.now();
          setNow(sampledAt);
          setSample({ sessionId, remainingMs: Math.max(0, remainingMs), sampledAt });
          setFailed(false);
        }
      } catch {
        if (!stopped) setFailed(true);
      } finally {
        window.clearTimeout(timeout);
        request = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setNow(performance.now());
        void read();
      }
    };
    void read();
    const polling = window.setInterval(() => void read(), 15_000);
    const ticker = window.setInterval(() => setNow(performance.now()), 1000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      request?.abort();
      window.clearInterval(polling);
      window.clearInterval(ticker);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, retry, sessionId]);

  const remaining = enabled && sample?.sessionId === sessionId
    ? Math.max(0, Math.ceil((sample.remainingMs - Math.max(0, now - sample.sampledAt)) / 1000))
    : null;
  return { remaining, timeUp: remaining === 0, deadlineError: failed && remaining === null, refreshDeadline };
}
