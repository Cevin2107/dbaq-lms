"use client";

import { useConfirmation } from "@/components/ui/Confirmation";
import { useId, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Lock, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { cn } from "@/lib/utils";

type Shift = { id: string; name: string; start_time: string; end_time: string };
type Schedule = { id: string; day_of_week: number; shift_id: string };
type ScheduleData = {
  maxShifts: number; shifts: Shift[]; availableSchedules: Schedule[]; myRegistrations: string[]; lockedSchedules: string[];
};
export type ScheduleDraft = { selected: string[]; expected: string[] };

function sameSlots(first: string[], second: string[]) {
  return first.length === second.length && first.every((id) => second.includes(id));
}

function rebaseDraft(draft: ScheduleDraft, latest: ScheduleData) {
  const available = new Set(latest.availableSchedules.map(({ id }) => id));
  const taken = new Set(latest.lockedSchedules);
  const removed = new Set(draft.expected.filter((id) => !draft.selected.includes(id)));
  const selected = new Set(latest.myRegistrations.filter((id) => !removed.has(id)));
  let blocked = 0;
  for (const id of draft.selected) {
    if (draft.expected.includes(id) || selected.has(id)) continue;
    if (available.has(id) && !taken.has(id)) selected.add(id);
    else blocked++;
  }
  return { selected: [...selected], blocked };
}

const days = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

const legend = [
  { label: "Ca trống", icon: Plus, style: "border-blue-300 bg-blue-50 text-[#0066cc] dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300" },
  { label: "Đã đăng ký", icon: Check, style: "border-blue-600 bg-[#0066cc] text-white shadow-sm" },
  { label: "Đã có người", icon: Lock, style: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300" },
  { label: "Chưa mở", icon: Minus, style: "border-slate-100 bg-slate-50 text-slate-400 dark:border-white/5 dark:bg-white/5" },
] as const;

export function ScheduleRegistrationPanel({ studentId, draft: sharedDraft, onDraftChange }: {
  studentId?: string;
  draft?: ScheduleDraft | null;
  onDraftChange?: Dispatch<SetStateAction<ScheduleDraft | null>>;
} = {}) {
  const askConfirmation = useConfirmation();
  const router = useRouter();
  const panelId = useId();
  const queryClient = useQueryClient();
  const queryKey = ["student-schedules", studentId ?? panelId];
  const [localDraft, setLocalDraft] = useState<ScheduleDraft | null>(null);
  const draft = onDraftChange ? sharedDraft : localDraft;
  const setDraft = onDraftChange ?? setLocalDraft;
  const [saving, setSaving] = useState(false);
  const updating = useRef(false);
  const [reviewRequired, setReviewRequired] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const { data, error, isFetching: loading, refetch } = useQuery<ScheduleData>({
    queryKey,
    staleTime: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/student/schedules", { signal, cache: "no-store" });
      if (response.status === 401) {
        const returnPath = window.location.pathname + window.location.search;
        router.replace(`/login?redirect=${encodeURIComponent(returnPath)}`);
      }
      if (!response.ok) throw new Error("Không tải được lịch học.");
      return response.json();
    },
  });

  const selected = draft?.selected ?? data?.myRegistrations ?? [];
  const saved = new Set(data?.myRegistrations);
  const chosen = new Set(selected);
  const taken = new Set(data?.lockedSchedules);
  const orderedShifts = [...(data?.shifts ?? [])].sort((a, b) => a.start_time.localeCompare(b.start_time));
  const slots = new Map(data?.availableSchedules.map((slot) => [slot.day_of_week + "-" + slot.shift_id, slot]));
  const dirty = selected.length !== saved.size || selected.some((id) => !saved.has(id));
  const max = data?.maxShifts ?? 0;
  const needsReview = reviewRequired || Boolean(draft && data && !sameSlots(draft.expected, data.myRegistrations));

  async function reload() {
    setNotice(null);
    const result = await refetch({ cancelRefetch: false });
    if (!result.isSuccess) return;
    setReviewRequired(false);
    if (!draft) return;
    const next = rebaseDraft(draft, result.data);
    const matches = sameSlots(next.selected, result.data.myRegistrations);
    setDraft((current) => current === draft ? (matches ? null : { selected: next.selected, expected: result.data.myRegistrations }) : current);
    setNotice(next.blocked
      ? { text: `${next.blocked} ca bạn chọn đã có người đặt hoặc đã đóng. Những lựa chọn còn lại được giữ để bạn kiểm tra.`, error: true }
      : { text: matches ? "Lịch đã được cập nhật." : "Đã cập nhật lịch và giữ lựa chọn của bạn. Kiểm tra lịch trước khi xác nhận." });
  }

  function toggle(id: string) {
    if (!data || taken.has(id) || saving || loading || needsReview) return;
    setNotice(null);
    if (!chosen.has(id) && selected.length >= max) {
      setNotice({ text: `Bạn chỉ có thể chọn tối đa ${max} ca mỗi tuần.`, error: true });
      return;
    }
    const next = chosen.has(id) ? selected.filter((item) => item !== id) : [...selected, id];
    setDraft(next.length === saved.size && next.every((slot) => saved.has(slot))
      ? null
      : { selected: next, expected: draft?.expected ?? data.myRegistrations });
  }

  async function save() {
    if (!data || !dirty || loading || updating.current || needsReview || selected.length > max) return;
    if (!selected.length && !(await askConfirmation("Bỏ toàn bộ các ca đã đăng ký?"))) return;
    updating.current = true;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/student/schedules/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduleIds: selected, expectedScheduleIds: draft?.expected ?? data.myRegistrations }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) setReviewRequired(true);
        else setNotice({ text: result.error || "Không thể lưu lịch.", error: true });
        return;
      }
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<ScheduleData>(queryKey, (current) => ({ ...(current ?? data), myRegistrations: selected }));
      setDraft((current) => current === draft ? null : current);
      setNotice({ text: result.warning || "Đã lưu lịch học hằng tuần." });
    } catch (error) {
      console.error("Failed to save student schedule", error);
      setReviewRequired(true);
      setNotice({ text: "Kết nối bị gián đoạn khi lưu.", error: true });
    } finally {
      updating.current = false;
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
          {needsReview && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-400/25 dark:bg-amber-400/10">
              <div role="status" className="min-w-0 text-sm text-amber-950 dark:text-amber-100">
                <p className="font-semibold">Cần kiểm tra lại lịch</p>
                <p className="mt-1">Cập nhật lịch để kiểm tra ca còn trống. Các lựa chọn còn hợp lệ sẽ được giữ.</p>
              </div>
              <Button type="button" variant="outline" loading={loading} onClick={() => void reload()}>Cập nhật lịch</Button>
            </div>
          )}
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
                                  disabled={saving || loading || needsReview} onClick={() => toggle(slot.id)}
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
              {!notice && error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Chưa cập nhật được. Lịch gần nhất vẫn đang hiển thị.</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">
                  {loading ? "Đang tải lịch học…" : selected.length > max ? `Bỏ chọn ${selected.length - max} ca để về giới hạn ${max} ca.` : dirty ? "Lịch có thay đổi chưa lưu." : `Đã đăng ký ${saved.size} ca mỗi tuần.`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {!needsReview && <Button variant="ghost" disabled={loading || saving} onClick={reload}>Tải lại</Button>}
                  {dirty && <Button variant="outline" disabled={saving || loading} onClick={() => { setDraft(null); setNotice(null); }}>Bỏ thay đổi</Button>}
                  <Button variant="brand" loading={saving} disabled={loading || needsReview || !dirty || selected.length > max} onClick={save}>Xác nhận đăng ký</Button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
      {!data && (loading || !error ? <PanelLoading label="Đang tải lịch học…" /> : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#1d1d1f]">
          <p role="alert" className="text-sm">{error.message}</p>
          <Button variant="outline" onClick={reload}>Thử lại</Button>
        </div>
      ))}
    </section>
  );
}
