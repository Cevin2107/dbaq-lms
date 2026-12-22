"use client";

import { TimeField24 } from "@/components/ui/DateTimeField24";
import { useConfirmation } from "@/components/ui/Confirmation";
import { useState, useEffect, useCallback, useRef } from "react";
import { AdminCardHeader } from "@/features/admin/components/AdminCardHeader";
import {
  Clock,
  Plus,
  Trash2,
  Save,
  Users,
  RefreshCw,
  Edit2,
  Calendar,
  Copy,
  Check,
  ExternalLink,
  Settings,
  X,
  CalendarSync,
} from "lucide-react";
import { AdminPageHeader, adminPageStyle, adminTabNavStyle, adminTabStyle } from "@/features/admin/components/AdminPageHeader";
import { Button } from "@/components/ui/Button";
import { PanelLoading } from "@/components/ui/PanelLoading";
import clsx from "clsx";

import { RegistrationCalendar } from "@/features/admin/schedule/components/RegistrationCalendar";
import { syncCurrentCalendarMonth } from "@/features/admin/schedule/lib/calendarMonthSync";
import { DAYS, type Shift, type AvailableSchedule, type StudentRegistration, type StudentLimit, type RegistrationMove } from "@/features/admin/schedule/lib/registrationTypes";
import { getVietnamCalendarMonth } from "@/lib/vietnamCalendar";

const WORKSPACES = [
  { id: "calendar", label: "Lịch tuần", icon: Calendar },
  { id: "students", label: "Học sinh", icon: Users },
  { id: "settings", label: "Cài đặt lịch", icon: Settings },
] as const;
const panelStyle = "min-w-0 rounded-[2rem] border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#1d1d1f] sm:p-6";
const fieldStyle = "min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#232326]";
const availabilityKey = (slot: AvailableSchedule) => `${slot.day_of_week}-${slot.shift_id}`;

