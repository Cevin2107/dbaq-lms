"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertCircle, ClipboardList, RefreshCw, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type StudentReviewStatus = "active" | "exited" | "submitted";

const statusStyles = {
  active: { label: "Đang làm bài", color: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" },
  exited: { label: "Đã rời màn hình", color: "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-300" },
  submitted: { label: "Đã nộp bài", color: "bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300" },
};

export function StudentReviewDialog({
  studentName, assignmentTitle, status, guest, loading, refreshing, hasError, unavailable, actions, onClose, onRefresh, children,
}: {
  studentName: string;
  assignmentTitle?: string;
  status: StudentReviewStatus;
  guest?: boolean;
  loading: boolean;
  refreshing: boolean;
  hasError: boolean;
  unavailable?: string;
  actions?: ReactNode;
  onClose: () => void;
  onRefresh: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const startedOutside = useRef(false);
  const titleId = useId();
  const { label, color } = statusStyles[status];

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    closeButtonRef.current?.focus();
    return () => dialog?.close();
  }, []);

  const dismiss = () => {
    dialogRef.current?.close();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onPointerDown={(event) => {
        startedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (startedOutside.current && event.target === event.currentTarget) dismiss();
      }}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-[2rem] border border-white/80 bg-white text-slate-900 shadow-2xl backdrop:bg-slate-900/30 dark:border-white/10 dark:bg-[#1d1d1f] dark:text-white dark:backdrop:bg-black/45 sm:max-h-[calc(100dvh-3rem)] sm:w-[calc(100%-3rem)]"
    >
      <div className="flex max-h-[calc(100dvh-1rem-2px)] min-h-52 flex-col sm:max-h-[calc(100dvh-3rem-2px)]">
        <header className="flex shrink-0 items-start gap-3 border-b border-black/5 px-4 py-4 dark:border-white/10 sm:gap-4 sm:px-6">
          <div className="hidden size-11 shrink-0 items-center justify-center rounded-2xl bg-[#0066cc]/10 text-[#0066cc] dark:text-blue-300 sm:flex">
            <ClipboardList className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="break-words text-base font-bold tracking-tight sm:text-xl">
              {studentName || "Chi tiết bài làm"}
            </h2>
            {assignmentTitle && <p className="mt-0.5 break-words text-sm text-slate-600 dark:text-slate-300">{assignmentTitle}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", color)}>
                <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                {label}
              </span>
              {guest && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-200">Học sinh ngoài</span>}
            </div>
          </div>
          <div className="flex shrink-0 gap-1 sm:gap-2">
            {actions}
            <button type="button" onClick={onRefresh} disabled={refreshing} aria-label="Làm mới bài làm" title="Làm mới bài làm"
              className="inline-flex size-10 items-center justify-center gap-2 rounded-full bg-slate-100 text-[#0066cc] transition hover:bg-blue-50 focus-visible:outline-blue-500 active:scale-95 disabled:opacity-60 dark:bg-white/10 dark:text-blue-300 dark:hover:bg-white/15 sm:w-auto sm:px-3">
              <RefreshCw aria-hidden="true" className={cn("size-4", refreshing && "motion-safe:animate-spin")} />
              <span className="hidden text-sm font-semibold sm:inline">Làm mới</span>
            </button>
            <button ref={closeButtonRef} type="button" onClick={dismiss} aria-label="Đóng cửa sổ"
              className="inline-flex size-10 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 focus-visible:outline-blue-500 active:scale-95 dark:text-slate-300 dark:hover:bg-white/10">
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#f5f5f7] p-3 dark:bg-[#121214] sm:p-6">
          {unavailable && <p role="alert" className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">{unavailable}</p>}
          {hasError && !unavailable && (
            <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              {children ? "Chưa cập nhật được. Đang hiển thị dữ liệu gần nhất." : "Chưa tải được bài làm. Bấm Làm mới để thử lại."}
            </p>
          )}
          {loading && !children ? (
            <p role="status" className="flex min-h-32 items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <RefreshCw className="size-4 text-[#0066cc] motion-safe:animate-spin" aria-hidden="true" />
              Đang tải bài làm…
            </p>
          ) : children}
        </div>
      </div>
    </dialog>
  );
}
