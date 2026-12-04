"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Lock, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

type Shift = { id: string; name: string; start_time: string; end_time: string };
type Schedule = { id: string; day_of_week: number; shift_id: string };
type ScheduleData = {
  maxShifts: number; shifts: Shift[]; availableSchedules: Schedule[]; myRegistrations: string[]; lockedSchedules: string[];
};

const days = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

const legend = [
  { label: "Ca trống", icon: Plus, style: "border-blue-300 bg-blue-50 text-[#0066cc] dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300" },
  { label: "Đã đăng ký", icon: Check, style: "border-blue-600 bg-[#0066cc] text-white shadow-sm" },
  { label: "Đã có người", icon: Lock, style: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300" },
  { label: "Chưa mở", icon: Minus, style: "border-slate-100 bg-slate-50 text-slate-400 dark:border-white/5 dark:bg-white/5" },
] as const;

export function ScheduleRegistrationPanel() {
  const router = useRouter();
  const [data, setData] = useState<ScheduleData | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setNotice(null);
    try {
      const response = await fetch("/api/student/schedules", { signal });
      if (response.status === 401) {
        const returnPath = window.location.pathname + window.location.search;
        router.replace(`/login?redirect=${encodeURIComponent(returnPath)}`);
        return;
      }
      if (!response.ok) throw new Error("Không tải được lịch học.");
      const next: ScheduleData = await response.json();
      setData(next);
      setSelected(next.myRegistrations);
    } catch (error) {
      if (!signal?.aborted) {
        setNotice({ text: error instanceof Error ? error.message : "Không tải được lịch học.", error: true });
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const saved = new Set(data?.myRegistrations);
  const chosen = new Set(selected);
  const taken = new Set(data?.lockedSchedules);
  const orderedShifts = [...(data?.shifts ?? [])].sort((a, b) => a.start_time.localeCompare(b.start_time));
  const slots = new Map(data?.availableSchedules.map((slot) => [slot.day_of_week + "-" + slot.shift_id, slot]));
  const dirty = selected.length !== saved.size || selected.some((id) => !saved.has(id));
  const max = data?.maxShifts ?? 0;

  function reload() {
    if (!dirty || window.confirm("Bỏ những ca chưa lưu để tải lại lịch?")) void load();
  }

  function toggle(id: string) {
    if (taken.has(id) || saving || loading) return;
    setNotice(null);
    if (chosen.has(id)) setSelected((current) => current.filter((item) => item !== id));
    else if (selected.length >= max) setNotice({ text: `Bạn chỉ có thể chọn tối đa ${max} ca mỗi tuần.`, error: true });
    else setSelected((current) => [...current, id]);
  }

  async function save() {
    if (!data || !dirty || loading || saving || selected.length > max) return;
    if (!selected.length && !window.confirm("Bỏ toàn bộ các ca đã đăng ký?")) return;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/student/schedules/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleIds: selected, expectedScheduleIds: data.myRegistrations }),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice({ text: result.error || "Không thể lưu lịch.", error: true });
        return;
      }
      setData({ ...data, myRegistrations: selected });
      setNotice({ text: result.warning || "Đã lưu lịch học hằng tuần." });
      router.refresh();
    } catch (error) {
      console.error("Failed to save student schedule", error);
      setNotice({ text: "Mất kết nối khi lưu. Hãy tải lại để kiểm tra lịch đã đăng ký.", error: true });
    } finally {
      setSaving(false);
    }
  }

