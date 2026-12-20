"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemDialog } from "@/components/ui/Confirmation";
import { vietnamDateTimeFieldValue } from "@/lib/vietnamDateTime";
import { useState } from "react";
import { cn } from "@/lib/utils";

const parts = (count: number) => Array.from({ length: count }, (_, i) => String(i).padStart(2, "0"));
const hours = parts(24);
const minutes = parts(60);

export function TimeField24({ value, onChange, label, className, disabled }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const [hour = "", minute = "00"] = value.split(":");
  const field = cn("min-w-0 w-full tabular-nums", className, "px-2");
  return (
    <div className="grid min-w-0 grid-cols-[1fr_auto_1fr] items-center gap-1">
      <select aria-label={label + " · giờ"} className={field} disabled={disabled}
        value={hour} onChange={(e) => onChange(e.target.value ? e.target.value + ":" + minute : "")}>
        {!hour && <option value="" disabled>Giờ</option>}
        {hours.map((part) => <option key={part}>{part}</option>)}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label={label + " · phút"} className={field} disabled={disabled || !hour}
        value={minute} onChange={(e) => onChange(hour + ":" + e.target.value)}>
        {minutes.map((part) => <option key={part}>{part}</option>)}
      </select>
    </div>
  );
}

export function DateTimeField24({ value, onChange, name, label, className }: {
  value?: string;
  onChange?: (value: string) => void;
  name?: string;
  label: string;
  className?: string;
}) {
  const [internalValue, setInternalValue] = useState("");
  const [draft, setDraft] = useState<{ date: string; time: string; month: string }>();
  const current = value ?? internalValue;
  const [date = "", time = "00:00"] = current.split("T");
  const formatDate = (iso: string) => iso.split("-").reverse().join("/");
  function apply(next: string) {
    if (value === undefined) setInternalValue(next);
    onChange?.(next);
    setDraft(undefined);
  }
  function open() {
    const today = vietnamDateTimeFieldValue(new Date().toISOString()).slice(0, 10);
    setDraft({ date: date || today, time, month: (date || today).slice(0, 7) });
  }
  const [year, month] = (draft?.month ?? "2000-01").split("-").map(Number);
  const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  function moveMonth(by: number) {
    const next = new Date(Date.UTC(year, month - 1 + by, 1)).toISOString().slice(0, 7);
    setDraft((previous) => previous && { ...previous, month: next });
  }
  const inputClass = "w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm dark:border-white/10 dark:bg-black/40";
  return (
    <>
      {name && <input type="hidden" name={name} value={current} />}
      <button type="button" aria-label={date ? label + ": " + formatDate(date) + " " + time : "Chọn " + label.toLowerCase()}
        aria-haspopup="dialog" onClick={open}
        className={cn(className, "flex min-w-0 items-center justify-between gap-1 text-left tabular-nums")}>
        <span className={date ? "truncate" : "truncate text-slate-500 dark:text-slate-400"}>
          {date ? formatDate(date) + " · " + time : "Chọn ngày và giờ"}
        </span>
        <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-[#0066cc] dark:text-blue-300" />
      </button>
      {draft && (
        <SystemDialog title={"Chọn " + label.toLowerCase()} onClose={() => setDraft(undefined)}>
          <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-2 py-1 dark:bg-white/5">
            <Button variant="ghost" type="button" size="icon" aria-label="Tháng trước" onClick={() => moveMonth(-1)}><ChevronLeft className="size-4" /></Button>
            <p className="font-semibold" aria-live="polite">Tháng {month}/{year}</p>
            <Button variant="ghost" type="button" size="icon" aria-label="Tháng sau" onClick={() => moveMonth(1)}><ChevronRight className="size-4" /></Button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center">
            {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) =>
              <span className="py-1 text-xs font-semibold text-slate-500 dark:text-slate-400" key={day}>{day}</span>)}
            {Array.from({ length: offset }, (_, index) => <span key={"empty-" + index} />)}
            {Array.from({ length: count }, (_, index) => {
              const day = draft.month + "-" + String(index + 1).padStart(2, "0");
              return (
                <button type="button" key={day} aria-label={formatDate(day)} aria-pressed={draft.date === day}
                  onClick={() => setDraft({ ...draft, date: day })}
                  className={cn("min-h-9 rounded-xl text-sm tabular-nums sm:min-h-10",
                    draft.date === day ? "bg-[#0066cc] font-semibold text-white" : "hover:bg-blue-50 dark:hover:bg-white/10")}>
                  {index + 1}
                </button>
              );
            })}
          </div>
          <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 dark:border-white/10">
            <p className="text-sm font-semibold">Giờ Việt Nam · {formatDate(draft.date)}</p>
            <TimeField24 label={label} className={inputClass} value={draft.time}
              onChange={(nextTime) => setDraft({ ...draft, time: nextTime })} />
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            {date && <Button type="button" variant="ghost" className="mr-auto" onClick={() => apply("")}>Bỏ hạn nộp</Button>}
            <Button type="button" variant="outline" onClick={() => setDraft(undefined)}>Hủy</Button>
            <Button type="button" variant="brand" onClick={() => apply(draft.date + "T" + draft.time)}>Áp dụng</Button>
          </div>
        </SystemDialog>
      )}
    </>
  );
}
