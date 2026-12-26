"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarSync } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { vietnamOffset, type CalendarMonth } from "@/lib/vietnamCalendar";
import {
  getCalendarReminder, refreshCalendarReminder, isCalendarReminderStorageKey, snoozeCalendarReminder, syncCurrentCalendarMonth,
} from "../lib/calendarMonthSync";

export function CalendarMonthReminder() {
  const [month, setMonth] = useState<CalendarMonth | null>(null);
  const [syncing, setSyncing] = useState(false);
  const inFlight = useRef(false);
  const { addToast } = useToast();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;
    const update = () => {
      request?.abort();
      clearTimeout(timer);
      const now = new Date();
      request = new AbortController();
      const { signal } = request;
      void refreshCalendarReminder(signal).then((value) => {
        if (!signal.aborted) setMonth(value);
      });
      const local = new Date(now.getTime() + vietnamOffset);
      local.setUTCHours(24, 0, 0, 0);
      timer = setTimeout(update, local.getTime() - vietnamOffset - now.getTime());
    };
    const onStorage = (event: StorageEvent) => {
      if (isCalendarReminderStorageKey(event.key)) update();
    };
    update();
    const poll = setInterval(() => {
      if (!document.hidden && !inFlight.current && getCalendarReminder()) update();
    }, 60000);
    window.addEventListener("focus", update);
    window.addEventListener("storage", onStorage);
    return () => {
      clearTimeout(timer);
      request?.abort();
      clearInterval(poll);
      window.removeEventListener("focus", update);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  async function sync() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSyncing(true);
    try {
      const result = await syncCurrentCalendarMonth();
      if (result.failed) {
        addToast({ title: "Còn ca chưa đồng bộ", description: `${result.message} Có thể thử lại trong Lịch dạy.`, variant: "warning", duration: 7000 });
      } else {
        addToast({ title: result.completed ? "Đã đồng bộ lịch tháng" : "Đồng bộ lịch tháng", description: result.message, variant: "success" });
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Không thể đồng bộ lịch cho tháng này.";
      addToast({ title: "Chưa đồng bộ được lịch", description: `${message} Có thể thử lại trong Lịch dạy.`, variant: "error", duration: 7000 });
    } finally {
      setMonth(getCalendarReminder());
      inFlight.current = false;
      setSyncing(false);
    }
  }

  if (!month) return null;

  return (
    <section aria-labelledby="calendar-month-reminder-title" className="rounded-[2rem] border border-blue-200/80 bg-blue-50/70 p-4 shadow-sm dark:border-blue-500/25 dark:bg-[#111d30] sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-[#0066cc] shadow-sm dark:bg-blue-500/15 dark:text-blue-300">
            <CalendarSync className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 id="calendar-month-reminder-title" className="text-sm font-bold tracking-tight text-slate-950 dark:text-white sm:text-base">
              Đồng bộ lịch dạy tháng {month.month}/{month.year}?
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">Thêm các ca đã đăng ký còn thiếu vào Google Calendar cho tháng này.</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={syncing} onClick={() => {
            snoozeCalendarReminder();
            setMonth(null);
          }}>Để sau</Button>
          <Button type="button" variant="brand" size="sm" loading={syncing} onClick={() => void sync()}>
            {syncing ? "Đang đồng bộ…" : "Đồng bộ ngay"}
          </Button>
        </div>
      </div>
    </section>
  );
}