return (
    <section aria-labelledby="weekly-registration" className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-[2rem] border border-blue-100 bg-gradient-to-br from-white via-blue-50 to-sky-100/70 p-5 dark:border-white/10 dark:from-[#1d1d1f] dark:via-[#17243a] dark:to-blue-950/60 sm:p-8">
        <div className="min-w-0">
          <div className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-blue-100 text-[#0066cc] dark:bg-blue-950 dark:text-blue-300"><CalendarDays className="size-5" aria-hidden /></div>
          <h1 id="weekly-registration" className="text-2xl font-bold tracking-tight sm:text-4xl">Đăng ký lịch học</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {data && max === 0 ? "Tài khoản hiện chưa được cấp ca học." : "Chọn ô theo thứ và ca, sau đó xác nhận để lưu lịch hằng tuần."}
          </p>
        </div>
        {data && <div className="rounded-2xl border border-white/70 bg-white/75 px-4 py-2.5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Đã chọn</p>
          <p className="text-2xl font-bold tabular-nums text-[#0066cc] dark:text-blue-300">{selected.length}<span className="ml-1 text-sm font-medium text-slate-500 dark:text-slate-400">/ {max} ca</span></p>
        </div>}
      </header>

      {data && (
        <>
          <ul aria-label="Chú thích lịch học" className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-xs text-slate-600 dark:text-slate-300 sm:gap-x-6 sm:text-sm">
            {legend.map(({ label, icon: Icon, style }) => (
              <li key={label} className="flex items-center gap-1.5">
                <span className={cn("flex size-6 items-center justify-center rounded-full border", style)}><Icon className="size-3.5" aria-hidden /></span>{label}
              </li>
            ))}
          </ul>

          <div className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#1d1d1f]">
            {orderedShifts.length ? (
              <div tabIndex={0} role="region" aria-label="Bảng lịch tuần có thể cuộn ngang" className="overflow-x-auto overscroll-x-contain">
                <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr>
                      <th scope="col" className="sticky left-0 z-10 border-b border-slate-200 bg-slate-50 px-4 py-3 text-left dark:border-white/10 dark:bg-[#222225]">Thứ / Ca</th>
                      {orderedShifts.map((shift) => (
                        <th key={shift.id} scope="col" className="min-w-28 border-b border-slate-200 bg-slate-50 px-3 py-3 text-center dark:border-white/10 dark:bg-[#222225]">
                          {shift.name}
                          <span className="mt-0.5 block text-xs font-medium tabular-nums text-slate-600 dark:text-slate-400">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((day, index) => (
                      <tr key={day}>
                        <th scope="row" className="sticky left-0 z-10 whitespace-nowrap border-b border-r border-slate-100 bg-white px-4 py-3 text-left font-semibold dark:border-white/10 dark:bg-[#1d1d1f]">{day}</th>
                        {orderedShifts.map((shift) => {
                          const slot = slots.get(`${index + 2}-${shift.id}`);
                          const checked = Boolean(slot && chosen.has(slot.id));
                          const booked = Boolean(slot && taken.has(slot.id));
                          const previous = Boolean(slot && saved.has(slot.id));
                          const changed = checked !== previous;
                          const appearance = !slot ? legend[3] : booked ? legend[2] : checked ? legend[1] : legend[0];
                          const Icon = appearance.icon;
                          const label = !slot ? "Chưa mở" : booked ? appearance.label : changed ? checked ? "Chờ lưu" : "Chờ hủy" : appearance.label;
                          return (
                            <td key={shift.id} className="border-b border-slate-100 p-2 text-center dark:border-white/10 sm:p-3">
                              {slot && !booked ? (
                                <button type="button" aria-pressed={checked} aria-label={`${day}, ${shift.name}, ${label}`} title={label}
                                  disabled={saving || loading} onClick={() => toggle(slot.id)}
                                  className={cn("mx-auto flex size-11 items-center justify-center rounded-full border transition-transform enabled:hover:scale-105 enabled:active:scale-95 disabled:opacity-60", appearance.style,
                                    changed && "ring-2 ring-amber-400 ring-offset-2 dark:ring-offset-[#1d1d1f]")}>
                                  <Icon className="size-[18px]" aria-hidden />
                                </button>
                              ) : (
                                <span className={cn("mx-auto flex size-11 items-center justify-center rounded-full border", appearance.style)} title={label}>
                                  <Icon className="size-4" aria-hidden /><span className="sr-only">{label}</span>
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="p-5 text-sm text-slate-600 dark:text-slate-400">Chưa có ca học nào được cấu hình.</p>}
            <div className="space-y-2 bg-slate-50/70 p-4 dark:bg-white/[0.04]">
              {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-rose-700 dark:text-rose-300" : "text-sm text-emerald-700 dark:text-emerald-300"}>{notice.text}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">
                  {loading ? "Đang tải lịch học…" : dirty ? "Vòng vàng đánh dấu thay đổi chưa lưu." : `Đã đăng ký ${saved.size} ca mỗi tuần.`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="ghost" disabled={loading || saving} onClick={reload}>Tải lại</Button>
                  {dirty && <Button variant="outline" disabled={saving || loading} onClick={() => { setSelected(data.myRegistrations); setNotice(null); }}>Bỏ thay đổi</Button>}
                  <Button variant="brand" loading={saving} disabled={loading || !dirty || selected.length > max} onClick={save}>Xác nhận đăng ký</Button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
      {!data && <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#1d1d1f]">
        <p role={notice?.error ? "alert" : "status"} className="text-sm">{notice?.text || "Đang tải lịch học…"}</p>
        {!loading && <Button variant="outline" onClick={reload}>Thử lại</Button>}
      </div>}
    </section>
  );
}
