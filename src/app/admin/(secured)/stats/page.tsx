"use client";

import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { StudentWorkReview } from "@/features/admin/components/StudentWorkReview";
import { 
  GraduationCap, 
  Trophy,
  Clock, 
  CheckCircle2, 
  X as CloseIcon,
  FileText, 
  Trash2,
  RefreshCw,
  Edit3,
  BarChart3,
  User
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";

interface StudentStats {
  studentName: string;
  totalSubmissions: number;
  inProgressCount: number;
  submissions: Array<{
    id: string;
    assignmentTitle: string;
    subject: string;
    grade: string;
    score: number;
    submittedAt: string;
    durationSeconds: number;
  }>;
  inProgress: Array<{
    sessionId: string;
    status: "active" | "exited";
    assignmentId: string;
    assignmentTitle: string;
    subject: string;
    grade: string;
    startedAt: string;
    lastActivityAt?: string;
    exitCount: number;
    questionsAnswered: number;
    draftAnswers: Record<string, string>;
  }>;
}

const normalizeIdentity = (value?: string | null) => value?.trim().toLocaleLowerCase("vi") ?? "";

export default function AdminStatsPage() {
  const [students, setStudents] = useState<StudentStats[]>([]);
  const [authStudents, setAuthStudents] = useState<Array<{ id: string; full_name: string; email: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [studentSearch, setStudentSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const search = normalizeIdentity(studentSearch);
  const namesForEmail = new Set(authStudents
    .filter((student) => normalizeIdentity(student.email).includes(search))
    .map((student) => normalizeIdentity(student.full_name)));
  const visibleStudents = students.filter((student) => {
    const name = normalizeIdentity(student.studentName);
    return name.includes(search) || namesForEmail.has(name);
  });
  const [expandedStudent, setExpandedStudent] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<{
    type: "submission" | "session";
    id: string;
    studentName: string;
    assignmentTitle: string;
    status: "active" | "exited" | "submitted";
  } | null>(null);
  const [selectedSubmissions, setSelectedSubmissions] = useState<Set<string>>(new Set());
  const [selectedSessions, setSelectedSessions] = useState<Set<string>>(new Set());
  const selectedCount = selectedSubmissions.size + selectedSessions.size;
  const [deleting, setDeleting] = useState(false);
  const [editingStudent, setEditingStudent] = useState<{
    id: string;
    currentName: string;
    fullName: string;
    email: string;
  } | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const { addToast } = useToast();
  const statsRequestVersion = useRef(0);

  const loadStats = useCallback(async (silent = false) => {
    const version = ++statsRequestVersion.current;
    if (!silent) {
      setLoading(true);
    }

    try {
      const res = await fetch("/api/admin/stats", { cache: "no-store" });
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = "/admin";
          return;
        }
        const errorData = await res.text();
        console.error("API error response:", res.status, errorData);
        throw new Error(`Failed to fetch stats: ${res.status}`);
      }
      const data = await res.json();
      if (version !== statsRequestVersion.current) return;
      if (Array.isArray(data)) {
        setStudents(data);
      } else {
        console.error("Unexpected data format:", data);
        setStudents([]);
      }
    } catch (error) {
      console.error("Error loading stats:", error);
      if (!silent) {
        addToast({
          title: "Lỗi nạp dữ liệu",
          description: error instanceof Error ? error.message : "Unknown error",
          variant: "error",
        });
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [addToast]);

  const loadAuthStudents = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/students", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.students)) {
          setAuthStudents(data.students);
        }
      }
    } catch (error) {
      console.error("Error loading auth students:", error);
    }
  }, []);

  const fetchAuthStudents = async () => {
    try {
      const res = await fetch("/api/admin/students", { cache: "no-store" });
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data.students)) {
        setAuthStudents(data.students);
        return data.students as Array<{ id: string; full_name: string; email: string }>;
      }
    } catch (error) {
      console.error("Error fetching auth students:", error);
    }
    return [];
  };

  useEffect(() => {
    loadStats(false);
  }, [loadStats]);

  useEffect(() => {
    loadAuthStudents();
  }, [loadAuthStudents]);

  useEffect(() => {
    const interval = setInterval(() => {
      loadStats(true);
    }, 15000);

    return () => clearInterval(interval);
  }, [loadStats]);

  const toggleStudent = (studentName: string) => {
    setExpandedStudent(expandedStudent === studentName ? null : studentName);
  };

  const toggleSubmissionSelect = (id: string) => {
    const newSet = new Set(selectedSubmissions);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedSubmissions(newSet);
  };

  const toggleSessionSelect = (id: string) => {
    const newSet = new Set(selectedSessions);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedSessions(newSet);
  };

  const deleteSelectedItems = async () => {
    if (deleting || !selectedCount) return;

    if (!confirm(`Bạn có chắc muốn xóa ${selectedSubmissions.size} bài đã nộp và ${selectedSessions.size} bài đang làm?`)) {
      return;
    }

    setDeleting(true);
    try {
      const removedSubmissions = new Set<string>();
      const removedSessions = new Set<string>();
      for (const [resource, selected, removed] of [
        ["submissions", selectedSubmissions, removedSubmissions],
        ["sessions", selectedSessions, removedSessions],
      ] as const) {
        for (const id of selected) {
          try {
            const response = await fetch(`/api/admin/${resource}/${encodeURIComponent(id)}`, { method: "DELETE" });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            removed.add(id);
          } catch (error) {
            console.error(`Error deleting ${resource} item:`, error);
          }
        }
      }
      const removedCount = removedSubmissions.size + removedSessions.size;
      const failedCount = selectedCount - removedCount;
      if (removedCount) {
        setSelectedSubmissions((current) => new Set([...current].filter((id) => !removedSubmissions.has(id))));
        setSelectedSessions((current) => new Set([...current].filter((id) => !removedSessions.has(id))));
        setStudents((current) => current.map((student) => {
          const submissions = student.submissions.filter((item) => !removedSubmissions.has(item.id));
          const inProgress = student.inProgress.filter((item) => !removedSessions.has(item.sessionId));
          return {
            ...student, submissions, inProgress,
            totalSubmissions: student.totalSubmissions - (student.submissions.length - submissions.length),
            inProgressCount: student.inProgressCount - (student.inProgress.length - inProgress.length),
          };
        }));
        // Refresh the totals and supersede any poll started before the deletion.
        void loadStats(true);
      }
      addToast({
        title: failedCount ? (removedCount ? "Đã xóa một phần" : "Không thể xóa bài làm") : "Xóa thành công",
        description: failedCount
          ? `Đã xóa ${removedCount} bài. Còn ${failedCount} bài đang được chọn để thử lại.`
          : `Đã xóa ${removedCount} bài làm được chọn.`,
        variant: failedCount ? (removedCount ? "warning" : "error") : "success",
      });
    } finally {
      setDeleting(false);
    }
  };

  const deleteAllStudentData = async (studentName: string) => {
    if (!confirm(`⚠️ BẠN CÓ CHẮC CHẮN muốn xóa TẬT CẢ của học sinh "${studentName}"?\n\nĐiều này sẽ xóa:\n- Tài khoản auth (email, mật khẩu)\n- Tất cả bài đã nộp\n- Tất cả bài đang làm dở\n- Không thể khôi phục!\n\nNhấn OK để xóa.`)) {
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/stats/${encodeURIComponent(studentName)}`, { 
        method: "DELETE" 
      });

      if (res.ok) {
        const data = await res.json();
        await loadStats(true);
        addToast({
          title: "Đã xóa dữ liệu học sinh",
          description: data.authUserDeleted ? 'Tài khoản auth và toàn bộ dữ liệu đã được xóa.' : 'Đã xóa dữ liệu bài làm của học sinh.',
          variant: "info",
        });
        setExpandedStudent(null);
      } else {
        const errorData = await res.json();
        addToast({
          title: "Lỗi xóa học sinh",
          description: errorData.error || "Không thể xóa học sinh",
          variant: "error",
        });
      }
    } catch (error) {
      console.error("Error deleting student:", error);
      addToast({
        title: "Lỗi hệ thống",
        description: "Có lỗi xảy ra khi xóa học sinh",
        variant: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  const findAuthStudent = (
    studentName: string,
    list: Array<{ id: string; full_name: string; email: string }> = authStudents
  ) => {
    return list.find((student) => student.full_name === studentName || student.email === studentName);
  };

  const openEditStudent = async (studentName: string) => {
    setEditError(null);
    let authStudent = findAuthStudent(studentName);
    if (!authStudent) {
      const fetched = await fetchAuthStudents();
      authStudent = findAuthStudent(studentName, fetched);
    }

    if (!authStudent) {
      setEditError("Không tìm thấy tài khoản học sinh khớp tên hoặc email.");
      setEditingStudent({
        id: "",
        currentName: studentName,
        fullName: studentName,
        email: "",
      });
      setNewPassword("");
      return;
    }

    setEditingStudent({
      id: authStudent.id,
      currentName: studentName,
      fullName: authStudent.full_name || studentName,
      email: authStudent.email || "",
    });
    setNewPassword("");
  };

  const saveStudentChanges = async () => {
    if (!editingStudent) return;
    if (!editingStudent.id) {
      setEditError("Không thể cập nhật vì chưa tìm thấy tài khoản học sinh.");
      return;
    }

    const trimmedName = editingStudent.fullName.trim();
    const trimmedEmail = editingStudent.email.trim();
    const trimmedPassword = newPassword.trim();

    if (!trimmedName && !trimmedEmail && !trimmedPassword) {
      addToast({
        title: "Chưa nhập thông tin",
        description: "Vui lòng nhập ít nhất một thay đổi để cập nhật",
        variant: "warning",
      });
      return;
    }

    setSavingStudent(true);
    try {
      const res = await fetch("/api/admin/students", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingStudent.id,
          fullName: trimmedName || undefined,
          email: trimmedEmail || undefined,
          password: trimmedPassword || undefined,
          currentName: editingStudent.currentName,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Không thể cập nhật học sinh");
      }

      await loadStats(true);
      await loadAuthStudents();
      setEditingStudent(null);
      setNewPassword("");
      setEditError(null);
      addToast({
        title: "Cập nhật học sinh thành công",
        description: "Thông tin học sinh đã được cập nhật",
        variant: "success",
      });
    } catch (error) {
      console.error("Error updating student:", error);
      addToast({
        title: "Lỗi cập nhật",
        description: error instanceof Error ? error.message : "Có lỗi xảy ra khi cập nhật",
        variant: "error",
      });
    } finally {
      setSavingStudent(false);
    }
  };

  if (loading) {
    return (
      <div className="container-custom min-w-0 space-y-5 py-5 animate-fade-in sm:py-7 md:space-y-6 md:py-8">
        <div className="rounded-[2rem] bg-gradient-to-br from-white via-[#f0f9ff]/60 to-[#e0f2fe]/40 dark:from-[#1d1d1f]/90 dark:via-[#1d1d1f]/80 dark:to-[#0f172a]/90 backdrop-blur-xl border border-black/5 dark:border-white/5 shadow-[0_8px_30px_rgba(0,102,204,0.06)] p-6 sm:p-8 md:p-10">
          <div className="flex items-center gap-4">
            <div className="relative group">
              <div className="absolute inset-0 bg-[#0066cc] rounded-2xl blur opacity-30" />
              <div className="relative flex h-12 w-12 items-center justify-center rounded-[18px] bg-[#0066cc] shadow-lg shadow-blue-500/30">
                <GraduationCap className="h-6 w-6 text-white" />
              </div>
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-[-0.02em]">
                Quản lý Học sinh & Bài làm
              </h1>
              <p className="text-[15px] text-slate-500 dark:text-slate-400 mt-1">Đang tải dữ liệu học sinh...</p>
            </div>
          </div>
        </div>

        <div className="py-12 text-center">
          <div className="inline-flex items-center gap-3 px-6 py-3 rounded-full bg-white/80 dark:bg-[#1d1d1f]/80 backdrop-blur-xl border border-black/5 dark:border-white/5 shadow-md">
            <div className="h-5 w-5 border-2 border-[#0066cc] border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-600 dark:text-slate-300 font-semibold text-sm">Đang tải tiến độ bài làm...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={adminPageStyle}>
      <AdminPageHeader title="Kết quả học sinh" description="Tra cứu bài đã nộp, điểm số và đáp án theo học sinh." />
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#1d1d1f]">
        <input type="search" aria-label="Tìm học sinh" placeholder="Tìm theo tên hoặc email đăng ký"
          value={studentSearch} onChange={(event) => { setStudentSearch(event.target.value); setCurrentPage(1); }}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-transparent px-3 text-sm dark:border-white/10" />
        <span className="text-sm text-slate-600 dark:text-slate-400">{visibleStudents.length} học sinh</span>
      </div>

      <div className="space-y-6">
        {visibleStudents.length === 0 ? (
          <div className="rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-12 text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-blue-500/10 text-[#0066cc] dark:text-blue-400 mb-4">
              <BarChart3 className="h-8 w-8" />
            </div>
            <p className="text-base font-bold text-slate-800 dark:text-slate-200">{students.length ? "Không tìm thấy học sinh phù hợp." : "Chưa có học sinh nào nộp bài."}</p>
          </div>
        ) : (
            <div className="space-y-4">
              {(() => {
                const totalPages = Math.ceil(visibleStudents.length / itemsPerPage);
                const pageIndex = Math.min(currentPage, totalPages);
                const paginatedStudents = visibleStudents.slice(
                  (pageIndex - 1) * itemsPerPage,
                  pageIndex * itemsPerPage
                );
                return (
                  <>
                    {paginatedStudents.map((student) => {
                const avgScoreVal = student.submissions.length
                  ? student.submissions.reduce((sum, s) => sum + s.score, 0) / student.submissions.length
                  : 0;
                const avgScore = student.submissions.length
                  ? parseFloat(avgScoreVal.toFixed(2)).toString().replace(".", ",")
                  : "0";
                const isRegistered = authStudents.some(
                  (a) => a.full_name?.toLowerCase().trim() === student.studentName.toLowerCase().trim() ||
                         a.email?.toLowerCase().trim() === student.studentName.toLowerCase().trim()
                );
                const isGuestStudent = !isRegistered;
                const isExpanded = expandedStudent === student.studentName;

                return (
                  <div 
                    key={student.studentName} 
                    className="rounded-[2.25rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)] overflow-hidden hover:shadow-[0_12px_36px_rgba(0,102,204,0.08)] transition-all duration-300 ease-spring"
                  >
                    {/* Student Card Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-5 sm:p-6 gap-4 cursor-pointer group" onClick={() => toggleStudent(student.studentName)}>
                      <div className="flex items-start sm:items-center gap-3.5 sm:gap-5 flex-1 min-w-0">
                        {/* Avatar */}
                        <div className="relative shrink-0">
                          <div className="absolute inset-0 bg-[#0066cc] rounded-[18px] blur opacity-40 group-hover:opacity-60 transition-opacity" />
                          <div className="relative flex h-[48px] w-[48px] sm:h-[60px] sm:w-[60px] items-center justify-center rounded-[16px] sm:rounded-[20px] bg-[#0066cc] shadow-lg shadow-blue-500/30">
                            <span className="text-xl sm:text-2xl font-bold text-white">
                              {(student.studentName || "?").charAt(0).toUpperCase()}
                            </span>
                          </div>
                        </div>

                        {/* Student Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <h3 className="text-base sm:text-[19px] font-bold text-slate-900 dark:text-white tracking-[-0.01em] truncate">
                              {student.studentName}
                            </h3>
                            {isGuestStudent && (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-amber-100/90 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/50 shadow-xs flex items-center gap-1 shrink-0">
                                <User className="h-3 w-3" />
                                Học sinh ngoài
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-1">
                            <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-xl bg-emerald-100/80 backdrop-blur-sm text-[11px] sm:text-xs font-semibold text-emerald-700 border border-emerald-200/50">
                              <Trophy className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                              {student.totalSubmissions} bài
                            </span>
                            <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-xl bg-blue-100/80 backdrop-blur-sm text-[11px] sm:text-xs font-semibold text-blue-700 border border-blue-200/50">
                              <BarChart3 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                              ĐTB: {avgScore}
                            </span>
                            {student.inProgressCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-amber-100/80 backdrop-blur-sm text-[11px] sm:text-xs font-semibold text-amber-700 border border-amber-200/50 animate-pulse">
                                <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                {student.inProgressCount} đang làm
                              </span>
                            )}
                            {student.inProgressCount === 0 && (
                              <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-emerald-100/80 backdrop-blur-sm text-[11px] sm:text-xs font-semibold text-emerald-700 border border-emerald-200/50">
                                <CheckCircle2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                Đã xong
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center justify-between sm:justify-end gap-2.5 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-white/5 w-full sm:w-auto shrink-0">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditStudent(student.studentName);
                            }}
                            onMouseDown={(e) => e.stopPropagation()}
                            className="px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-[13px] font-bold text-[#0066cc] dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 backdrop-blur-sm border border-blue-200/50 dark:border-blue-800/50 rounded-full hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-all flex items-center gap-1.5"
                            title="Chỉnh sửa học sinh"
                          >
                            <Edit3 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            <span>Chỉnh sửa</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteAllStudentData(student.studentName);
                            }}
                            disabled={deleting}
                            className="px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-[13px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/30 backdrop-blur-sm border border-rose-200/50 dark:border-rose-900/50 rounded-full hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-50 transition-all flex items-center gap-1.5"
                          >
                            <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            <span>Xóa tất cả</span>
                          </button>
                        </div>
                        <div className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-slate-100/80 dark:bg-slate-800/80 backdrop-blur-sm text-slate-600 dark:text-slate-400 group-hover:bg-blue-50 dark:group-hover:bg-blue-900/50 group-hover:text-[#0066cc] dark:group-hover:text-blue-400 transition-all shrink-0 ${isExpanded ? 'rotate-180' : ''}`}>
                          <svg className="h-4 w-4 sm:h-5 sm:w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                          </svg>
                        </div>
                      </div>
                    </div>

                    {/* Expanded Content */}
                    {isExpanded && (
                      <div className="border-t border-white/60 dark:border-white/5 bg-gradient-to-br from-slate-50/50 to-blue-50/30 dark:from-[#1d1d1f]/60 dark:to-blue-950/20 backdrop-blur-sm p-5">
                        <div className="space-y-5">
                          {selectedCount > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/80 px-3 py-2 dark:border-white/10 dark:bg-white/5">
                              <span className="text-xs font-medium text-slate-600 dark:text-slate-300" aria-live="polite">
                                Đã chọn {selectedCount} bài
                              </span>
                              <button
                                onClick={() => void deleteSelectedItems()}
                                disabled={deleting}
                                className="flex min-h-10 items-center gap-1.5 rounded-full bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:bg-rose-950/40 dark:text-rose-300"
                              >
                                <Trash2 className="size-4" aria-hidden />
                                {deleting ? "Đang xóa…" : "Xóa bài đã chọn"}
                              </button>
                            </div>
                          )}
                          {/* In Progress Sessions */}
                          {student.inProgress.length > 0 && (
                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <h4 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                                  <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-100/80 dark:bg-amber-950/40 backdrop-blur-sm">
                                    <Clock className="h-4 w-4 text-amber-650 dark:text-amber-400" />
                                  </div>
                                  Đang làm dở ({student.inProgress.length})
                                </h4>
                              </div>
                              <div className="space-y-3">
                                {student.inProgress.map((session) => {
                                  const date = new Date(session.startedAt).toLocaleString("vi-VN");
                                  const isSelected = selectedSessions.has(session.sessionId);
                                  const isActive = session.status === "active";
                                  
                                  return (
                                    <div
                                      key={session.sessionId}
                                      className={`rounded-2xl border p-4 text-sm transition-all duration-300 group cursor-pointer ${
                                        isSelected 
                                          ? 'border-amber-400/80 dark:border-amber-500/80 bg-amber-50/80 dark:bg-amber-950/30 shadow-lg dark:shadow-none' 
                                          : 'border-amber-200/50 dark:border-amber-800/40 bg-white/60 dark:bg-[#1d1d1f]/60 hover:bg-white/80 dark:hover:bg-[#1d1d1f]/80 hover:shadow-lg dark:hover:shadow-none'
                                      } backdrop-blur-sm`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedItem({ type: "session", id: session.sessionId, studentName: student.studentName, assignmentTitle: session.assignmentTitle, status: session.status });
                                      }}
                                    >
                                      <div className="flex items-start gap-3">
                                        <input
                                          type="checkbox"
                                          disabled={deleting}
                                          checked={isSelected}
                                          onChange={(e) => {
                                            e.stopPropagation();
                                            toggleSessionSelect(session.sessionId);
                                          }}
                                          onClick={(e) => e.stopPropagation()}
                                          className="mt-1 w-4 h-4 text-amber-600 rounded focus:ring-amber-500 cursor-pointer"
                                        />
                                        <div className="flex-1">
                                          <div className="flex items-start justify-between gap-4">
                                            <div className="flex-1">
                                              <p className="font-bold text-amber-900 dark:text-amber-200 mb-1 group-hover:text-amber-700 dark:group-hover:text-amber-400 transition-colors">{session.assignmentTitle}</p>
                                              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-700/80 dark:text-amber-400/80">
                                                <span className="px-2.5 py-1 rounded-full bg-amber-100/60 dark:bg-amber-950/40 backdrop-blur-sm">{session.subject}</span>
                                                <span className="px-2.5 py-1 rounded-full bg-amber-100/60 dark:bg-amber-950/40 backdrop-blur-sm">{session.grade}</span>
                                                <span
                                                  className={`px-2.5 py-1 rounded-full font-semibold ${
                                                    isActive
                                                      ? "bg-amber-200/80 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                                                      : "bg-rose-100/90 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                                  }`}
                                                >
                                                  {isActive ? "Đang làm" : "Đã thoát"}
                                                </span>
                                                <span className="text-amber-600 dark:text-amber-400">• {date}</span>
                                              </div>
                                            </div>
                                            <div className="text-right">
                                              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-100/80 dark:bg-amber-950/40 backdrop-blur-sm border border-amber-200/50 dark:border-amber-900/30">
                                                <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                                                <span className="font-bold text-amber-900 dark:text-amber-200">{session.questionsAnswered} câu</span>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Completed Submissions */}
                          {student.submissions.length > 0 && (
                            <div>
                              <div className="flex items-center justify-between mb-3">
                                <h4 className="text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                                  <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-100/80 dark:bg-emerald-950/40 backdrop-blur-sm">
                                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                  </div>
                                  Đã nộp ({student.submissions.length})
                                </h4>
                              </div>
                              <div className="space-y-3">
                                {student.submissions.map((sub) => {
                                  const date = new Date(sub.submittedAt).toLocaleString("vi-VN");
                                  const duration = Math.round(sub.durationSeconds / 60);
                                  const isSelected = selectedSubmissions.has(sub.id);
                                  
                                  // Score color based on value
                                  let scoreColorClass = "from-slate-500 to-slate-600";
                                  if (sub.score >= 8) scoreColorClass = "from-emerald-500 to-teal-600";
                                  else if (sub.score >= 6) scoreColorClass = "from-blue-500 to-cyan-600";
                                  else if (sub.score >= 4) scoreColorClass = "from-amber-500 to-orange-600";
                                  else scoreColorClass = "from-rose-500 to-red-600";
                                  
                                  return (
                                    <div
                                      key={sub.id}
                                      className={`rounded-2xl border p-4 text-sm transition-all duration-300 group cursor-pointer ${
                                        isSelected 
                                          ? 'border-indigo-400/80 dark:border-indigo-500/80 bg-indigo-50/80 dark:bg-indigo-950/30 shadow-lg dark:shadow-none' 
                                          : 'border-slate-200/50 dark:border-slate-800/40 bg-white/60 dark:bg-[#1d1d1f]/60 hover:bg-white/80 dark:hover:bg-[#1d1d1f]/80 hover:shadow-lg dark:hover:shadow-none'
                                      } backdrop-blur-sm`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedItem({ type: "submission", id: sub.id, studentName: student.studentName, assignmentTitle: sub.assignmentTitle, status: "submitted" });
                                      }}
                                    >
                                      <div className="flex items-start gap-3">
                                        <input
                                          type="checkbox"
                                          disabled={deleting}
                                          checked={isSelected}
                                          onChange={(e) => {
                                            e.stopPropagation();
                                            toggleSubmissionSelect(sub.id);
                                          }}
                                          onClick={(e) => e.stopPropagation()}
                                          className="mt-1 w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500 cursor-pointer"
                                        />
                                        <div className="flex-1">
                                          <div className="flex items-start justify-between gap-4">
                                            <div className="flex-1">
                                              <p className="font-bold text-slate-900 dark:text-white mb-1 group-hover:text-indigo-700 dark:group-hover:text-indigo-400 transition-colors">{sub.assignmentTitle}</p>
                                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                                                <span className="px-2 py-0.5 rounded-lg bg-slate-100/60 dark:bg-slate-800/60 backdrop-blur-sm">{sub.subject}</span>
                                                <span className="px-2 py-0.5 rounded-lg bg-slate-100/60 dark:bg-slate-800/60 backdrop-blur-sm">{sub.grade}</span>
                                                <span className="inline-flex items-center gap-1">
                                                  <Clock className="h-3 w-3 text-slate-400 dark:text-slate-500" />
                                                  {duration} phút
                                                </span>
                                                <span className="text-slate-500 dark:text-slate-500">• {date}</span>
                                              </div>
                                            </div>
                                            <div className="text-right">
                                              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r dark:from-slate-800 dark:to-slate-900 shadow-md backdrop-blur-sm border border-white/50 dark:border-white/5">
                                                <div className={`inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br ${scoreColorClass}`}>
                                                  <Trophy className="h-3.5 w-3.5 text-white" />
                                                </div>
                                                <span className={`font-bold text-lg bg-gradient-to-r ${scoreColorClass} bg-clip-text text-transparent`}>
                                                  {parseFloat(Number(sub.score ?? 0).toFixed(2)).toString().replace(".", ",")}
                                                </span>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
                    })}
                    
                    {totalPages > 1 && (
                      <div className="flex items-center justify-center gap-1.5 mt-8">
                        <button
                          onClick={() => setCurrentPage(Math.max(pageIndex - 1, 1))}
                          disabled={pageIndex === 1}
                          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200/60 dark:border-white/5 bg-white/60 dark:bg-[#1d1d1f]/60 backdrop-blur-sm text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md"
                        >
                          &larr;
                        </button>
                        {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                          <button
                            key={page}
                            onClick={() => setCurrentPage(page)}
                            className={clsx(
                              "h-10 w-10 rounded-2xl text-sm font-semibold transition-all duration-300 border shadow-md",
                              pageIndex === page
                                ? "bg-gradient-to-r from-indigo-600 to-violet-600 border-indigo-600 text-white shadow-indigo-500/30"
                                : "bg-white/60 border-slate-200/60 text-slate-600 hover:bg-white"
                            )}
                          >
                            {page}
                          </button>
                        ))}
                        <button
                          onClick={() => setCurrentPage(Math.min(pageIndex + 1, totalPages))}
                          disabled={pageIndex === totalPages}
                          className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200/60 bg-white/60 backdrop-blur-sm text-slate-600 hover:text-indigo-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md"
                        >
                          &rarr;
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>

      {editingStudent && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm px-4">
          <div className="w-full max-w-lg rounded-3xl bg-white/90 backdrop-blur-xl border border-white/70 shadow-2xl shadow-slate-200/60 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Chỉnh sửa học sinh</h2>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 transition"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              {editError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {editError}
                </div>
              )}
              <div>
                <label className="text-xs font-semibold text-slate-600">Họ tên học sinh</label>
                <input
                  type="text"
                  value={editingStudent.fullName}
                  onChange={(e) =>
                    setEditingStudent({
                      ...editingStudent,
                      fullName: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                  placeholder="Nhập họ tên"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Email</label>
                <input
                  type="email"
                  value={editingStudent.email}
                  onChange={(e) =>
                    setEditingStudent({
                      ...editingStudent,
                      email: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                  placeholder="student@example.com"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Mật khẩu mới</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-4 focus:ring-indigo-100"
                  placeholder="Để trống nếu không đổi"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={saveStudentChanges}
                disabled={savingStudent || !editingStudent.id}
                className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm disabled:opacity-60"
              >
                {savingStudent ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedItem && (
        <StudentWorkReview
          key={selectedItem.id}
          item={selectedItem}
          studentName={selectedItem.studentName}
          assignmentTitle={selectedItem.assignmentTitle}
          status={selectedItem.status}
          liveInterval={3000}
          onClose={() => setSelectedItem(null)}
          onGraded={() => loadStats(true)}
        />
      )}
    </div>
  );
}
