'use client';

import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useAdminAssignments } from "@/features/admin/hooks/useAdminAssignments";
import { MathText } from "@/components/MathText";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { Badge } from "@/components/ui/Badge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import {
  Users,
  Calendar,
  Clock,
  BookOpen,
  Plus,
  RefreshCw,
  Copy,
  ChevronRight,
  CheckCircle2,
  CalendarDays,
  FileText,
  ArrowUpRight,
  Check
} from "lucide-react";
import { addSession } from "@/features/admin/schedule/lib/teachingService";
import { addStudent } from "@/features/admin/schedule/lib/studentService";
import { supabase } from "@/features/admin/schedule/lib/supabase";
import { CreateAssignmentModal } from "@/features/admin/components/CreateAssignmentModal";
import { CalendarMonthReminder } from "@/features/admin/schedule/components/CalendarMonthReminder";

interface StudentOverview {
  id: string;
  fullName: string;
  email?: string;
  createdAt: string;
  monthlySessionCount: number;
  sessionSubjects: Record<string, number>;
  registeredWeeklyShifts: Array<{
    dayOfWeek: number;
    shiftName: string;
    startTime: string;
    endTime: string;
  }>;
}

interface ShiftItem {
  registrationId: string;
  studentId: string;
  studentName: string;
  shiftName: string;
  startTime: string;
  endTime: string;
}

interface DashboardStatsData {
  summary: {
    totalSystemStudents: number;
    totalMonthlySessions: number;
    totalWeeklyShifts: number;
    totalAssignments: number;
    visibleAssignments: number;
    currentMonth: number;
    currentYear: number;
  };
  students: StudentOverview[];
  weeklyShiftsByDay: Record<number, ShiftItem[]>;
  recentAssignments: any[];
}

const DAYS = [
  { value: 2, label: "Thứ 2", short: "T2" },
  { value: 3, label: "Thứ 3", short: "T3" },
  { value: 4, label: "Thứ 4", short: "T4" },
  { value: 5, label: "Thứ 5", short: "T5" },
  { value: 6, label: "Thứ 6", short: "T6" },
  { value: 7, label: "Thứ 7", short: "T7" },
  { value: 8, label: "Chủ nhật", short: "CN" },
];

const formatTimeShort = (timeStr?: string) => {
  if (!timeStr) return "";
  const parts = timeStr.trim().split(":");
  if (parts.length >= 2) {
    return `${parts[0]}:${parts[1]}`;
  }
  return timeStr;
};

