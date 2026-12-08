export type SessionTimingLike = {
  status?: "active" | "exited" | "submitted" | string;
  started_at?: string | null;
  last_activity_at?: string | null;
  deadline_at?: string | null;
  submission_id?: string | null;
  active_since?: string | null;
  active_duration_seconds?: number | null;
  draft_answers?: Record<string, unknown> | null;
};

export const SESSION_HEARTBEAT_MS = 15_000;
export const SESSION_PRESENCE_TIMEOUT_MS = 45_000;

const timestamp = (value?: string | null) => value ? Date.parse(value) : NaN;

export function getSessionPresenceRemainingMs(session: SessionTimingLike, nowMs = Date.now()) {
  if (session.status !== "active" || session.submission_id) return 0;
  const last = timestamp(session.last_activity_at || session.started_at);
  const deadline = timestamp(session.deadline_at);
  if (!Number.isFinite(last)) return 0;
  return Math.max(0, Math.min(last + SESSION_PRESENCE_TIMEOUT_MS, Number.isFinite(deadline) ? deadline : Infinity) - nowMs);
}

export function getSessionPresenceStatus(session: SessionTimingLike, nowMs = Date.now()) {
  if (session.status === "submitted" || session.submission_id) return "submitted";
  return getSessionPresenceRemainingMs(session, nowMs) > 0 ? "active" : "exited";
}

function getSessionMeta(session: SessionTimingLike) {
  const draftAnswers = session.draft_answers && typeof session.draft_answers === "object"
    ? session.draft_answers as Record<string, unknown>
    : {};
  const meta = draftAnswers.__sessionMeta && typeof draftAnswers.__sessionMeta === "object"
    ? draftAnswers.__sessionMeta as { activeSince?: string | null; activeDurationSeconds?: number | null }
    : {};

  return {
    activeSince: session.active_since ?? meta.activeSince ?? null,
    activeDurationSeconds: session.active_duration_seconds ?? meta.activeDurationSeconds ?? 0,
  };
}

export function getSessionDurationSeconds(session: SessionTimingLike, nowMs = Date.now()): number {
  const { activeSince, activeDurationSeconds } = getSessionMeta(session);
  const recorded = Number(activeDurationSeconds);
  const accumulated = Number.isFinite(recorded) ? Math.max(0, Math.floor(recorded)) : 0;
  if (session.status !== "active") return accumulated;

  const started = timestamp(activeSince || session.started_at);
  if (!Number.isFinite(started)) return accumulated;
  const last = timestamp(session.last_activity_at || session.started_at);
  const deadline = timestamp(session.deadline_at);
  const confirmedEnd = Number.isFinite(last) ? last : started;
  const end = Math.min(nowMs < confirmedEnd + SESSION_PRESENCE_TIMEOUT_MS ? nowMs : confirmedEnd,
    Number.isFinite(deadline) ? deadline : Infinity);
  return accumulated + Math.max(0, Math.floor((end - started) / 1000));
}

export function formatDuration(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}
