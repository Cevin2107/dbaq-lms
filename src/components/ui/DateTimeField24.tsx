"use client";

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
  const current = value ?? internalValue;
  const [date = "", time = "00:00"] = current.split("T");
  const update = (nextValue: string) => {
    if (value === undefined) setInternalValue(nextValue);
    onChange?.(nextValue);
  };
  return (
    <div className="min-w-0 space-y-2">
      {name && <input type="hidden" name={name} value={current} />}
      <input type="date" aria-label={label + " · ngày"} className={cn("min-w-0", className)}
        value={date} onChange={(e) => update(e.target.value ? e.target.value + "T" + time : "")} />
      <TimeField24 label={label} className={className} value={date ? time : ""} disabled={!date}
        onChange={(nextTime) => update(date + "T" + nextTime)} />
    </div>
  );
}