export default function AdminDashboardPage() {
  const { data: assignments = [], isLoading: isAssignmentsLoading, refetch: refetchAssignments } = useAdminAssignments();
  const { addToast } = useToast();

  const [statsData, setStatsData] = useState<DashboardStatsData | null>(null);
  const [statsError, setStatsError] = useState(false);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateAssignmentModal, setShowCreateAssignmentModal] = useState(false);

  const [monthlySessions, setMonthlySessions] = useState<Array<{
    id: string;
    teaching_date: string;
    subject: string;
    student_id: string;
    studentName?: string;
  }>>([]);

  const [scheduleStudents, setScheduleStudents] = useState<Array<{
    id: string;
    name: string;
    color?: string;
  }>>([]);

  const [togglingKeys, setTogglingKeys] = useState<Record<string, boolean>>({});
  const attendancePending = useRef(false);

  const vietnamToday = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayJsDay = vietnamToday.getUTCDay();
  const todayDayOfWeek = todayJsDay === 0 ? 8 : todayJsDay + 1;
  const [selectedDay, setSelectedDay] = useState<number>(todayDayOfWeek);
  const dayTabsRef = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    const tab = dayTabsRef.current[selectedDay];
    const strip = tab?.parentElement;
    if (!tab || !strip) return;
    const centered = tab.getBoundingClientRect().left - strip.getBoundingClientRect().left +
      strip.scrollLeft - (strip.clientWidth - tab.clientWidth) / 2;
    strip.scrollTo({ left: centered });
  }, [selectedDay]);

  const getTargetDateForDayOfWeek = (targetDayValue: number): Date => {
    const today = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const currentJsDay = today.getUTCDay();
    const currentDayValue = currentJsDay === 0 ? 8 : currentJsDay + 1;
    const diff = targetDayValue - currentDayValue;
    const target = new Date(today);
    target.setUTCDate(today.getUTCDate() + diff);
    return target;
  };

  const formatDateIso = (d: Date): string => {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const formatDateShortVi = (d: Date): string => {
    const day = String(d.getUTCDate()).padStart(2, "0");
    const month = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${day}/${month}`;
  };

  const fetchDashboardStats = async (optimisticNewSession?: any, deletedSessionId?: string) => {
    try {
      const res = await fetch(`/api/admin/dashboard-stats?_t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Dashboard data unavailable");
      if (res.ok) {
        const data = await res.json();
        setStatsError(false);
        setStatsData(data);
        if (data.monthlySessions) {
          setMonthlySessions((prev) => {
            let nextSessions = data.monthlySessions as typeof prev;
            if (optimisticNewSession && !nextSessions.some((s) => s.id === optimisticNewSession.id)) {
              nextSessions = [...nextSessions, optimisticNewSession];
            }
            if (deletedSessionId) {
              nextSessions = nextSessions.filter((s) => s.id !== deletedSessionId);
            }
            return nextSessions;
          });
        }
        if (data.scheduleStudents) {
          setScheduleStudents(data.scheduleStudents);
        }
      }
    } catch (err) {
      console.error("Failed to fetch dashboard stats:", err);
      setStatsError(true);
    } finally {
      setIsLoadingStats(false);
      setIsRefreshing(false);
    }
  };

  const handleToggleSubjectSession = async (
    shiftStudentName: string,
    targetDayValue: number,
    subject: "Toan" | "Ly"
  ) => {
    const targetDateObj = getTargetDateForDayOfWeek(targetDayValue);
    const targetDateStr = formatDateIso(targetDateObj);
    const formattedDateVi = formatDateShortVi(targetDateObj);
    const subjectNameVi = subject === "Toan" ? "Toán" : "Lý";
    const toggleKey = `${shiftStudentName}-${targetDateStr}-${subject}`;

    const isCurrentMonth = targetDateStr.slice(0, 7) === formatDateIso(vietnamToday).slice(0, 7);
    if (attendancePending.current || statsError || targetDateStr > formatDateIso(vietnamToday)) return;
    const matching = scheduleStudents.filter((student) =>
      student.name.trim().toLowerCase() === shiftStudentName.trim().toLowerCase());
    if (matching.length > 1) {
      addToast({ title: "Có nhiều học sinh trùng tên", description: "Mở Lịch dạy, chọn đúng hồ sơ rồi ghi buổi.", variant: "error" });
      return;
    }
    if (!matching.length && !window.confirm(`Tạo hồ sơ lịch dạy cho ${shiftStudentName} với mức 200.000 đ/buổi và ghi buổi ${subjectNameVi}?`)) return;
    attendancePending.current = true;
    setTogglingKeys((prev) => ({ ...prev, [toggleKey]: true }));

    try {
      let matchedStudent = matching[0];

      if (!matchedStudent) {
        const newSt = await addStudent(shiftStudentName, 200000, "#0066cc");
        matchedStudent = { id: newSt.id, name: newSt.name, color: newSt.color };
        setScheduleStudents((prev) => [...prev, matchedStudent!]);
      }

      const studentId = matchedStudent.id;

      const existingSession = monthlySessions.find(
        (s) =>
          s.student_id === studentId &&
          s.teaching_date === targetDateStr &&
          (s.subject === subject ||
            (subject === "Toan" && s.subject === "Toán") ||
            (subject === "Ly" && s.subject === "Lý"))
      );

      if (existingSession) {
        if (!window.confirm(`Bỏ buổi ${subjectNameVi} ngày ${formattedDateVi} của ${shiftStudentName}?`)) return;
        // Optimistic UI state removal
        setMonthlySessions((prev) => prev.filter((s) => s.id !== existingSession.id));
        setStatsData((prev) => {
          if (!prev || !isCurrentMonth) return prev;
          return {
            ...prev,
            summary: {
              ...prev.summary,
              totalMonthlySessions: Math.max(0, prev.summary.totalMonthlySessions - 1),
            },
            students: prev.students.map((st) => {
              if (st.fullName.trim().toLowerCase() === shiftStudentName.trim().toLowerCase()) {
                const curCount = st.sessionSubjects[subject] || 0;
                return {
                  ...st,
                  monthlySessionCount: Math.max(0, st.monthlySessionCount - 1),
                  sessionSubjects: {
                    ...st.sessionSubjects,
                    [subject]: Math.max(0, curCount - 1),
                  },
                };
              }
              return st;
            }),
          };
        });

        const { error } = await supabase
          .from("teaching_sessions")
          .delete()
          .eq("id", existingSession.id);

        if (error) throw error;

        addToast({
          title: `Đã bỏ môn ${subjectNameVi}`,
          description: `Đã hủy buổi ${subjectNameVi} ngày ${formattedDateVi} cho ${shiftStudentName}`,
          variant: "info",
          duration: 3000,
        });

        await fetchDashboardStats(undefined, existingSession.id);
      } else {
        const newSess = await addSession(targetDateStr, subject, studentId);
        const newSessionItem = {
          id: newSess.id,
          teaching_date: targetDateStr,
          subject,
          student_id: studentId,
          studentName: shiftStudentName,
        };

        // Optimistic UI state addition
        setMonthlySessions((prev) => [...prev, newSessionItem]);
        setStatsData((prev) => {
          if (!prev || !isCurrentMonth) return prev;
          return {
            ...prev,
            summary: {
              ...prev.summary,
              totalMonthlySessions: prev.summary.totalMonthlySessions + 1,
            },
            students: prev.students.map((st) => {
              if (st.fullName.trim().toLowerCase() === shiftStudentName.trim().toLowerCase()) {
                const curCount = st.sessionSubjects[subject] || 0;
                return {
                  ...st,
                  monthlySessionCount: st.monthlySessionCount + 1,
                  sessionSubjects: {
                    ...st.sessionSubjects,
                    [subject]: curCount + 1,
                  },
                };
              }
              return st;
            }),
          };
        });

        addToast({
          title: `Đã ghi nhận buổi ${subjectNameVi}!`,
          description: `Đã lưu 1 buổi học ${subjectNameVi} ngày ${formattedDateVi} cho ${shiftStudentName}`,
          variant: "success",
          duration: 3000,
        });

        await fetchDashboardStats(newSessionItem);
      }
    } catch (err) {
      console.error("Error toggling subject session:", err);
      addToast({
        title: "Lỗi lưu buổi học",
        description: "Có lỗi xảy ra khi lưu vào cơ sở dữ liệu",
        variant: "error",
      });
      fetchDashboardStats();
    } finally {
      attendancePending.current = false;
      setTogglingKeys((prev) => ({ ...prev, [toggleKey]: false }));
    }
  };

  useEffect(() => {
    fetchDashboardStats();
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([refetchAssignments(), fetchDashboardStats()]);
  };

  const handleCopyLink = (assignmentId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const url = `${window.location.origin}/assignments/${assignmentId}/start`;
    navigator.clipboard.writeText(url).then(() => {
      addToast({
        title: "Đã sao chép!",
        description: "Link bài tập đã được sao chép vào clipboard",
        variant: "success",
        duration: 3000,
      });
    }).catch(() => {
      addToast({
        title: "Lỗi",
        description: "Không thể sao chép link",
        variant: "error",
        duration: 3000,
      });
    });
  };

  const summary = statsData?.summary || {
    totalSystemStudents: 0,
    totalMonthlySessions: 0,
    totalWeeklyShifts: 0,
    totalAssignments: assignments.length,
    visibleAssignments: assignments.filter(a => !a.is_hidden).length,
    currentMonth: new Date().getMonth() + 1,
    currentYear: new Date().getFullYear(),
  };

  const studentsList = statsData?.students || [];
  const weeklyShiftsByDay = statsData?.weeklyShiftsByDay || {};
  const currentDayShifts = weeklyShiftsByDay[selectedDay] || [];
  const viewedDate = formatDateIso(getTargetDateForDayOfWeek(selectedDay));
  const currentDate = formatDateIso(vietnamToday);
  const futureDate = viewedDate > currentDate;
  const attendanceBusy = Object.values(togglingKeys).some(Boolean);

  return (
    <div className={adminPageStyle}>
      <AdminPageHeader title="Tổng quan" description={`Hoạt động giảng dạy tháng ${summary.currentMonth}/${summary.currentYear}`}
        actions={<>
          <a href="#attendance" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-blue-50 px-3 text-sm font-semibold text-[#0066cc] hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300"><CalendarDays className="size-4" aria-hidden /> Điểm danh</a>
          <Button variant="outline" onClick={handleRefresh} disabled={isLoadingStats} loading={isRefreshing}><RefreshCw className="size-4" /> Làm mới</Button>
          <Button variant="brand" onClick={() => setShowCreateAssignmentModal(true)}><Plus className="size-4" /> Tạo bài tập</Button>
        </>} />
      {summary.totalWeeklyShifts > 0 && <CalendarMonthReminder />}
      {statsError && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          {statsData ? "Số liệu mới chưa tải được. Đang hiển thị dữ liệu lần tải trước." : "Chưa tải được số liệu tổng quan."} Bấm Làm mới để thử lại.
        </p>
      )}

      <section aria-label="Công việc và số liệu" className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        {[
          { href: "/admin/schedule", label: "Buổi dạy tháng này", action: "Điểm danh và học phí", value: summary.totalMonthlySessions, waiting: isLoadingStats, icon: CalendarDays, color: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
          { href: "/admin/teaching-schedule", label: "Ca đã đăng ký", action: "Xếp lịch tuần", value: summary.totalWeeklyShifts, waiting: isLoadingStats, icon: Clock, color: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" },
          { href: "/admin/assignments", label: "Bài đang hiển thị", action: "Kho bài tập", value: summary.visibleAssignments, waiting: isAssignmentsLoading, icon: BookOpen, color: "bg-blue-50 text-[#0066cc] dark:bg-blue-950 dark:text-blue-300" },
          { href: "/admin/stats", label: "Học sinh có tài khoản", action: "Tra cứu kết quả", value: summary.totalSystemStudents, waiting: isLoadingStats, icon: Users, color: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
        ].map(({ href, label, action, value, waiting, icon: Icon, color }) => (
          <Link key={href} href={href} className="group flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition-colors hover:border-blue-400 dark:border-white/10 dark:bg-[#1d1d1f] dark:hover:border-blue-500 sm:p-4">
            <div className="flex items-start justify-between gap-1">
              <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${color}`}><Icon className="size-[18px]" aria-hidden /></span>
              <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </div>
            <div>
              <p className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{waiting || (statsError && !statsData && href !== "/admin/assignments") ? "—" : value}</p>
              <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">{label}</p>
              <p className="mt-2 text-xs font-semibold text-[#0066cc] dark:text-blue-300">{action}</p>
            </div>
          </Link>
        ))}
      </section>

      {/* Main Content Grid: 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">

        {/* Left Column: Weekly Schedule & Registered Students Roster */}
        <div className="lg:col-span-2 space-y-6">

          {/* Weekly attendance */}
          <div id="attendance" className="scroll-mt-4 space-y-4">
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-[-0.01em] flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                  Lịch dạy trong tuần
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Lịch phân ca giảng dạy theo các ngày trong tuần của học sinh đã đăng ký.
                </p>
              </div>
              <Link href="/admin/teaching-schedule">
                <Button variant="outline" size="sm" className="rounded-full bg-white/50 dark:bg-slate-800/50 backdrop-blur-sm border-slate-200 dark:border-slate-700 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40">
                  Quản lý Ca dạy
                  <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </Link>
            </div>

            <div className="rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-5 sm:p-7 space-y-6">

              {/* Horizontal day strip can be swiped on touch screens. */}
              <div className="flex snap-x snap-mandatory touch-pan-x gap-1.5 overflow-x-auto overscroll-x-contain rounded-[1.25rem] border border-black/[0.04] bg-slate-100/80 p-1.5 shadow-inner scroll-smooth no-scrollbar dark:border-white/5 dark:bg-[#121214]/80 sm:gap-2 sm:rounded-[1.75rem] sm:p-2">
                {DAYS.map((day) => {
                  const isSelected = selectedDay === day.value;
                  const isToday = todayDayOfWeek === day.value;
                  const targetDateObj = getTargetDateForDayOfWeek(day.value);
                  const formattedDateVi = formatDateShortVi(targetDateObj);
                  const targetDateStr = formatDateIso(targetDateObj);

                  const recordedSessionsCount = monthlySessions.filter(
                    (s) => s.teaching_date === targetDateStr
                  ).length;

                  return (
                    <button
                      key={day.value}
                      ref={(element) => {
                        dayTabsRef.current[day.value] = element;
                      }}
                      onClick={() => setSelectedDay(day.value)}
                      className={`flex min-w-[76px] shrink-0 snap-center flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-bold transition-all duration-300 ease-spring active:scale-95 sm:min-w-[95px] sm:gap-1.5 sm:rounded-2xl sm:px-2 sm:py-2.5 sm:text-xs ${isSelected
                          ? "bg-white dark:bg-[#202024] text-[#0066cc] dark:text-blue-400 shadow-sm border border-blue-500/25 scale-[1.02]"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/5"
                        }`}
                    >
                      <div className="flex items-center gap-1 sm:gap-1.5">
                          <span className="whitespace-nowrap sm:hidden">{day.short}</span>
                          <span className="hidden whitespace-nowrap sm:inline sm:text-[13px]">{day.label}</span>
                        {isToday && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#0066cc] dark:bg-blue-400 shadow-xs shrink-0" />
                        )}
                      </div>
                      <div className="flex w-full items-center justify-center gap-1 px-0.5 text-[9px] sm:justify-between sm:px-1 sm:text-[10px]">
                        <span className={`whitespace-nowrap ${isSelected ? "text-[#0066cc]/90 dark:text-blue-300 font-bold" : "text-slate-400"}`}>
                          {formattedDateVi}
                        </span>
                        {recordedSessionsCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 font-extrabold text-[9px] sm:text-[10px]">
                            <span className="sm:hidden">{recordedSessionsCount}b</span>
                            <span className="hidden sm:inline">{recordedSessionsCount} buổi</span>
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Shifts Subheader */}
              <div className="flex items-center justify-between px-1 border-b border-black/5 dark:border-white/5 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-xl bg-blue-500/10 dark:bg-blue-500/20 text-[#0066cc] dark:text-blue-400 flex items-center justify-center font-bold shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      Ca dạy {DAYS.find((d) => d.value === selectedDay)?.label} - {formatDateShortVi(getTargetDateForDayOfWeek(selectedDay))}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      {futureDate ? "Đang xem lịch sắp tới." : "Chọn môn đã dạy để ghi nhận buổi học."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Shifts List with Interactive Subject Checkboxes */}
              {isLoadingStats ? (
                <div className="py-12 text-center text-slate-400 text-sm animate-pulse">Đang tải lịch ca dạy...</div>
              ) : currentDayShifts.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-sm flex flex-col items-center gap-2.5">
                  <div className="p-3.5 rounded-2xl bg-slate-100 dark:bg-white/5 text-slate-400">
                    <Clock className="w-8 h-8" />
                  </div>
                  <p className="font-bold text-slate-700 dark:text-slate-300">Không có ca dạy cố định vào {DAYS.find((d) => d.value === selectedDay)?.label}</p>
                  <p className="text-xs text-slate-400 max-w-sm">Học sinh chưa đăng ký ca dạy cố định vào ngày này.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  {currentDayShifts.map((shift) => {
                    const targetDateStr = formatDateIso(getTargetDateForDayOfWeek(selectedDay));
                    const matches = scheduleStudents.filter(
                      (s) => s.name.trim().toLowerCase() === shift.studentName.trim().toLowerCase()
                    );
                    const matchedSt = matches.length === 1 ? matches[0] : undefined;
                    const stId = matchedSt?.id;
                    const canRecord = !futureDate && !statsError && matches.length < 2;

                    const isToanChecked = monthlySessions.some(
                      (s) =>
                        s.student_id === stId &&
                        s.teaching_date === targetDateStr &&
                        (s.subject === "Toan" || s.subject === "Toán")
                    );

                    const isLyChecked = monthlySessions.some(
                      (s) =>
                        s.student_id === stId &&
                        s.teaching_date === targetDateStr &&
                        (s.subject === "Ly" || s.subject === "Lý")
                    );

                    const isTogglingToan = togglingKeys[`${shift.studentName}-${targetDateStr}-Toan`];
                    const isTogglingLy = togglingKeys[`${shift.studentName}-${targetDateStr}-Ly`];

                    return (
                      <div
                        key={shift.registrationId}
                        className="p-4 rounded-[2rem] bg-gradient-to-b from-white to-slate-50/60 dark:from-[#202024]/90 dark:to-[#18181b]/90 border border-slate-200/80 dark:border-white/10 shadow-sm hover:shadow-md hover:border-blue-500/30 transition-all duration-300 ease-spring flex flex-col justify-between gap-3.5 group"
                      >
                        {/* Student Name & Shift Info */}
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="h-10 w-10 shrink-0 rounded-2xl flex items-center justify-center text-white font-extrabold text-sm shadow-md"
                              style={{ backgroundColor: matchedSt?.color || "#0066cc" }}
                            >
                              {shift.studentName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <h4 className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white truncate tracking-[-0.01em]">
                                {shift.studentName}
                              </h4>
                              <p className="text-[11px] sm:text-xs text-indigo-600 dark:text-indigo-400 font-semibold flex items-center gap-1 mt-0.5">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span className="truncate">{shift.shiftName} ({formatTimeShort(shift.startTime)} – {formatTimeShort(shift.endTime)})</span>
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Interactive Attendance Checkboxes Row */}
                        {matches.length > 1 && (
                          <Link href="/admin/schedule" className="text-xs font-semibold text-[#0066cc] hover:underline dark:text-blue-300">Trùng tên · Chọn hồ sơ trong Lịch dạy</Link>
                        )}
                        <div className="pt-2.5 border-t border-black/5 dark:border-white/5 flex flex-wrap items-center gap-2">
                          <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider shrink-0 mr-0.5">
                            Điểm danh:
                          </span>

                          {/* Checkbox 1: Toán */}
                          <button
                            type="button"
                            onClick={() => handleToggleSubjectSession(shift.studentName, selectedDay, "Toan")}
                            disabled={!canRecord || attendanceBusy}
                            aria-pressed={isToanChecked} aria-busy={isTogglingToan || undefined}
                            className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all duration-200 active:scale-95 disabled:opacity-50 ${isToanChecked
                                ? "bg-[#0066cc] text-white border-[#0066cc] shadow-md shadow-blue-500/25"
                                : "bg-blue-500/10 dark:bg-blue-500/15 text-[#0066cc] dark:text-blue-300 border-blue-500/20 hover:bg-blue-500/20"
                              }`}
                          >
                            <div className={`w-3.5 h-3.5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${isToanChecked ? "bg-white border-white text-[#0066cc]" : "border-blue-400 bg-white dark:bg-slate-900"
                              }`}>
                              {isToanChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                            <span>Toán</span>
                          </button>

                          {/* Checkbox 2: Lý */}
                          <button
                            type="button"
                            onClick={() => handleToggleSubjectSession(shift.studentName, selectedDay, "Ly")}
                            disabled={!canRecord || attendanceBusy}
                            aria-pressed={isLyChecked} aria-busy={isTogglingLy || undefined}
                            className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all duration-200 active:scale-95 disabled:opacity-50 ${isLyChecked
                                ? "bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-500/25"
                                : "bg-indigo-500/10 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/20 hover:bg-indigo-500/20"
                              }`}
                          >
                            <div className={`w-3.5 h-3.5 rounded-md border flex items-center justify-center transition-colors shrink-0 ${isLyChecked ? "bg-white border-white text-indigo-600" : "border-indigo-400 bg-white dark:bg-slate-900"
                              }`}>
                              {isLyChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                            <span>Lý</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Registered System Students List with Session Count from /admin/schedule */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-[-0.01em] flex items-center gap-2">
                  <Users className="h-5 w-5 text-[#0066cc] dark:text-blue-400" />
                  Học sinh trong hệ thống & Số buổi học
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Dữ liệu ghi nhận số buổi dạy thực tế (tháng {summary.currentMonth}) và ca đăng ký tuần.
                </p>
              </div>
              <Link href="/admin/schedule">
                <Button variant="outline" size="sm" className="rounded-full bg-white/50 dark:bg-slate-800/50 backdrop-blur-sm border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0066cc] hover:bg-blue-50 dark:hover:bg-blue-950/40">
                  Chi tiết Lịch dạy
                  <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </Link>
            </div>

            <div className="rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-5 sm:p-7 space-y-5">
              {isLoadingStats ? (
                <div className="py-10 text-center text-slate-400 text-sm animate-pulse">Đang nạp danh sách học sinh...</div>
              ) : studentsList.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-sm">Chưa có học sinh hệ thống nào được đăng ký.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  {studentsList.map((st) => (
                    <div
                      key={st.id}
                      className="p-5 sm:p-6 rounded-[2rem] bg-gradient-to-b from-white to-slate-50/60 dark:from-[#202024]/90 dark:to-[#18181b]/90 border border-slate-200/80 dark:border-white/10 hover:border-blue-500/40 hover:shadow-lg transition-all duration-300 ease-spring group flex flex-col justify-between"
                    >
                      <div>
                        {/* Student Avatar + Identity Header */}
                        <div className="flex items-center justify-between gap-3 mb-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative">
                              <div className="absolute inset-0 bg-[#0066cc] rounded-2xl blur opacity-30 group-hover:opacity-50 transition-opacity" />
                              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0066cc] to-[#004bb5] text-white font-bold text-lg shadow-md shadow-blue-500/25">
                                {st.fullName.charAt(0).toUpperCase()}
                              </div>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-[16px] font-bold text-slate-900 dark:text-white truncate tracking-[-0.01em] group-hover:text-[#0066cc] dark:group-hover:text-blue-400 transition-colors">
                                  {st.fullName}
                                </h3>
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-[#0066cc] dark:text-blue-300 border border-blue-500/20">
                                  Học sinh
                                </span>
                              </div>
                              {st.email && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {st.email}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Monthly Sessions Highlight Bar */}
                        <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 flex items-center justify-between shadow-xs mb-4">
                          <div className="flex items-center gap-2">
                            <div className="p-1.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-4 w-4" />
                            </div>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                              Buổi dạy thực tế (Tháng {summary.currentMonth}):
                            </span>
                          </div>
                          <span className="text-xs sm:text-sm font-extrabold text-[#0066cc] dark:text-blue-400 bg-blue-500/10 dark:bg-blue-500/20 px-3 py-1 rounded-full border border-blue-500/20">
                            {st.monthlySessionCount} buổi
                          </span>
                        </div>

                        {/* Registered Weekly Shifts Section */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                              <Clock className="w-3.5 h-3.5 text-[#0066cc] dark:text-blue-400" />
                              Lịch ca cố định hàng tuần
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-200/60 dark:bg-white/10 text-slate-700 dark:text-slate-300 font-extrabold text-[10px]">
                              {st.registeredWeeklyShifts.length} ca
                            </span>
                          </div>

                          {st.registeredWeeklyShifts.length === 0 ? (
                            <div className="p-3 rounded-2xl bg-slate-100/60 dark:bg-white/5 text-xs text-slate-400 dark:text-slate-500 italic text-center border border-dashed border-slate-200 dark:border-white/10">
                              Chưa đăng ký ca cố định trong tuần
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2">
                              {st.registeredWeeklyShifts.map((shift, idx) => {
                                const dayObj = DAYS.find((d) => d.value === shift.dayOfWeek);
                                const startTimeStr = formatTimeShort(shift.startTime);
                                const endTimeStr = formatTimeShort(shift.endTime);
                                return (
                                  <div
                                    key={idx}
                                    className="flex items-center justify-between p-2.5 rounded-2xl bg-white dark:bg-[#161618] border border-slate-200/80 dark:border-white/10 shadow-xs hover:border-blue-500/30 transition-colors"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="font-extrabold px-3 py-1 rounded-xl bg-gradient-to-r from-[#0066cc] to-[#0052a3] text-white text-xs shadow-xs">
                                        {dayObj?.label || `Thứ ${shift.dayOfWeek}`}
                                      </span>
                                      {shift.shiftName && (
                                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                          {shift.shiftName}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1 text-xs font-bold text-[#0066cc] dark:text-blue-400 bg-blue-500/10 dark:bg-blue-500/20 px-2.5 py-1 rounded-full border border-blue-500/20 font-mono">
                                      <Clock className="w-3 h-3 text-blue-500" />
                                      <span>{startTimeStr} – {endTimeStr}</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Quick Assignment List & Database Size */}
        <div className="lg:col-span-1 space-y-6">

          {/* Quick Assignment List Card */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white tracking-[-0.01em] flex items-center gap-2">
                <FileText className="h-5 w-5 text-amber-500" />
                Bài tập gần đây
              </h2>
              <Link href="/admin/assignments">
                <Button variant="ghost" size="sm" className="text-xs font-semibold text-[#0066cc] dark:text-blue-400 hover:bg-blue-500/10 rounded-full">
                  Xem tất cả
                  <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
                </Button>
              </Link>
            </div>

            <div className="rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-5 sm:p-6 space-y-3">
              {isAssignmentsLoading ? (
                <div className="py-8 text-center text-slate-400 text-sm animate-pulse">Đang nạp bài tập...</div>
              ) : assignments.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-sm">Chưa có bài tập nào.</div>
              ) : (
                assignments.slice(0, 5).map((a: any) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-white/5 border border-slate-200/50 dark:border-white/5 flex items-center justify-between gap-3 hover:bg-slate-100/80 dark:hover:bg-white/10 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${a.subject === "Toán" || a.subject === "Toan"
                            ? "bg-blue-500/10 text-[#0066cc] dark:text-blue-300 border-blue-500/20"
                            : a.subject === "Lý" || a.subject === "Ly"
                              ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border-indigo-500/20"
                              : "bg-slate-200/50 dark:bg-white/10 text-slate-600 dark:text-slate-300 border-black/5 dark:border-white/10"
                          }`}>
                          {a.subject || "Chung"}
                        </span>
                        {a.grade && (
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {a.grade}
                          </span>
                        )}
                      </div>
                      <h3 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                        <MathText text={a.title} />
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={(e) => handleCopyLink(a.id, e)}
                        className="h-8 w-8 rounded-full text-slate-500 hover:text-[#0066cc] hover:bg-white dark:hover:bg-slate-700 active:scale-95 transition-all"
                        title="Sao chép link bài tập"
                        aria-label="Sao chép link bài tập"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>

                      <Link href={`/admin/assignments/${a.id}`}>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full text-slate-500 hover:text-[#0066cc] hover:bg-white dark:hover:bg-slate-700 active:scale-95 transition-all">
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>


        </div>

      </div>

      <CreateAssignmentModal
        isOpen={showCreateAssignmentModal}
        onClose={() => setShowCreateAssignmentModal(false)}
      />
    </div>
  );
}
