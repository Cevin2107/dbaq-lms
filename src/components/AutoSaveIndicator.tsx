"use client";

import { useEffect, useState } from "react";
import { Check, Cloud, WifiOff } from "lucide-react";

interface AutoSaveIndicatorProps {
  lastCloudSave: number | null;
  isSaving: boolean;
  isOnline: boolean;
  hasLocalDraft: boolean;
  saveFailed: boolean;
  pendingCloud: boolean;
}

export function AutoSaveIndicator({ lastCloudSave, isSaving, isOnline, hasLocalDraft, saveFailed, pendingCloud }: AutoSaveIndicatorProps) {
  const [recent, setRecent] = useState(false);

  useEffect(() => {
    if (!lastCloudSave) return;
    setRecent(true);
    const timeout = setTimeout(() => setRecent(false), 3500);
    return () => clearTimeout(timeout);
  }, [lastCloudSave]);

  const warning = !isOnline || saveFailed;
  const waiting = !warning && (isSaving || pendingCloud);
  if (!warning && !waiting && !recent) return null;
  const Icon = warning ? WifiOff : waiting ? Cloud : Check;
  const message = warning
    ? (!isOnline && !pendingCloud && !saveFailed) ? "Đang ngoại tuyến"
      : hasLocalDraft ? "Có bản nháp trên máy này · Chưa đồng bộ" : "Chưa lưu được bản nháp"
    : waiting ? "Đang lưu lên máy chủ…" : "Đã lưu nháp lên máy chủ";

  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 bottom-20 z-30 flex justify-end sm:inset-x-auto sm:bottom-6 sm:right-6">
      <div className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold shadow-sm backdrop-blur-xl sm:text-sm ${warning
        ? "border-amber-200 bg-amber-50/95 text-amber-900 dark:border-amber-800 dark:bg-amber-950/90 dark:text-amber-200"
        : waiting ? "border-blue-200 bg-blue-50/95 text-blue-800 dark:border-blue-800 dark:bg-blue-950/90 dark:text-blue-200"
          : "border-emerald-200 bg-emerald-50/95 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-200"}`}>
        <Icon className="size-4 shrink-0" aria-hidden />{message}
      </div>
    </div>
  );
}