export default function TeachingSchedulePage() {
  const askConfirmation = useConfirmation();
  const [workspace, setWorkspace] = useState<(typeof WORKSPACES)[number]["id"]>("calendar");
  const [calendarStudent, setCalendarStudent] = useState("");
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [availableSchedules, setAvailableSchedules] = useState<AvailableSchedule[]>([]);
  const savedAvailability = useRef<AvailableSchedule[]>([]);
  const [availabilityDraft, setAvailabilityDraft] = useState<AvailableSchedule[] | null>(null);
  const [studentLimits, setStudentLimits] = useState<StudentLimit[]>([]);
  const [registrationsByStudent, setRegistrationsByStudent] = useState<Record<string, StudentRegistration[]>>({});

  const [selectedProxyStudent, setSelectedProxyStudent] = useState<string>("");
  const [proxyOpen, setProxyOpen] = useState(false);
  const [proxyError, setProxyError] = useState("");
  const proxyDialog = useRef<HTMLDialogElement>(null);
  const [proxySelections, setProxySelections] = useState<string[]>([]);
  const [proxySaving, setProxySaving] = useState(false);
  const [applyingMonth, setApplyingMonth] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const messageTimer = useRef<ReturnType<typeof setTimeout>>();
  const latestFetch = useRef(0);

  const [newShift, setNewShift] = useState({ name: "", start_time: "", end_time: "" });

  // Pro Admin States: Copy link feedback, search & filtering
  const [copied, setCopied] = useState(false);
  const [studentSearchTerm, setStudentSearchTerm] = useState("");
  const [studentFilter, setStudentFilter] = useState<"all" | "registered" | "unregistered">("all");
  const [originUrl, setOriginUrl] = useState("https://dbaq-lms.vercel.app");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOriginUrl(window.location.origin);
    }
  }, []);
  useEffect(() => () => clearTimeout(messageTimer.current), []);

  const registrationUrl = `${originUrl}/register-schedule`;

  const showMessage = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage({ type: "", text: "" }), 4500);
  };

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(registrationUrl);
      } else {
        const textArea = document.createElement("textarea");
        textArea.value = registrationUrl;
        textArea.style.position = "fixed";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand("copy");
        document.body.removeChild(textArea);
      }
      setCopied(true);
      showMessage("success", "Đã sao chép link đăng ký! Bạn có thể gửi link này cho học sinh.");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showMessage("error", "Không thể tự động sao chép link. Vui lòng sao chép thủ công.");
    }
  };

  const fetchData = useCallback(async (showLoading = true) => {
    const request = ++latestFetch.current;
    if (showLoading) setLoading(true);
    try {
      const [shiftsRes, availableRes, regsRes, limitsRes] = await Promise.all([
        fetch("/api/admin/shifts", { cache: "no-store" }),
        fetch("/api/admin/available-schedules", { cache: "no-store" }),
        fetch("/api/admin/schedule-registrations", { cache: "no-store" }),
        fetch("/api/admin/student-limits", { cache: "no-store" }),
      ]);

      if (![shiftsRes, availableRes, regsRes, limitsRes].every((res) => res.ok)) {
        throw new Error("Unable to load registration data");
      }

      const [nextShifts, nextSchedules, nextRegistrations, nextStudents] = await Promise.all([
        shiftsRes.json(), availableRes.json(), regsRes.json(), limitsRes.json(),
      ]);
      if (request !== latestFetch.current) return false;
      const regMap: Record<string, StudentRegistration[]> = {};
      for (const registration of nextRegistrations) {
        regMap[registration.student_id] = registration.registrations;
      }
      setShifts(nextShifts);
      const previous = savedAvailability.current;
      savedAvailability.current = nextSchedules;
      setAvailabilityDraft((draft) => {
        if (!draft) return null;
        const previousKeys = new Set(previous.map(availabilityKey));
        const draftKeys = new Set(draft.map(availabilityKey));
        const latest = new Map<string, AvailableSchedule>(
          nextSchedules.map((slot: AvailableSchedule) => [availabilityKey(slot), slot]),
        );
        // Keep draft changes while picking up slot updates made from the weekly calendar.
        for (const key of previousKeys) if (!draftKeys.has(key)) latest.delete(key);
        for (const slot of draft) {
          const key = availabilityKey(slot);
          if (!previousKeys.has(key) && !latest.has(key)) latest.set(key, slot);
        }
        return [...latest.values()];
      });
      setAvailableSchedules(nextSchedules);
      setRegistrationsByStudent(regMap);
      setStudentLimits(nextStudents);
      return true;
    } catch (err) {
      if (request !== latestFetch.current) return false;
      console.error(err);
      showMessage("error", "Lỗi khi tải dữ liệu.");
      if (!showLoading) throw err;
      return false;
    } finally {
      if (request === latestFetch.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const refreshCalendar = useCallback(async () => {
    await fetchData(false);
  }, [fetchData]);

  const applyCalendarMove = useCallback(({ studentId, from, to }: RegistrationMove) => {
    setRegistrationsByStudent((current) => {
      const entries = current[studentId];
      if (!entries?.some((entry) => entry.registration_id === from.registration_id &&
          entry.available_schedule_id === from.available_schedule_id)) return current;
      return {
        ...current,
        [studentId]: entries.map((entry) => entry.registration_id === from.registration_id ? to : entry),
      };
    });
  }, []);

  useEffect(() => {
    const dialog = proxyDialog.current;
    if (proxyOpen && !dialog?.open) dialog?.showModal();
    if (!proxyOpen && dialog?.open) dialog.close();
  }, [proxyOpen, loading]);

  const editedAvailability = availabilityDraft ?? availableSchedules;
  const savedSlotKeys = new Set(availableSchedules.map(availabilityKey));
  const editedSlotKeys = new Set(editedAvailability.map(availabilityKey));
  const availabilityDirty = savedSlotKeys.size !== editedSlotKeys.size ||
    [...editedSlotKeys].some((key) => !savedSlotKeys.has(key));
  const slotOwners = new Map(Object.entries(registrationsByStudent).flatMap(([studentId, regs]) =>
    regs.map((reg) => [reg.available_schedule_id, studentId] as const)));
  const proxyStudent = studentLimits.find((student) => student.id === selectedProxyStudent);
  const proxyOriginal = (registrationsByStudent[selectedProxyStudent] ?? []).map((reg) => reg.available_schedule_id);
  const proxyDirty = proxyOriginal.length !== proxySelections.length ||
    proxyOriginal.some((id) => !proxySelections.includes(id));

  const loadProxyStudent = (studentId: string) => {
    setSelectedProxyStudent(studentId);
    setProxySelections((registrationsByStudent[studentId] ?? []).map((reg) => reg.available_schedule_id));
    setProxyError("");
  };

  const openProxy = (studentId = "") => {
    loadProxyStudent(studentId);
    setProxyOpen(true);
  };

  const canDiscardProxy = async () => !proxyDirty || (await askConfirmation("Bỏ các thay đổi chưa lưu của đăng ký hộ?"));

  const closeProxy = async () => {
    if (!proxySaving && await canDiscardProxy()) setProxyOpen(false);
  };

  const changeProxyStudent = async (studentId: string) => {
    if (await canDiscardProxy()) loadProxyStudent(studentId);
  };

  const handleAddShift = async () => {
    if (!newShift.name || !newShift.start_time || !newShift.end_time) {
      showMessage("error", "Vui lòng nhập đủ thông tin ca.");
      return;
    }

    try {
      const res = await fetch("/api/admin/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newShift),
      });
      if (res.ok) {
        setNewShift({ name: "", start_time: "", end_time: "" });
        showMessage("success", "Đã thêm ca học thành công.");
        fetchData();
      } else {
        const data = await res.json();
        showMessage("error", data.error || "Không thể thêm ca.");
      }
    } catch {
      showMessage("error", "Lỗi kết nối.");
    }
  };

  const handleDeleteShift = async (id: string) => {
    if (!(await askConfirmation("Xoá ca học này sẽ xoá luôn tất cả lịch rảnh và đăng ký liên quan. Bạn có chắc không?"))) return;
    try {
      const res = await fetch(`/api/admin/shifts/${id}`, { method: "DELETE" });
      if (res.ok) {
        showMessage("success", "Đã xoá ca học.");
        fetchData();
      } else {
        const data = await res.json().catch(() => ({}));
        showMessage("error", data.error || "Không thể xoá ca.");
      }
    } catch {
      showMessage("error", "Lỗi kết nối.");
    }
  };

  const toggleAvailability = (day_of_week: number, shift_id: string) => {
    const isSlot = (slot: AvailableSchedule) => slot.day_of_week === day_of_week && slot.shift_id === shift_id;
    setAvailabilityDraft((draft) => {
      const current = draft ?? availableSchedules;
      return current.some(isSlot) ? current.filter((slot) => !isSlot(slot))
        : [...current, { id: "", day_of_week, shift_id }];
    });
  };

  const handleSelectAllAvailability = () => {
    const all: AvailableSchedule[] = [];
    DAYS.forEach((day) => {
      shifts.forEach((shift) => {
        all.push({ id: "", day_of_week: day.value, shift_id: shift.id });
      });
    });
    setAvailabilityDraft(all);
  };

  const handleClearAllAvailability = () => {
    setAvailabilityDraft([]);
  };

  const handleSaveAvailability = async () => {
    if (!availabilityDirty || saving) return;
    const affected = availableSchedules.filter((slot) =>
      !editedSlotKeys.has(availabilityKey(slot)) && slotOwners.has(slot.id)).length;
    if (affected && !(await askConfirmation(`Đóng các ca đã chọn sẽ xóa ${affected} lịch đã đăng ký. Tiếp tục lưu?`))) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/available-schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schedules: editedAvailability }),
      });
      if (res.ok) {
        setAvailabilityDraft(null);
        if (await fetchData()) showMessage("success", "Đã lưu lịch mở đăng ký.");
      } else {
        const data = await res.json().catch(() => ({}));
        showMessage("error", data.error || "Không thể lưu lịch mở.");
      }
    } catch {
      showMessage("error", "Lỗi kết nối.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateStudentLimit = async (studentId: string, maxShifts: number) => {
    try {
      const res = await fetch("/api/admin/student-limits", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: studentId, student_id: studentId, max_shifts: maxShifts }),
      });
      if (res.ok) {
        setStudentLimits((current) => current.map((student) =>
          student.id === studentId ? { ...student, max_shifts: maxShifts } : student));
        showMessage("success", "Đã cập nhật số ca tối đa.");
      } else {
        const data = await res.json().catch(() => ({}));
        showMessage("error", data.error || "Không thể cập nhật số ca tối đa.");
      }
    } catch {
      showMessage("error", "Lỗi kết nối.");
    }
  };

  const handleResetRegistration = async (studentId: string, studentName: string) => {
    if (!(await askConfirmation(`Bạn có chắc chắn muốn xoá toàn bộ lịch đăng ký của học sinh ${studentName}?`))) return;
    setProxySaving(true);
    setProxyError("");
    try {
      const res = await fetch(`/api/admin/schedule-registrations?student_id=${studentId}`, { method: "DELETE" });
      if (res.ok) {
        setRegistrationsByStudent((current) => ({ ...current, [studentId]: [] }));
        setProxyOpen(false);
        showMessage("success", `Đã xoá đăng ký của ${studentName}.`);
      } else {
        const data = await res.json().catch(() => ({}));
        setProxyError(data.error || "Không thể xoá lịch đăng ký.");
      }
    } catch {
      setProxyError("Lỗi kết nối.");
    } finally {
      setProxySaving(false);
    }
  };

  const toggleProxySelection = (availableScheduleId: string) => {
    setProxyError("");
    if (proxySelections.includes(availableScheduleId)) {
      setProxySelections(proxySelections.filter((id) => id !== availableScheduleId));
    } else {
      const studentObj = studentLimits.find((s) => s.id === selectedProxyStudent);
      const studentMax = typeof studentObj?.max_shifts === "number" ? studentObj.max_shifts : 3;
      if (proxySelections.length >= studentMax) {
        setProxyError(`Học sinh này chỉ được chọn tối đa ${studentMax} ca.`);
        return;
      }
      setProxySelections([...proxySelections, availableScheduleId]);
    }
  };

  const handleSaveProxy = async () => {
    if (!selectedProxyStudent || !proxyDirty || proxySaving) return;
    if (!proxySelections.length && !(await askConfirmation("Bỏ toàn bộ ca đã đăng ký của học sinh này?"))) return;
    setProxySaving(true);
    setProxyError("");
    try {
      const res = await fetch("/api/admin/schedule-registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: selectedProxyStudent, scheduleIds: proxySelections }),
      });
      if (res.ok) {
        setProxyOpen(false);
        const refreshed = await fetchData(false).catch(() => false);
        if (refreshed) showMessage("success", "Đã lưu đăng ký hộ.");
        else showMessage("error", "Đã lưu đăng ký hộ. Bấm Làm mới để tải lịch mới nhất.");
      } else {
        const data = await res.json().catch(() => ({}));
        setProxyError(data.error || "Không thể lưu đăng ký hộ.");
      }
    } catch {
      setProxyError("Lỗi kết nối.");
    } finally {
      setProxySaving(false);
    }
  };

  const handleApplyCurrentMonth = async () => {
    const { month: currentMonthNumber, year: currentYearNumber } = getVietnamCalendarMonth();
    const confirmed = (await askConfirmation(`Áp dụng toàn bộ lịch đăng ký hiện tại sang Google Calendar cho Tháng ${currentMonthNumber}/${currentYearNumber}?\n\n` +
      `Toàn bộ các ca đã đăng ký của học sinh sẽ được đồng bộ lên Google Calendar lặp lại hàng tuần cho đến hết ngày cuối cùng của Tháng ${currentMonthNumber}.`));
    if (!confirmed) return;

    setApplyingMonth(true);
    try {
      const result = await syncCurrentCalendarMonth();
      showMessage(result.failed ? "error" : "success", result.message);
      void fetchData(false);
    } catch (error) {
      showMessage("error", error instanceof Error ? error.message : "Không thể đồng bộ lịch cho tháng này.");
    } finally {
      setApplyingMonth(false);
    }
  };

  // Calculations for Command-Center Stats Bar
  const totalRegisteredStudents = studentLimits.filter(
    (s) => (registrationsByStudent[s.id] || []).length > 0
  ).length;

  const totalRegisteredSlots = Object.values(registrationsByStudent).reduce(
    (acc, regs) => acc + regs.length,
    0
  );

  // Filtered students in Section 4
  const filteredStudents = studentLimits.filter((student) => {
    const regs = registrationsByStudent[student.id] || [];
    const matchesSearch = student.full_name
      .toLowerCase()
      .includes(studentSearchTerm.toLowerCase().trim());
    if (!matchesSearch) return false;

    if (studentFilter === "registered") return regs.length > 0;
    if (studentFilter === "unregistered") return regs.length === 0;
    return true;
  });

  return (
    <div className={adminPageStyle}>
      <AdminPageHeader section="registration" actions={<>
          <Button variant="outline" onClick={handleCopyLink}>
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
            {copied ? "Đã sao chép" : "Sao chép link đăng ký"}
          </Button>
          <a href="/register-schedule" target="_blank" rel="noopener noreferrer"
            aria-label="Mở trang đăng ký của học sinh" title="Mở trang đăng ký của học sinh"
            className="inline-flex size-10 items-center justify-center rounded-full hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#0066cc] dark:hover:bg-white/10">
            <ExternalLink className="size-4" />
          </a>
          <Button variant="ghost" size="icon" disabled={saving || loading} onClick={async () => {
            if (availabilityDirty && !(await askConfirmation("Bỏ thay đổi lịch mở chưa lưu và làm mới dữ liệu?"))) return;
            setAvailabilityDraft(null);
            void fetchData();
          }} aria-label="Làm mới dữ liệu" title="Làm mới dữ liệu">
            <RefreshCw className="size-4" />
          </Button>
      </>} />

      <nav aria-label="Quản lý đăng ký" className={adminTabNavStyle + " grid-cols-3 sm:inline-grid sm:grid-cols-[repeat(3,minmax(8rem,1fr))]"}>
        {WORKSPACES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-current={workspace === id ? "page" : undefined}
            onClick={() => setWorkspace(id)}
            className={adminTabStyle(workspace === id)}>
            <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden />{label}
          </button>
        ))}
      </nav>

      {message.text && !proxyOpen && (
        <div role={message.type === "error" ? "alert" : "status"} className={clsx(
          "fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-lg items-center gap-3 rounded-2xl border p-3 text-sm shadow-lg lg:bottom-6",
          message.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
            : "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200",
        )}>
          <span className="flex-1">{message.text}</span>
          <Button variant="ghost" size="icon" aria-label="Đóng thông báo" onClick={() => setMessage({ type: "", text: "" })}><X className="size-4" /></Button>
        </div>
      )}

      {loading && <PanelLoading label="Đang tải lịch đăng ký…" />}

      {!loading && workspace === "calendar" && (
        <RegistrationCalendar shifts={shifts} schedules={availableSchedules} students={studentLimits}
          registrations={registrationsByStudent} onRefresh={refreshCalendar} onMoveConfirmed={applyCalendarMove}
          filter={calendarStudent} onFilterChange={setCalendarStudent}
          onOpenProxy={() => openProxy(calendarStudent)} onOpenSettings={() => setWorkspace("settings")} />
      )}

      {!loading && workspace === "students" && (
        <section aria-labelledby="registration-students" className={panelStyle}>
          <AdminCardHeader titleId="registration-students" title="Học sinh" icon={<Users />} divided
            description={<>{totalRegisteredStudents}/{studentLimits.length} học sinh đã có lịch</>}
            actions={<Button variant="outline" size="sm" onClick={() => openProxy()} disabled={!studentLimits.length}><Edit2 className="size-4" /> Đăng ký hộ</Button>} />
          <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
            <input type="search" aria-label="Tìm học sinh" placeholder="Tìm tên học sinh" value={studentSearchTerm}
              onChange={(e) => setStudentSearchTerm(e.target.value)} className={fieldStyle} />
            <select aria-label="Lọc theo trạng thái đăng ký" value={studentFilter} onChange={(e) => setStudentFilter(e.target.value as typeof studentFilter)} className={fieldStyle}>
              <option value="all">Tất cả học sinh</option>
              <option value="registered">Đã đăng ký</option>
              <option value="unregistered">Chưa đăng ký</option>
            </select>
          </div>
          {filteredStudents.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Không tìm thấy học sinh phù hợp.</p> : (
            <ul className="mt-4 divide-y divide-slate-200 dark:divide-white/10">
              {filteredStudents.map((student) => {
                const regs = [...(registrationsByStudent[student.id] ?? [])].sort((a, b) =>
                  a.day_of_week - b.day_of_week || (a.shift?.start_time ?? "").localeCompare(b.shift?.start_time ?? ""));
                return (
                  <li key={student.id} className="grid items-start gap-3 py-4 lg:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="font-semibold">{student.full_name}</h3>
                        <span className="text-xs text-slate-600 dark:text-slate-400">{regs.length}/{student.max_shifts} ca</span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {regs.length ? regs.map((reg) => (
                          <span key={reg.registration_id} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs text-blue-800 dark:bg-blue-950/60 dark:text-blue-200">
                            {DAYS.find((day) => day.value === reg.day_of_week)?.label} · {reg.shift?.start_time?.slice(0, 5)}–{reg.shift?.end_time?.slice(0, 5)}
                          </span>
                        )) : <span className="text-sm text-slate-500 dark:text-slate-400">Chưa có lịch</span>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <form className="flex items-center gap-1" onSubmit={(event) => {
                        event.preventDefault();
                        const value = Number(new FormData(event.currentTarget).get("limit"));
                        if (value !== student.max_shifts) void handleUpdateStudentLimit(student.id, value);
                      }}>
                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                          Tối đa
                          <input key={student.max_shifts} name="limit" type="number" min="0" required defaultValue={student.max_shifts}
                            aria-label={`Số ca tối đa của ${student.full_name}`} className="h-9 w-16 rounded-xl border border-slate-200 bg-white px-2 text-sm dark:border-white/10 dark:bg-[#1d1d1f]" />
                        </label>
                        <Button variant="ghost" size="sm" type="submit" aria-label={`Lưu giới hạn ca của ${student.full_name}`}>Lưu</Button>
                      </form>
                      {regs.length > 0 && (
                        <Button variant="ghost" size="sm" onClick={() => { setCalendarStudent(student.id); setWorkspace("calendar"); }}>Xem lịch</Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => openProxy(student.id)}>Đăng ký hộ</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {!loading && workspace === "settings" && (
        <div className="space-y-5">
          <div className={panelStyle}>
            <AdminCardHeader title="Khung giờ ca học" icon={<Clock />} divided className="mb-5"
              badge={<span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-white/10 dark:text-slate-300">{shifts.length} ca</span>} />

            <div className="space-y-4 max-w-3xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {shifts.map((shift) => (
                  <div
                    key={shift.id}
                    className="flex items-center justify-between bg-slate-50/80 dark:bg-slate-800/50 p-3.5 rounded-2xl border border-slate-200/60 dark:border-white/5 shadow-2xs hover:border-slate-300 dark:hover:border-white/10 transition-colors"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-slate-900 dark:text-white text-sm truncate">{shift.name}</div>
                      <div className="text-xs font-mono font-semibold text-[#0066cc] dark:text-blue-400 mt-0.5">
                        {shift.start_time.substring(0, 5)} – {shift.end_time.substring(0, 5)}
                      </div>
                    </div>
                    <button
                      disabled={availabilityDirty || saving} onClick={() => handleDeleteShift(shift.id)}
                      className="text-slate-400 hover:text-rose-600 p-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors"
                      title="Xoá ca này"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Add Shift Form */}
              <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 items-stretch sm:items-center mt-4 pt-4 border-t border-slate-100 dark:border-white/5">
                <input
                  type="text"
                  aria-label="Tên ca" placeholder="Tên ca, ví dụ Ca sáng"
                  value={newShift.name}
                  onChange={(e) => setNewShift({ ...newShift, name: e.target.value })}
                  className="w-full sm:flex-1 sm:min-w-[160px] px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/10 rounded-xl text-xs font-semibold outline-none focus:border-[#0066cc]"
                />
                <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:w-auto">
                  <TimeField24
                    label="Giờ bắt đầu" value={newShift.start_time}
                    onChange={(value) => setNewShift({ ...newShift, start_time: value })}
                    className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/10 rounded-xl text-xs font-semibold outline-none focus:border-[#0066cc]"
                  />
                  <span className="text-slate-400 font-bold">-</span>
                  <TimeField24
                    label="Giờ kết thúc" value={newShift.end_time}
                    onChange={(value) => setNewShift({ ...newShift, end_time: value })}
                    className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/10 rounded-xl text-xs font-semibold outline-none focus:border-[#0066cc]"
                  />
                </div>
                <Button
                  disabled={availabilityDirty || saving} onClick={handleAddShift}
                  size="sm"
                  className="rounded-xl bg-[#0066cc] hover:bg-[#0052a3] text-white w-full sm:w-auto shadow-sm"
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Thêm ca
                </Button>
              </div>
            </div>
          </div>

          <div className={panelStyle}>
            <AdminCardHeader title="Lịch mở đăng ký" icon={<Calendar />} divided className="mb-5"
              description={<>
                <p>Chọn những ngày và khung giờ học sinh được đăng ký.</p>
                {availabilityDirty && <p role="status" className="mt-1 text-amber-700 dark:text-amber-300">Lưu hoặc bỏ thay đổi lịch mở trước khi sửa khung giờ.</p>}
              </>} actions={<>
                {availabilityDirty && <Button variant="ghost" size="sm" disabled={saving} onClick={() => setAvailabilityDraft(null)}>Bỏ thay đổi</Button>}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={saving || !shifts.length} onClick={handleSelectAllAvailability}
                  className="rounded-full text-xs font-semibold px-3.5 border-slate-200 dark:border-white/10"
                  title="Tích chọn mở toàn bộ ca"
                >
                  Chọn tất cả
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={saving || !editedAvailability.length} onClick={handleClearAllAvailability}
                  className="rounded-full text-xs font-semibold px-3.5 border-slate-200 dark:border-white/10"
                  title="Bỏ chọn toàn bộ ca"
                >
                  Bỏ chọn tất cả
                </Button>
                <Button
                  variant="brand"
                  size="sm"
                  onClick={handleSaveAvailability}
                  disabled={saving || !availabilityDirty}
                >
                  {saving ? <RefreshCw className="h-4 w-4 mr-1.5 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
                  Lưu lịch mở
                </Button>
              </>} />

            {shifts.length === 0 ? (
              <p className="text-slate-500 text-center py-8 text-sm">Chưa có ca học nào. Vui lòng thêm ca học ở khối trên trước.</p>
            ) : (
              <div tabIndex={0} aria-label="Bảng ca mở cuộn ngang" className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 font-bold">
                    <tr>
                      <th className="px-4 py-3.5 border-b border-slate-200 dark:border-white/5 w-32 sticky left-0 bg-slate-50 dark:bg-slate-800/90 backdrop-blur z-10 font-bold text-xs uppercase tracking-wider">
                        Thứ \ Ca
                      </th>
                      {shifts.map((shift) => (
                        <th key={shift.id} className="px-4 py-3.5 border-b border-slate-200 dark:border-white/5 text-center min-w-[130px]">
                          <div className="font-bold text-slate-900 dark:text-white">{shift.name}</div>
                          <div className="text-xs text-[#0066cc] dark:text-blue-400 font-mono font-semibold mt-0.5">
                            {shift.start_time.substring(0, 5)} – {shift.end_time.substring(0, 5)}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((day) => (
                      <tr key={day.value} className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3.5 font-bold text-slate-800 dark:text-slate-200 sticky left-0 bg-white/90 dark:bg-[#1d1d1f]/90 backdrop-blur z-10 border-r border-slate-100 dark:border-white/5">
                          {day.label}
                        </td>
                        {shifts.map((shift) => {
                          const isAvailable = editedAvailability.some(
                            (s) => s.day_of_week === day.value && s.shift_id === shift.id
                          );
                          return (
                            <td key={shift.id} className="px-4 py-3.5 text-center">
                              <label className="relative inline-flex items-center justify-center cursor-pointer p-2 group">
                                <input
                                  type="checkbox"
                                  checked={isAvailable}
                                  disabled={saving}
                                  aria-label={`Mở ${shift.name}, ${day.label}`}
                                  onChange={() => toggleAvailability(day.value, shift.id)}
                                  className="sr-only peer"
                                />
                                <div className="w-7 h-7 border-2 border-slate-300 dark:border-slate-600 rounded-xl peer-checked:bg-[#0066cc] peer-checked:border-[#0066cc] flex items-center justify-center transition-all duration-200 shadow-2xs group-hover:scale-105 active:scale-95">
                                  <svg
                                    className={`w-4 h-4 text-white ${
                                      isAvailable ? "opacity-100 scale-100" : "opacity-0 scale-50"
                                    } transition-all duration-200`}
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                  </svg>
                                </div>
                              </label>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <section className={panelStyle} aria-labelledby="registration-google">
            <AdminCardHeader titleId="registration-google" title="Google Calendar" icon={<CalendarSync />}
              description="Đồng bộ toàn bộ lịch đã đăng ký cho tháng hiện tại." actions={
                <Button variant="outline" size="sm" onClick={handleApplyCurrentMonth} loading={applyingMonth} disabled={!totalRegisteredSlots}>
                  <CalendarSync className="size-4" /> Đồng bộ tháng này
                </Button>
              } />
          </section>
        </div>
      )}

      <dialog ref={proxyDialog} onCancel={(e) => { e.preventDefault(); closeProxy(); }} aria-labelledby="proxy-title"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-[2rem] bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/45 dark:bg-[#1d1d1f] dark:text-white">
        {proxyOpen && (
          <div className="flex max-h-[90dvh] flex-col overflow-y-auto">
            <header className="shrink-0 border-b border-slate-200 px-4 py-3 dark:border-white/10 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="proxy-title" className="text-xl font-bold">Đăng ký hộ</h2>
                  <p className="mt-1 hidden text-sm text-slate-600 dark:text-slate-400 sm:block">Chọn toàn bộ ca hằng tuần cho một học sinh trong một lần lưu.</p>
                </div>
                <Button variant="ghost" size="icon" onClick={closeProxy} disabled={proxySaving} aria-label="Đóng đăng ký hộ"><X className="size-5" /></Button>
              </div>
              <label className="mt-3 block text-sm font-medium">
                Học sinh
                <select value={selectedProxyStudent} disabled={proxySaving} onChange={(e) => changeProxyStudent(e.target.value)} className={fieldStyle + " mt-1 w-full"}>
                  <option value="">Chọn học sinh</option>
                  {studentLimits.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}
                </select>
              </label>
            </header>

            <div className="min-h-24 space-y-3 overflow-y-auto p-4 sm:px-6">
              {selectedProxyStudent && !availableSchedules.length && <p className="text-sm text-slate-500">Chưa có ca nào được mở.</p>}
              {selectedProxyStudent && DAYS.map((day) => {
                const daySlots = availableSchedules
                  .filter((slot) => slot.day_of_week === day.value)
                  .flatMap((slot) => {
                    const shift = shifts.find((item) => item.id === slot.shift_id);
                    return shift ? [{ slot, shift }] : [];
                  })
                  .sort((a, b) => a.shift.start_time.localeCompare(b.shift.start_time));
                if (!daySlots.length) return null;
                return (
                  <fieldset key={day.value} disabled={proxySaving} className="rounded-2xl border border-slate-200 px-3 pb-3 dark:border-white/10">
                    <legend className="px-1 text-sm font-semibold">{day.label}</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {daySlots.map(({ slot, shift }) => {
                        const owner = slotOwners.get(slot.id);
                        const occupied = owner && owner !== selectedProxyStudent;
                        return (
                          <label key={slot.id} className={clsx("flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm",
                            occupied ? "border-transparent bg-slate-50 text-slate-500 dark:bg-white/5 dark:text-slate-400"
                              : "cursor-pointer border-slate-200 has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50 dark:border-white/10 dark:has-[:checked]:bg-blue-950/50")}>
                            <input type="checkbox" className="size-4 accent-[#0066cc]" disabled={Boolean(occupied)}
                              checked={proxySelections.includes(slot.id)} onChange={() => toggleProxySelection(slot.id)} />
                            <span className="min-w-0">
                              <span className="block font-medium">{shift.name} · {shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</span>
                              {occupied && <span className="text-xs">Đã có học sinh</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </div>

            <footer className="shrink-0 space-y-2 border-t border-slate-200 p-3 dark:border-white/10 sm:px-6">
              {proxyError && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{proxyError}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-slate-600 dark:text-slate-400">{proxyStudent ? `${proxySelections.length}/${proxyStudent.max_shifts} ca đã chọn` : "Chưa chọn học sinh"}</span>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Button variant="ghost" onClick={closeProxy} disabled={proxySaving}>Hủy</Button>
                  <Button variant="brand" className="flex-1" loading={proxySaving} onClick={handleSaveProxy} disabled={!proxyStudent || !proxyDirty || proxySelections.length > proxyStudent.max_shifts}>Lưu đăng ký</Button>
                </div>
              </div>
              {proxyStudent && proxyOriginal.length > 0 && (
                <button type="button" disabled={proxySaving} onClick={() => handleResetRegistration(proxyStudent.id, proxyStudent.full_name)}
                  className="min-h-9 rounded-xl px-1 text-sm text-rose-700 hover:underline disabled:opacity-50 dark:text-rose-300">Xóa toàn bộ lịch của học sinh</button>
              )}
            </footer>
          </div>
        )}
      </dialog>
    </div>
  );
}
