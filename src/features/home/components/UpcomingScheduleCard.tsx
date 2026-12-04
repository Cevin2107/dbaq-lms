"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import type { StudentScheduleItem } from "@/lib/types";

const weekdayNames = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const shortDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const vietnamClock = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh",
});
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function UpcomingScheduleCard({ schedules, initialNow, onNavigateToSchedule }: {
  schedules: StudentScheduleItem[];
  initialNow: number;
  onNavigateToSchedule: () => void;
}) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  const parts = vietnamClock.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)?.value;
  const day = shortDays.indexOf(part("weekday") ?? "");
  const minute = Number(part("hour")) * 60 + Number(part("minute"));
  const candidate = schedules.map((shift) => {
    const targetDay = (shift.dayOfWeek - 1) % 7;
    const start = minutes(shift.startTime);
    const end = minutes(shift.endTime);
    let daysAway = (targetDay - day + 7) % 7;
    const live = daysAway === 0 && minute >= start && minute < end;
    if (daysAway === 0 && minute >= end) daysAway = 7;
    return { shift, targetDay, daysAway, live, difference: live ? -1 : daysAway * 1440 + start - minute };
  }).sort((a, b) => a.difference - b.difference)[0];

  return (
    <section aria-labelledby="next-lesson" className="rounded-[2rem] border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#1d1d1f] sm:p-6">
      <h2 id="next-lesson" className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="size-5 text-[#0066cc] dark:text-blue-300" aria-hidden /> Ca học tiếp theo</h2>
      {candidate ? (
        <div className="my-3 rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
          <p className="text-xs font-semibold text-[#0066cc] dark:text-blue-300">{candidate.live ? "Đang diễn ra" : candidate.daysAway === 0 ? "Hôm nay" : candidate.daysAway === 1 ? "Ngày mai" : weekdayNames[candidate.targetDay]}</p>
          <p className="mt-1 font-semibold">{candidate.shift.shiftName} · {candidate.shift.startTime.slice(0, 5)}–{candidate.shift.endTime.slice(0, 5)}</p>
        </div>
      ) : <p className="my-3 text-sm text-slate-600 dark:text-slate-400">Bạn chưa đăng ký ca học.</p>}
      <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-full text-sm font-semibold text-[#0066cc] hover:underline dark:text-blue-300" onClick={onNavigateToSchedule}>
        {candidate ? "Xem hoặc đổi lịch" : "Chọn ca học"}<ArrowRight className="size-4" aria-hidden />
      </button>
    </section>
  );
}
