import { useEffect } from "react";
import { SESSION_HEARTBEAT_MS } from "@/lib/sessionTime";

export function useExitTracker(sessionId: string | null, paused: boolean) {
  useEffect(() => {
    if (!sessionId || paused) return;
    let disposed = false;
    let pending = false;
    let closed = false;
    let present = !document.hidden;
    let queued = false;
    const headers = { "Content-Type": "application/json" };

    async function report() {
      if (disposed || closed) return;
      if (pending) {
        queued = true;
        return;
      }
      pending = true;
      try {
        if (!present) {
          const response = await fetch("/api/student-sessions", {
            method: "PUT", keepalive: true, headers, body: JSON.stringify({ sessionId, status: "exited" }),
            signal: AbortSignal.timeout(8000),
          });
          if (!response.ok) throw new Error(`Exit status ${response.status}`);
          return;
        }

        const heartbeat = await fetch("/api/student-sessions/activity", {
          method: "PATCH", headers, body: JSON.stringify({ sessionId }), signal: AbortSignal.timeout(8000),
        });
        if (!heartbeat.ok) throw new Error(`Heartbeat status ${heartbeat.status}`);
        const { active } = await heartbeat.json();
        if (active !== false || disposed || !present) return;
        const resumed = await fetch("/api/student-sessions", {
          method: "PUT", headers, body: JSON.stringify({ sessionId, status: "active" }), signal: AbortSignal.timeout(8000),
        });
        if (resumed.status === 404) closed = true;
        else if (!resumed.ok) throw new Error(`Resume status ${resumed.status}`);
        else closed = Boolean((await resumed.json()).skipped);
      } catch (error) {
        console.warn("Could not update work presence:", error);
      } finally {
        pending = false;
        if (queued) {
          queued = false;
          void report();
        }
      }
    }

    function setPresence(next: boolean) {
      if (present === next) return;
      present = next;
      void report();
    }
    const onVisibility = () => setPresence(!document.hidden);
    const onPageHide = () => setPresence(false);
    const onPageShow = () => setPresence(!document.hidden);
    const onOnline = () => { if (present) void report(); };

    if (present) void report();
    const timer = window.setInterval(onOnline, SESSION_HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, [sessionId, paused]);
}
