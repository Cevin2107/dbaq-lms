"use client";

import { useCallback, useEffect, useState } from "react";
import { StudentReviewDialog, type StudentReviewStatus } from "./StudentReviewDialog";
import { StudentWorkReviewPanel } from "./StudentWorkReviewPanel";
import { TrackingUnavailable, useStudentReview } from "./useStudentReview";
import { CopyTrackingLink } from "./CopyTrackingLink";
import { Button } from "@/components/ui/Button";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { MathText } from "@/components/MathText";

export function StudentWorkReview({
  item,
  studentName,
  assignmentTitle,
  status,
  guest,
  linkedSubmissionId,
  liveInterval,
  trackingToken,
  inline = false,
  onClose,
  onGraded,
}: {
  item: { type: "session" | "submission"; id: string };
  studentName: string;
  assignmentTitle?: string;
  status: StudentReviewStatus;
  guest?: boolean;
  linkedSubmissionId?: string;
  liveInterval: number;
  trackingToken?: string;
  inline?: boolean;
  onClose?: () => void;
  onGraded?: () => Promise<unknown>;
}) {
  const { data, dataUpdatedAt, isLoading, isFetching, isError, error, refetch } = useStudentReview(item, liveInterval, linkedSubmissionId, trackingToken);
  const [expiredSample, setExpiredSample] = useState<number | null>(null);
  const reportedStatus = data?.submission ? "submitted" : data?.session?.status ?? status;
  const presenceRemainingMs = data?.session?.presenceRemainingMs;
  useEffect(() => {
    if (reportedStatus !== "active" || presenceRemainingMs === undefined) return;
    const timer = setTimeout(() => setExpiredSample(dataUpdatedAt), Math.max(0, dataUpdatedAt + presenceRemainingMs - Date.now()));
    return () => clearTimeout(timer);
  }, [reportedStatus, presenceRemainingMs, dataUpdatedAt]);
  const currentStatus = reportedStatus === "active" && expiredSample === dataUpdatedAt ? "exited" : reportedStatus;
  const meta = data?.submission ?? data?.session;
  const refreshAfterGrading = useCallback(async () => {
    // A request started before saving may still contain the previous grade.
    await Promise.all([refetch(), onGraded?.()]);
  }, [refetch, onGraded]);
  const unavailable = error instanceof TrackingUnavailable ? error.message : undefined;
  const refresh = () => { void refetch({ cancelRefetch: false }); };

  const content = data && !unavailable && (
    <StudentWorkReviewPanel
      questions={data.questions}
      isSubmitted={Boolean(data.submission)}
      isLive={currentStatus === "active"}
      submissionId={trackingToken ? undefined : data.submissionId}
      submissionScore={data.submission?.score}
      durationSeconds={data.submission?.durationSeconds ?? data.session?.durationSeconds ?? 0}
      sampledAt={dataUpdatedAt}
      answeredCountOverride={data.submission ? undefined : data.session?.questionsAnswered}
      exitCount={data.session?.exitCount}
      onGraded={refreshAfterGrading}
    />
  );

  if (inline) {
    if (isLoading) return <PanelLoading label="Đang tải bài làm…" />;
    if (unavailable) return <p role="alert" className="rounded-[2rem] bg-white p-5 text-sm dark:bg-[#1d1d1f]">{unavailable}</p>;
    return (
      <div className="space-y-4">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-[2rem] border border-white/70 bg-white/80 p-5 backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80">
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold tracking-tight">{meta?.studentName || "Theo dõi bài làm"}</h1>
            {meta && <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-300"><MathText text={meta.assignmentTitle} /></p>}
            {meta && <p className="mt-2 text-xs font-semibold text-[#0066cc] dark:text-blue-300">
              {currentStatus === "submitted" ? "Đã nộp bài" : currentStatus === "active" ? "Đang làm bài" : "Đã rời màn hình"}
            </p>}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={refresh} loading={isFetching}>Làm mới</Button>
        </section>
        {isError && <p role="alert" className="text-sm text-amber-800 dark:text-amber-200">Chưa cập nhật được bài làm. Hãy bấm Làm mới.</p>}
        {content}
      </div>
    );
  }

  if (!onClose) return null;
  return (
    <StudentReviewDialog
      studentName={meta?.studentName || studentName}
      assignmentTitle={meta?.assignmentTitle && meta.assignmentTitle !== "N/A" ? meta.assignmentTitle : assignmentTitle}
      status={currentStatus}
      guest={guest}
      loading={isLoading}
      refreshing={isFetching}
      hasError={isError}
      unavailable={unavailable}
      actions={!trackingToken && <CopyTrackingLink target={item} label="Sao chép link theo dõi bài làm" compact />}
      onClose={onClose}
      onRefresh={refresh}
    >
      {content}
    </StudentReviewDialog>
  );
}
