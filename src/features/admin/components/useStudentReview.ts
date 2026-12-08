import { useQuery } from "@tanstack/react-query";
import type { ReviewQuestion } from "./StudentAnswerReviewList";
import type { StudentReviewStatus } from "./StudentReviewDialog";

type WorkDetail = {
  questions: ReviewQuestion[];
  submission?: {
    studentName: string;
    assignmentTitle: string;
    score: number;
    durationSeconds: number;
    submittedAt: string;
  };
  session?: {
    studentName: string;
    assignmentTitle: string;
    startedAt: string;
    lastActivityAt?: string;
    status: StudentReviewStatus;
    presenceRemainingMs?: number;
    exitCount: number;
    durationSeconds: number;
    questionsAnswered: number;
    submissionId?: string | null;
  };
  submissionId?: string;
};

export class TrackingUnavailable extends Error {}

export async function fetchTracking<T>(token: string, signal: AbortSignal): Promise<T> {
  const response = await fetch("/api/tracking", {
    signal,
    cache: "no-store",
    credentials: "omit",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 404) throw new TrackingUnavailable("Liên kết không hợp lệ, đã hết hạn hoặc bài làm đã bị xóa.");
  if (!response.ok) throw new Error("Chưa tải được dữ liệu theo dõi.");
  return response.json();
}

export function studentReviewKey(type?: "session" | "submission", id?: string) {
  return ["admin-work-review", type, id] as const;
}

export function useStudentReview(
  item: { type: "session" | "submission"; id: string },
  liveInterval: number,
  linkedSubmissionId?: string,
  trackingToken?: string,
) {
  return useQuery<WorkDetail>({
    queryKey: trackingToken ? ["shared-work-review", trackingToken] : studentReviewKey(item.type, item.id),
    staleTime: 0,
    retry: (count, error) => !(error instanceof TrackingUnavailable) && count < 1,
    refetchInterval: (query) => {
      if (query.state.error instanceof TrackingUnavailable) return false;
      if (trackingToken) return query.state.data?.submission ? 15_000 : liveInterval;
      return item.type === "session" && !query.state.data?.submission ? liveInterval : false;
    },
    queryFn: async ({ signal }): Promise<WorkDetail> => {
      if (trackingToken) {
        const detail = await fetchTracking<WorkDetail>(trackingToken, signal);
        if (!Array.isArray(detail.questions)) throw new TrackingUnavailable("Liên kết bài làm không hợp lệ.");
        return detail;
      }
      const fetchDetail = async (resource: "sessions" | "submissions", id: string): Promise<WorkDetail> => {
        const response = await fetch(`/api/admin/${resource}/${id}/detail`, { signal, cache: "no-store" });
        if (!response.ok) throw new Error(`Failed to load ${resource} detail (${response.status})`);
        return response.json();
      };

      if (item.type === "submission") {
        return { ...await fetchDetail("submissions", item.id), submissionId: item.id };
      }

      // Once submitted, keep reading the graded answers on manual refresh.
      const session = await fetchDetail("sessions", item.id).catch((error) => {
        if (!linkedSubmissionId || signal.aborted) throw error;
        return undefined;
      });
      const submissionId = session?.session?.submissionId || linkedSubmissionId;
      if (submissionId) {
        const submitted = await fetchDetail("submissions", submissionId);
        return { ...submitted, session: session?.session, submissionId };
      }
      if (!session) throw new Error("Missing session detail");
      return session;
    },
  });
}
