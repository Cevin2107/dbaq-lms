"use client";

import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { TrackingTarget } from "@/lib/trackingLink";

export function CopyTrackingLink({ target, compact = false, label, ...props }: {
  target: TrackingTarget;
  compact?: boolean;
  label: string;
} & Pick<ButtonProps, "className">) {
  const { addToast } = useToast();
  const [pending, setPending] = useState(false);

  async function copy() {
    setPending(true);
    const link = fetch("/api/admin/tracking-links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
    }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || typeof result.token !== "string") {
        throw new Error(result.error || "Chưa tạo được liên kết theo dõi.");
      }
      const view = target.type === "assignment" ? "bai-tap" : "bai-lam";
      return new URL("/theo-doi#" + view + "=" + result.token, window.location.origin).href;
    });
    const clipboard = navigator.clipboard;
    try {
      // Keep the clipboard call inside the click gesture on Safari.
      if (clipboard?.write && typeof ClipboardItem !== "undefined") {
        const blob = link.then((url) => new Blob([url], { type: "text/plain" }));
        await Promise.all([blob, clipboard.write([new ClipboardItem({ "text/plain": blob })])]);
      } else if (clipboard?.writeText) {
        await clipboard.writeText(await link);
      } else {
        window.prompt("Sao chép liên kết chỉ xem (hiệu lực 7 ngày).", await link);
        return;
      }
      addToast({ title: "Đã sao chép liên kết chỉ xem (hiệu lực 7 ngày)", variant: "success" });
    } catch {
      try {
        const url = await link;
        window.prompt("Sao chép liên kết chỉ xem. Ai có liên kết đều có thể xem trong 7 ngày.", url);
      } catch (error) {
        addToast({ title: error instanceof Error ? error.message : "Chưa tạo được liên kết theo dõi.", variant: "error" });
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Button {...props} type="button" variant="outline" size={compact ? "icon" : "sm"} loading={pending}
      aria-label={label} title={label} onClick={(event) => { event.stopPropagation(); void copy(); }}>
      {!pending && <Link2 className="size-4" aria-hidden="true" />}
      {!compact && label}
    </Button>
  );
}
