"use client";

import { DialogActions, SystemDialog } from "@/components/ui/Confirmation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function ExitWorkDialog({ answered, total, busy, error, onClose, onExit }: {
  answered: number;
  total: number;
  busy: "save" | "discard" | null;
  error: string;
  onClose: () => void;
  onExit: (save: boolean) => void;
}) {
  function dismiss() {
    if (!busy) onClose();
  }

  return (
    <SystemDialog title="Rời bài làm?" icon={<LogOut />}
      description={"Bạn đã trả lời " + answered + "/" + total + " câu. Lưu nháp để tiếp tục sau."}
      onClose={dismiss}
      footer={<DialogActions
        secondary={<Button type="button" variant="outline" autoFocus disabled={Boolean(busy)} onClick={dismiss}>Làm tiếp</Button>}
        primary={<Button type="button" variant="brand" disabled={Boolean(busy)} loading={busy === "save"} onClick={() => onExit(true)}>Lưu và thoát</Button>}
        extra={<Button type="button" variant="ghost" disabled={Boolean(busy)} loading={busy === "discard"} onClick={() => onExit(false)}
          className="border border-rose-200 dark:border-rose-900 text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950">Xóa bản nháp và thoát</Button>}
      />}>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950/55 dark:text-rose-200">{error}</p>}
    </SystemDialog>
  );
}
