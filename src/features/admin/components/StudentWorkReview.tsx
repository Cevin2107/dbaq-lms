"use client";

import { useCallback, useEffect, useState } from "react";
import { StudentReviewDialog, type StudentReviewStatus } from "./StudentReviewDialog";
import { StudentWorkReviewPanel } from "./StudentWorkReviewPanel";
import { useStudentReview } from "./useStudentReview";

export function StudentWorkReview({
  item,
  studentName,
  assignmentTitle,
  status,
  guest,
  linkedSubmissionId,
  liveInterval,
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
  onClose: () => void;
  onGraded: () => Promise<unknown>;
}) {
  const { data, dataUpdatedAt, isLoading, isFetching, isError, refetch } = useStudentReview(item, liveInterval, linkedSubmissionId);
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
    await Promise.all([refetch(), onGraded()]);
  }, [refetch, onGraded]);

  return (
    <StudentReviewDialog
      studentName={meta?.studentName || studentName}
      assignmentTitle={meta?.assignmentTitle && meta.assignmentTitle !== "N/A" ? meta.assignmentTitle : assignmentTitle}
      status={currentStatus}
      guest={guest}
      loading={isLoading}
      refreshing={isFetching}
      hasError={isError}
      onClose={onClose}
      onRefresh={() => { void refetch({ cancelRefetch: false }); }}
    >
      {data && (
        <StudentWorkReviewPanel
          questions={data.questions}
          isSubmitted={Boolean(data.submission)}
          isLive={currentStatus === "active"}
          submissionId={data.submissionId}
          submissionScore={data.submission?.score}
          durationSeconds={data.submission?.durationSeconds ?? data.session?.durationSeconds ?? 0}
          sampledAt={dataUpdatedAt}
          answeredCountOverride={data.submission ? undefined : data.session?.questionsAnswered}
          exitCount={data.session?.exitCount}
          onGraded={refreshAfterGrading}
        />
      )}
    </StudentReviewDialog>
  );
}
