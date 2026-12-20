"use client";

import { useConfirmation } from "@/components/ui/Confirmation";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Edit2, GripVertical, Plus, Trash2 } from "lucide-react";
import { AdminCardHeader } from "@/features/admin/components/AdminCardHeader";
import { Button } from "@/components/ui/Button";
import {
  DAYS, type Shift, type AvailableSchedule, type StudentLimit, type StudentRegistration, type RegistrationMove,
} from "@/features/admin/schedule/lib/registrationTypes";

type Card = { studentId: string; name: string; registration: StudentRegistration };
type Editor = { studentId: string; day: number; scheduleId: string; card?: Card; emptySlot?: AvailableSchedule };
type DragPreview = { card: Card; target?: string; trash: boolean };

interface Props {
  shifts: Shift[];
  schedules: AvailableSchedule[];
  students: StudentLimit[];
  registrations: Record<string, StudentRegistration[]>;
  onRefresh: () => Promise<void>;
  onMoveConfirmed: (move: RegistrationMove) => void;
  filter: string;
  onFilterChange: (studentId: string) => void;
  onOpenProxy: () => void;
  onOpenSettings: () => void;
}

const selectStyle = "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#1d1d1f]";
const weekColumns = { gridTemplateColumns: "6rem repeat(7, minmax(9rem, 1fr))" };
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export function RegistrationCalendar({
  shifts, schedules, students, registrations, onRefresh, onMoveConfirmed, filter, onFilterChange, onOpenProxy, onOpenSettings,
}: Props) {
  const askConfirmation = useConfirmation();
  const [nameOrder, setNameOrder] = useState("asc");
  const [timeOrder, setTimeOrder] = useState("asc");
  const [clockMinute, setClockMinute] = useState<number | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const [pendingMove, setPendingMove] = useState<RegistrationMove | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [editorError, setEditorError] = useState("");
  const pending = useRef(false);
  const viewport = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelDrag = useRef<(() => void) | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const ghostPosition = useRef("");

  useEffect(() => {
    let timer: number;
    function updateClock() {
      const now = Date.now();
      setClockMinute(Math.floor(now / 60_000));
      timer = window.setTimeout(updateClock, 60_000 - now % 60_000);
    }
    updateClock();
    return () => {
      window.clearTimeout(timer);
      cancelDrag.current?.();
    };
  }, []);

  useEffect(() => {
    if (editor && !dialog.current?.open) dialog.current?.showModal();
  }, [editor]);

  const sortedStudents = useMemo(() => [...students].sort((a, b) =>
    a.full_name.localeCompare(b.full_name, "vi") * (nameOrder === "asc" ? 1 : -1)), [students, nameOrder]);
  const cards = useMemo(() => {
    const studentNames = new Map(students.map((student) => [student.id, student.full_name]));
    const next = new Map<string, Card>();
    for (const [studentId, entries] of Object.entries(registrations)) {
      for (const registration of entries) {
        next.set(registration.available_schedule_id, {
          registration, studentId, name: studentNames.get(studentId) ?? "Học sinh",
        });
      }
    }
    if (pendingMove) {
      const source = next.get(pendingMove.from.available_schedule_id);
      if (source?.registration.registration_id === pendingMove.from.registration_id) {
        next.delete(pendingMove.from.available_schedule_id);
        next.set(pendingMove.to.available_schedule_id, { ...source, registration: pendingMove.to });
      }
    }
    return next;
  }, [students, registrations, pendingMove]);
  const chronological = useMemo(() => [...shifts].sort((a, b) => a.start_time.localeCompare(b.start_time)), [shifts]);
  const rows = timeOrder === "asc" ? chronological : [...chronological].reverse();
  const shiftById = useMemo(() => new Map(shifts.map((shift) => [shift.id, shift])), [shifts]);
  const slots = useMemo(() => new Map(schedules.map((slot) => [`${slot.day_of_week}-${slot.shift_id}`, slot])), [schedules]);
  const dayOptions = editor ? chronological.map((shift) => {
    const slot = slots.get(`${editor.day}-${shift.id}`);
    const current = Boolean(slot && slot.id === editor.card?.registration.available_schedule_id);
    const occupied = slot && cards.has(slot.id) && !current;
    return { slot, shift, status: !slot ? "Chưa mở" : current ? "Ca hiện tại" : occupied ? "Đã có học sinh" : "Ca trống", selectable: Boolean(slot && !occupied) };
  }) : [];

  const now = clockMinute === null ? null : new Date(clockMinute * 60_000);
  const time = now ? clock.formatToParts(now) : [];
  const part = (name: Intl.DateTimeFormatPartTypes) => time.find(({ type }) => type === name)?.value;
  const today = weekdays.indexOf(part("weekday") ?? "") + 2;
  const timeLabel = now ? `${part("hour")}:${part("minute")}` : "";
  const currentMinute = now ? minutes(timeLabel) : -1;
  const activeShifts = chronological.filter((shift) =>
    currentMinute >= minutes(shift.start_time) && currentMinute < minutes(shift.end_time));
  const nextShift = chronological.find((shift) => minutes(shift.start_time) > currentMinute);
  const lastShift = chronological.at(-1);
  const disabled = busy || needsRefresh;
  const freeSlots = schedules.filter((slot) => !cards.has(slot.id)).length;

  function showToday() {
    const panel = viewport.current;
    const day = panel?.querySelector<HTMLElement>(`[data-calendar-day="${today}"]`);
    if (!panel || !day) return;
    const timeColumn = panel.querySelector<HTMLElement>("[data-time-column]");
    panel.scrollTo({
      left: panel.scrollLeft + day.getBoundingClientRect().left - panel.getBoundingClientRect().left - (timeColumn?.offsetWidth ?? 0),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  function openEditor(details: Editor) {
    setEditorError("");
    setEditor(details);
  }

  async function refreshCalendar() {
    try {
      await onRefresh();
      setNeedsRefresh(false);
      return true;
    } catch {
      setNeedsRefresh(true);
      setNotice({ text: "Không tải được lịch mới. Hãy tải lại lịch trước khi chỉnh sửa tiếp.", error: true });
      return false;
    }
  }

  async function save(studentId: string, scheduleId: string, card?: Card) {
    if (pending.current || needsRefresh || !studentId || !scheduleId) return;
    if (card?.registration.available_schedule_id === scheduleId) {
      setEditor(null);
      return;
    }
    const destination = schedules.find((slot) => slot.id === scheduleId);
    const shift = destination && shiftById.get(destination.shift_id);
    if (!destination || !shift) return;
    const move = card && {
      studentId,
      from: card.registration,
      to: { ...card.registration, available_schedule_id: destination.id, day_of_week: destination.day_of_week, shift },
    };
    await updateCalendar("/api/admin/schedule-registrations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        studentId, scheduleId,
        move: card && {
          registrationId: card.registration.registration_id,
          fromScheduleId: card.registration.available_schedule_id,
        },
      }),
    }, card ? "Đã chuyển ca học." : "Đã thêm lịch học.", move);
  }

  async function removeRegistration(card: Card) {
    if (disabled || !(await askConfirmation(`Xóa ca học của ${card.name}? Ô này sẽ trở về ca trống.`))) return;
    const query = new URLSearchParams({
      student_id: card.studentId,
      registration_id: card.registration.registration_id,
      schedule_id: card.registration.available_schedule_id,
    });
    await updateCalendar(`/api/admin/schedule-registrations?${query}`, { method: "DELETE" }, "Đã xóa lịch học. Ca vẫn mở đăng ký.");
  }

  function openSlot(day: number, shiftId: string) {
    return updateCalendar("/api/admin/available-schedules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ day_of_week: day, shift_id: shiftId }),
    }, "Đã mở ca trống.");
  }

  function closeSlot(slot: AvailableSchedule) {
    const query = new URLSearchParams({ id: slot.id });
    return updateCalendar(`/api/admin/available-schedules?${query}`, { method: "DELETE" }, "Đã đóng ca trống.");
  }

  async function updateCalendar(url: string, options: RequestInit, successMessage: string, move?: RegistrationMove) {
    if (pending.current || needsRefresh) return;
    pending.current = true;
    setBusy(true);
    if (move) setPendingMove(move);
    setNotice(null);
    setEditorError("");
    try {
      const response = await fetch(url, options);
      const result = await response.json();
      if (!response.ok) {
        setPendingMove(null);
        const message = result.error || "Không thể lưu ca học.";
        if (editor) setEditorError(message);
        else setNotice({ text: message, error: true });
        if (response.status === 404 || response.status === 409) await refreshCalendar();
        return;
      }
      if (move) {
        onMoveConfirmed(move);
        setPendingMove(null);
      }
      setEditor(null);
      if (await refreshCalendar()) {
        setNotice({ text: result.warning || successMessage, error: Boolean(result.warning) });
      }
    } catch {
      setPendingMove(null);
      const message = "Mất kết nối khi lưu. Đang kiểm tra lại lịch.";
      if (editor) setEditorError(message);
      else setNotice({ text: message, error: true });
      await refreshCalendar();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function startDrag(event: ReactPointerEvent<HTMLElement>, card: Card) {
    if (disabled || pending.current || event.button !== 0 || !event.isPrimary) return;
    cancelDrag.current?.();
    const scroller = viewport.current;
    if (!scroller) return;
    if (event.pointerType === "mouse" && event.currentTarget.tagName !== "BUTTON") event.preventDefault();

    const pointerId = event.pointerId;
    const touch = event.pointerType === "touch";
    const originalX = event.clientX;
    const originalY = event.clientY;
    let x = originalX;
    let y = originalY;
    let active = false;
    let movedHorizontally = false;
    let scrollTimer = 0;
    let timer = 0;
    let target: string | undefined;
    let trash = false;

    function updateTarget(force = false) {
      const hit = document.elementFromPoint(x, y);
      const cell = hit?.closest<HTMLElement>("[data-open-slot]");
      const nextTarget = cell?.dataset.openSlot;
      const nextTrash = Boolean(hit?.closest("[data-calendar-trash]"));
      ghostPosition.current = `translate3d(${x}px, ${y}px, 0) translate(-50%, -120%)`;
      if (ghost.current) ghost.current.style.transform = ghostPosition.current;
      if (force || target !== nextTarget || trash !== nextTrash) {
        target = nextTarget;
        trash = nextTrash;
        setPreview({ card, target, trash });
      }
    }

    function scrollAtEdge() {
      if (!movedHorizontally) return;
      const bounds = scroller!.getBoundingClientRect();
      if (y >= bounds.top && y <= bounds.bottom && x >= bounds.left - 12 && x <= bounds.right + 12) {
        const edge = 52;
        const delta = x < bounds.left + edge ? -12 : x > bounds.right - edge ? 12 : 0;
        const before = scroller!.scrollLeft;
        scroller!.scrollLeft += delta;
        if (before !== scroller!.scrollLeft) updateTarget();
      }
    }

    function activate() {
      active = true;
      updateTarget(true);
      scrollTimer = window.setInterval(scrollAtEdge, 16);
    }

    function cleanup() {
      window.clearTimeout(timer);
      window.clearInterval(scrollTimer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cleanup);
      cancelDrag.current = null;
      setPreview(null);
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      x = e.clientX;
      y = e.clientY;
      if (!active && Math.hypot(x - originalX, y - originalY) >= 8) {
        if (touch) return cleanup();
        activate();
      }
      if (active) {
        if (Math.abs(x - originalX) >= 8) movedHorizontally = true;
        updateTarget();
      }
    }

    function release(e: PointerEvent) {
      if (e.pointerId !== pointerId) return;
      if (active) {
        x = e.clientX;
        y = e.clientY;
        updateTarget();
      }
      const destination = target;
      cleanup();
      if (trash) void removeRegistration(card);
      else if (destination) void save(card.studentId, destination, card);
    }

    function cancel(e: PointerEvent) {
      if (e.pointerId === pointerId) cleanup();
    }

    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") cleanup();
    }

    cancelDrag.current = cleanup;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cleanup);
    if (touch) timer = window.setTimeout(activate, 350);
  }

  return (
    <section aria-labelledby="registration-calendar-title" className="min-w-0 space-y-4 rounded-[2rem] border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1d1d1f] sm:p-6">
      <AdminCardHeader titleId="registration-calendar-title" title="Lịch tuần" icon={<CalendarDays />}
        description={<>{schedules.length - freeSlots} ca đã đặt · {freeSlots} ca trống</>} actions={<>
          <Button variant="outline" size="sm" disabled={disabled || !students.length} onClick={onOpenProxy}>Đăng ký hộ</Button>
          <Button variant="brand" size="sm" disabled={disabled || !freeSlots || !students.length}
            onClick={() => openEditor({ studentId: filter, day: today >= 2 ? today : 2, scheduleId: "" })}>
            <Plus className="size-4" /> Thêm lịch học
          </Button>
        </>} />

      <div className="grid grid-cols-2 gap-2 border-y border-slate-200 py-3 dark:border-white/10 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1fr)_auto]">
        <select aria-label="Xem lịch học sinh" value={filter} onChange={(e) => onFilterChange(e.target.value)} className={selectStyle + " col-span-2 min-w-0 sm:col-span-1"}>
          <option value="">Tất cả học sinh</option>
          {sortedStudents.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}
        </select>
        <select aria-label="Sắp xếp học sinh" value={nameOrder} onChange={(e) => setNameOrder(e.target.value)} className={selectStyle + " min-w-0"}>
          <option value="asc">Học sinh · A–Z</option><option value="desc">Học sinh · Z–A</option>
        </select>
        <select aria-label="Sắp xếp lịch theo giờ" value={timeOrder} onChange={(e) => setTimeOrder(e.target.value)} className={selectStyle + " min-w-0"}>
          <option value="asc">Ca sớm trước</option><option value="desc">Ca muộn trước</option>
        </select>
        {timeLabel && <Button variant="ghost" size="sm" disabled={!rows.length}
          className="col-span-2 justify-self-start text-rose-700 dark:text-rose-300 sm:col-span-1" onClick={showToday}>
          <span aria-hidden className="size-2 rounded-full bg-rose-500" />
          Hôm nay · {timeLabel}
        </Button>}
      </div>

      <div className="flex min-h-6 flex-wrap items-center gap-x-2 px-1 text-sm">
        {busy && <span role="status">Đang lưu lịch…</span>}
        {needsRefresh && <Button onClick={async () => { if (await refreshCalendar()) setNotice(null); }}>Tải lại lịch</Button>}
        {notice && <span role={notice.error ? "alert" : "status"} className={notice.error ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}>{notice.text}</span>}
      </div>

      {!rows.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
          <p className="text-sm">Chưa có khung giờ ca học.</p>
          <Button variant="outline" onClick={onOpenSettings}>Cài đặt lịch</Button>
        </div>
      ) : (
        <div ref={viewport} tabIndex={0} aria-label="Lịch tuần cuộn ngang" className="overflow-x-auto overscroll-x-contain rounded-2xl border border-slate-200 dark:border-white/10">
          <div className="grid min-w-max bg-slate-100 dark:bg-[#171719]" style={weekColumns}>
            <div data-time-column className="sticky left-0 z-20 bg-slate-100 p-3 text-xs font-semibold dark:bg-[#232326]">Giờ / Ca</div>
            {DAYS.map((day) => (
              <div key={day.value} data-calendar-day={day.value} className={`p-3 text-center text-sm font-semibold ${day.value === today ? "bg-blue-100 text-[#0066cc] dark:bg-blue-950 dark:text-blue-300" : ""}`}>{day.label}</div>
            ))}
            {rows.flatMap((shift) => {
              const start = minutes(shift.start_time);
              const end = minutes(shift.end_time);
              const active = activeShifts.includes(shift);
              const position = active ? (currentMinute - start) / (end - start) * 100
                : activeShifts.length === 0 && shift === nextShift ? 0
                : activeShifts.length === 0 && !nextShift && shift === lastShift ? 100 : null;
              return [
                <div key={shift.id} className="sticky left-0 z-20 border-t border-slate-200 bg-slate-100 p-2 dark:border-white/10 dark:bg-[#232326]">
                  <div className="break-words text-xs font-bold">{shift.name}</div>
                  <div className="mt-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</div>
                </div>,
                ...DAYS.map((day) => {
                  const slot = slots.get(`${day.value}-${shift.id}`);
                  const card = slot && cards.get(slot.id);
                  const visible = card && (!filter || card.studentId === filter);
                  const open = slot && !card;
                  return (
                    <div key={`${shift.id}-${day.value}`} data-open-slot={open ? slot.id : undefined}
                      className={`relative flex min-h-[4.75rem] min-w-0 items-center border-l border-t border-slate-200 p-1.5 dark:border-white/10 ${preview?.target && preview.target === slot?.id ? "bg-blue-100 ring-2 ring-inset ring-[#0066cc] dark:bg-blue-950" : slot ? "bg-white dark:bg-[#1d1d1f]" : "bg-slate-50 dark:bg-[#171719]"}`}>
                      {visible ? (
                        <div className="flex w-full min-w-0 items-center rounded-xl bg-blue-50 text-blue-950 dark:bg-blue-950 dark:text-blue-100">
                          <div onPointerDown={(e) => { if (e.pointerType !== "touch") startDrag(e, card); }}
                            className="min-w-0 flex-1 cursor-grab select-none px-1.5 py-2">
                            <div className="break-words text-xs font-bold">{card.name}</div>
                          </div>
                          <button type="button" disabled={disabled} aria-label={`Kéo lịch của ${card.name}`}
                            title="Nhấn giữ để kéo lịch" onPointerDown={(e) => startDrag(e, card)}
                            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openEditor({ studentId: card.studentId, day: day.value, scheduleId: slot!.id, card }); } }}
                            className="flex min-h-11 w-8 shrink-0 touch-none select-none items-center justify-center rounded-full active:cursor-grabbing [-webkit-touch-callout:none] cursor-grab">
                            <GripVertical className="size-4" />
                          </button>
                          <button type="button" disabled={disabled} aria-label={`Sửa ca của ${card.name}`}
                            onClick={() => openEditor({ studentId: card.studentId, day: day.value, scheduleId: slot!.id, card })}
                            className="flex min-h-11 w-8 shrink-0 items-center justify-center rounded-full hover:bg-blue-100 dark:hover:bg-blue-900"><Edit2 className="size-3.5" /></button>
                        </div>
                      ) : open ? (
                        <button type="button" disabled={disabled}
                          onClick={() => openEditor({ studentId: filter, day: day.value, scheduleId: slot.id, emptySlot: slot })}
                          aria-label={`Thêm lịch ${day.label}, ${shift.name}`}
                          className="flex min-h-11 w-full items-center justify-center gap-1 rounded-xl text-xs text-slate-600 hover:bg-blue-50 dark:text-slate-300 dark:hover:bg-blue-950"><Plus className="size-3.5" /> Ca trống</button>
                      ) : card ? <span className="w-full text-center text-xs text-slate-500 dark:text-slate-400">Đã có lịch</span> : (
                        <button type="button" disabled={disabled} onClick={() => void openSlot(day.value, shift.id)}
                          aria-label={`Mở ca trống ${day.label}, ${shift.name}`}
                          className="min-h-11 w-full rounded-xl text-xs text-slate-600 hover:bg-blue-50 hover:text-[#0066cc] disabled:opacity-50 dark:text-slate-400 dark:hover:bg-blue-950">
                          Mở ca trống
                        </button>
                      )}
                      {today === day.value && now && position !== null && (
                        <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-rose-500" style={{ top: `clamp(2px, ${position}%, calc(100% - 2px))` }} aria-hidden>
                          <span className="absolute -left-0.5 -top-[3px] size-2 rounded-full bg-rose-500" />
                        </div>
                      )}
                    </div>
                  );
                }),
              ];
            })}
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          <span className="hidden sm:inline">Kéo thẻ vào ca trống để chuyển lịch.</span>
          <span className="sm:hidden">Vuốt ngang để xem các ngày. Nhấn giữ tay nắm trên thẻ để kéo.</span>
        </p>
      )}

      {editor && (
        <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) setEditor(null); }}
          aria-labelledby="registration-editor-title"
          className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[2rem] bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-black/45 dark:bg-[#1d1d1f] dark:text-white sm:p-6">
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(editor.studentId, editor.scheduleId, editor.card); }}>
            <h3 id="registration-editor-title" className="text-lg font-bold">{editor.card ? "Sửa ca học" : editor.emptySlot ? "Ca trống" : "Thêm lịch học"}</h3>
            <label className="block space-y-1 text-sm font-semibold">Học sinh
              <select required disabled={Boolean(editor.card) || busy} className={selectStyle} value={editor.studentId}
                onChange={(e) => setEditor({ ...editor, studentId: e.target.value })}>
                <option value="">Chọn học sinh</option>
                {sortedStudents.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}
              </select>
            </label>
            {editor.emptySlot ? (
              <p className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
                {DAYS.find((day) => day.value === editor.emptySlot?.day_of_week)?.label}
                {" · "}{shiftById.get(editor.emptySlot.shift_id)?.name}
              </p>
            ) : <>
            <label className="block space-y-1 text-sm font-semibold">Thứ học
              <select disabled={busy} className={selectStyle} value={editor.day}
                onChange={(e) => setEditor({ ...editor, day: Number(e.target.value), scheduleId: "" })}>
                {DAYS.map((day) => <option key={day.value} value={day.value}>{day.label}</option>)}
              </select>
            </label>
            <fieldset disabled={busy} className="space-y-2">
              <legend className="mb-1 text-sm font-semibold">Ca học</legend>
              {dayOptions.map(({ slot, shift, status, selectable }) => (
                <label key={shift.id} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm ${selectable
                  ? "cursor-pointer border-slate-200 has-[:checked]:border-blue-400 has-[:checked]:bg-blue-50 dark:border-white/10 dark:has-[:checked]:bg-blue-950"
                  : "border-transparent bg-slate-50 text-slate-600 dark:bg-white/5 dark:text-slate-400"}`}>
                  <input type="radio" name="registration-shift" disabled={!selectable} className="shrink-0 accent-[#0066cc]"
                    checked={Boolean(slot && slot.id === editor.scheduleId)}
                    onChange={() => { if (slot) setEditor({ ...editor, scheduleId: slot.id }); }} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{shift.name}</span>
                    <span className="block text-xs">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</span>
                  </span>
                  <span className="text-right text-xs">{status}</span>
                </label>
              ))}
            </fieldset>
            </>}
            {editorError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{editorError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setEditor(null)} className="rounded-full px-4 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-white/10">Hủy</button>
              <Button variant="brand" type="submit" disabled={disabled || !editor.studentId || !dayOptions.some(({ slot, selectable }) => selectable && slot?.id === editor.scheduleId)}>
                {busy ? "Đang lưu…" : "Lưu lịch"}
              </Button>
            </div>
            {(editor.card || editor.emptySlot) && (
              <button type="button" disabled={disabled}
                onClick={() => {
                  if (editor.card) void removeRegistration(editor.card);
                  else if (editor.emptySlot) void closeSlot(editor.emptySlot);
                }}
                className="flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-950">
                <Trash2 className="size-4" /> {editor.card ? "Xóa ca học" : "Xóa ca trống"}
              </button>
            )}
          </form>
        </dialog>
      )}

      {preview && createPortal(
        <>
          <div data-calendar-trash aria-hidden
            className={`fixed bottom-20 left-1/2 z-[100] flex min-h-14 -translate-x-1/2 items-center gap-2 rounded-full border border-rose-300 px-5 py-3 text-sm font-semibold shadow-xl sm:bottom-6 ${preview.trash ? "bg-rose-700 text-white" : "bg-white text-rose-700 dark:bg-[#1d1d1f] dark:text-rose-300"}`}>
            <Trash2 className="size-5" /> Thả vào đây để xóa ca
          </div>
          <div ref={ghost} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[101] max-w-48 rounded-xl bg-[#0066cc] px-3 py-2 text-sm font-semibold text-white shadow-xl"
            style={{ transform: ghostPosition.current }}>{preview.card.name}</div>
        </>,
        document.body,
      )}
    </section>
  );
}
