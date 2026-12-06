"use client";

import { useEffect, useId, useRef } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function ExitWorkDialog({ answered, total, busy, error, hasImages, onClose, onExit }: {
  answered: number;
  total: number;
  busy: "save" | "discard" | null;
  error: string;
  hasImages?: boolean;
  onClose: () => void;
  onExit: (save: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const description = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    back.current?.focus();
    return () => element?.close();
  }, []);

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog ref={dialog} aria-labelledby={heading} aria-describedby={description}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[2rem] border border-white/80 bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-slate-950/35 dark:border-white/10 dark:bg-[#1d1d1f] dark:text-white dark:backdrop:bg-black/55 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300"><LogOut className="size-5" aria-hidden /></div>
        <div className="min-w-0">
          <h2 id={heading} className="text-lg font-bold tracking-tight">Rời bài làm?</h2>
          <p id={description} className="mt-1 text-sm text-slate-600 dark:text-slate-300">Đã hoàn thành {answered}/{total} câu. Bạn có thể lưu nháp để làm tiếp sau.</p>
        </div>
      </div>
      {hasImages && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Ảnh đính kèm được giữ trên trình duyệt này.</p>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950/55 dark:text-rose-200">{error}</p>}
      <div className="mt-5 grid gap-2">
        <Button variant="brand" type="button" disabled={Boolean(busy)} loading={busy === "save"} onClick={() => onExit(true)}>
          {busy === "save" ? "Đang lưu bản nháp…" : "Lưu nháp và thoát"}
        </Button>
        <Button ref={back} variant="outline" type="button" disabled={Boolean(busy)} onClick={dismiss}>Tiếp tục làm bài</Button>
        <Button variant="ghost" type="button" disabled={Boolean(busy)} loading={busy === "discard"} onClick={() => onExit(false)}
          className="text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:text-rose-300 dark:hover:bg-rose-950">
          {busy === "discard" ? "Đang xóa bản nháp…" : "Xóa bản nháp và thoát"}
        </Button>
      </div>
    </dialog>
  );
}
