import React, { useState, useEffect, useMemo, useRef } from "react";
import clsx from "clsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@supabase/supabase-js";
import { formatVietnamTime } from "@/utils/date";
import { getSessionDurationSeconds } from "@/lib/sessionTime";
import { useToast } from "@/components/ui/Toast";
import { StudentWorkReview } from "./StudentWorkReview";
import { studentReviewKey } from "./useStudentReview";
import { 
  Trash2, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  User, 
  Eye, 
  Search,
  Zap,
  Trophy,
  FileText,
  Download,
  LogOut
} from "lucide-react";

export function StudentSessionsTab({ assignmentId }: { assignmentId: string }) {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [selectedSession, setSelectedSession] = useState<any | null>(null);
  const selectedSessionId = selectedSession?.id || null;
  const [sessionFilter, setSessionFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const selectedSessionIdRef = useRef<string | null>(selectedSessionId);
  useEffect(() => {
    selectedSessionIdRef.current = selectedSessionId;
  }, [selectedSessionId]);

  // Reset page when search term changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, sessionFilter]);

  const { data: registeredStudentNames = [] } = useQuery({
    queryKey: ["registered-student-names"],
    queryFn: async () => {
      const res = await fetch("/api/admin/students");
      if (!res.ok) return [];
      const data = await res.json();
      return (data.students || []).map((st: any) => (st.full_name as string)?.toLowerCase().trim()).filter(Boolean);
    },
    staleTime: 60 * 1000,
  });

  const { data: sessions = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["student-sessions", assignmentId],
    queryFn: async () => {
      const res = await fetch(`/api/student-sessions?assignmentId=${assignmentId}`, { cache: 'no-store' });
      if (!res.ok) throw new Error("Failed to fetch");
      const data = await res.json();
      return data.sessions || [];
    },
    staleTime: 5000,
    placeholderData: (previousData) => previousData,
  });

  useEffect(() => {
    if (!assignmentId) return;

    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pendingReviewId: string | null = null;
    const channel = supabase
      .channel(`student-sessions-admin-${assignmentId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "student_sessions", filter: `assignment_id=eq.${assignmentId}` },
        (payload) => {
          const reviewId = selectedSessionIdRef.current;
          if (reviewId && (payload.new && "id" in payload.new && payload.new.id === reviewId ||
            payload.old && "id" in payload.old && payload.old.id === reviewId)) {
            pendingReviewId = reviewId;
          }

          // Batch changes without postponing a refresh indefinitely during rapid answers.
          if (timer) return;
          timer = setTimeout(() => {
            timer = undefined;
            void queryClient.invalidateQueries({ queryKey: ["student-sessions", assignmentId], exact: true }, { cancelRefetch: false });
            if (pendingReviewId && pendingReviewId === selectedSessionIdRef.current) {
              void queryClient.invalidateQueries({ queryKey: studentReviewKey("session", pendingReviewId), exact: true }, { cancelRefetch: false });
            }
            pendingReviewId = null;
          }, 500);
        }
      )
      .subscribe();

    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [assignmentId, queryClient]);

  const handleDeleteSession = async (sessionId: string) => {
    if (!confirm("Xóa phiên làm bài này? Toàn bộ quá trình của học sinh sẽ bị mất.")) return;
    try {
      const res = await fetch(`/api/student-sessions/${sessionId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại");
      addToast({ title: "Xóa thành công", variant: "success" });
      setSelectedSession(null);
      refetch();
    } catch {
      addToast({ title: "Không thể xóa phiên làm bài", variant: "error" });
    }
  };

  // Filter and sort sessions
  const filteredSessions = useMemo(() => {
    const normalizedSearchTerm = searchTerm.toLowerCase();
    return sessions
      .filter((session: any) => {
        const status = session.submissions?.id ? "submitted" : session.status === "exited" ? "exited" : "active";
        return (session.student_name ?? "").toLowerCase().includes(normalizedSearchTerm) &&
          (sessionFilter === "all" || sessionFilter === status);
      })
      .sort((a: any, b: any) => {
        // Priority 1: Active sessions (not submitted and not exited)
        const aActive = !a.submissions?.id && a.status !== "exited";
        const bActive = !b.submissions?.id && b.status !== "exited";
        if (aActive && !bActive) return -1;
        if (!aActive && bActive) return 1;

        // Priority 2: Exited sessions (not submitted but exited)
        const aExited = !a.submissions?.id && a.status === "exited";
        const bExited = !b.submissions?.id && b.status === "exited";
        if (aExited && !bExited) return -1;
        if (!aExited && bExited) return 1;

        // Priority 3: Sort by started_at desc
        return new Date(b.started_at).getTime() - new Date(a.started_at).getTime();
      });
  }, [sessions, searchTerm, sessionFilter]);

  const totalPages = Math.ceil(filteredSessions.length / itemsPerPage);
  const pageIndex = Math.min(currentPage, Math.max(1, totalPages));
  const paginatedSessions = useMemo(
    () => filteredSessions.slice((pageIndex - 1) * itemsPerPage, pageIndex * itemsPerPage),
    [filteredSessions, pageIndex]
  );



  // Main sessions list view
  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header Section - Glassmorphism */}
      <div className="relative overflow-hidden rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-5 sm:p-7">
        <div className="relative flex flex-col gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#1d1d1f] dark:text-white tracking-tight">
                Danh sách bài nộp & Phiên làm bài
              </h2>
              <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shadow-xs ${
                sessions.length > 0 
                  ? 'bg-blue-500/10 text-[#0066cc] dark:text-blue-300 border border-blue-500/20'
                  : 'bg-slate-200/50 dark:bg-white/10 text-slate-500'
              }`}>
                {filteredSessions.length} phiên
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <button type="button" className="font-medium hover:underline" onClick={() => refetch()}>Làm mới phiên làm bài</button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <select value={sessionFilter} onChange={(event) => setSessionFilter(event.target.value)} aria-label="Trạng thái phiên làm bài" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#1d1d1f]">
              <option value="all">Tất cả phiên</option>
              <option value="submitted">Đã nộp</option>
              <option value="active">Đang làm</option>
              <option value="exited">Đã thoát</option>
            </select>
            <div className="flex flex-1 max-w-md items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Tìm kiếm học sinh..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full pl-11 pr-4 py-2.5 bg-slate-50/80 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 rounded-full text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-[#18181b] focus:ring-4 focus:ring-blue-500/15 focus:border-[#0066cc] transition-all outline-none"
                  aria-label="Tìm kiếm học sinh"
                />
              </div>
              <button
                onClick={() => window.open(`/api/admin/assignments/${assignmentId}/export`, '_blank')}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 font-bold rounded-full border border-emerald-500/20 transition-all flex-shrink-0 text-xs active:scale-95"
              >
                <Download className="h-4 w-4" />
                <span>Xuất điểm</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sessions List */}
      {isError ? (
        <p role="alert" className="rounded-2xl border border-rose-200 p-4 text-sm dark:border-rose-900">Không tải được các phiên làm bài. Hãy bấm Làm mới phiên làm bài.</p>
      ) : isLoading ? (
        <div className="relative overflow-hidden rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-12">
          <div className="flex flex-col items-center justify-center">
            <RefreshCw className="h-10 w-10 text-[#0066cc] animate-spin mb-4" />
            <p className="text-slate-600 dark:text-slate-400 font-semibold text-xs sm:text-sm">Đang tải danh sách học sinh...</p>
          </div>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="relative overflow-hidden rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-white/80 dark:border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.5)] p-12 text-center">
          <div className="relative text-center">
            {(searchTerm || sessionFilter !== "all") ? (
              <>
                <div className="h-14 w-14 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-3">
                  <AlertCircle className="h-7 w-7" />
                </div>
                <p className="text-base font-bold text-slate-800 dark:text-slate-200 mb-1">Không tìm thấy học sinh</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Thử đổi từ khóa hoặc trạng thái phiên.</p>
              </>
            ) : (
              <>
                <div className="h-14 w-14 rounded-2xl bg-blue-500/10 text-[#0066cc] dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
                  <User className="h-7 w-7" />
                </div>
                <p className="text-base font-bold text-slate-800 dark:text-slate-200 mb-1">Chưa có học sinh nào</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Khi học sinh truy cập bài tập, danh sách phiên làm bài sẽ tự động hiển thị tại đây.</p>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:gap-4">
          {paginatedSessions.map((s: any) => {
            const isSubmitted = !!s.submissions?.id;
            const duration = s.submissions?.id 
              ? Math.round((s.submissions.duration_seconds || s.submissions.durationSeconds || 0) / 60)
              : Math.round(getSessionDurationSeconds(s) / 60);

            // Score color based on value
            const score = s.submissions?.score ?? 0;
            let scoreColorClass = "from-slate-500 to-slate-600";
            if (score >= 8) scoreColorClass = "from-emerald-500 to-teal-600";
            else if (score >= 6) scoreColorClass = "from-blue-500 to-cyan-600";
            else if (score >= 4) scoreColorClass = "from-amber-500 to-orange-600";
            else scoreColorClass = "from-rose-500 to-red-600";

            const questionsAnswered = s.draft_answers
              ? Object.keys(s.draft_answers || {}).filter(k => k !== "__sessionMeta").length
              : 0;

            const cardBorderClass = isSubmitted 
              ? 'border-white/80 dark:border-white/10' 
              : s.status === "exited"
              ? 'border-rose-500/30' 
              : 'border-amber-500/30';

            return (
              <div 
                key={s.id} 
                className={`group relative overflow-hidden rounded-[2.25rem] border p-4 sm:p-5 text-sm transition-all duration-300 ease-spring bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl shadow-[0_4px_20px_rgba(0,0,0,0.02)] hover:shadow-[0_12px_36px_rgba(0,102,204,0.08)] hover:-translate-y-0.5 ${cardBorderClass} cursor-pointer`}
                onClick={() => setSelectedSession(s)}
              >
                <div className="flex items-start gap-3.5">
                  {/* Avatar */}
                  <div className="relative group/avatar flex-shrink-0">
                    <div className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0066cc]/15 to-blue-500/10 text-[#0066cc] dark:text-blue-400 font-extrabold text-sm border border-blue-500/20">
                      {s.student_name ? s.student_name.charAt(0).toUpperCase() : <User className="h-5 w-5" />}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <h3 className="text-[17px] font-bold text-slate-900 dark:text-white truncate tracking-[-0.01em] group-hover:text-[#0066cc] dark:group-hover:text-blue-400 transition-colors">
                            {s.student_name}
                          </h3>
                          {!registeredStudentNames.includes(s.student_name?.toLowerCase().trim()) && Boolean(s.is_guest || s.draft_answers?.__sessionMeta?.isGuest) && (
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100/90 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/50 shadow-sm flex items-center gap-1">
                              <User className="h-3 w-3" />
                              Học sinh ngoài
                            </span>
                          )}
                          {isSubmitted ? (
                            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-900/30 backdrop-blur-sm text-xs font-bold text-emerald-700 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-800/30">
                              Đã nộp
                            </span>
                          ) : s.status === "exited" ? (
                            <span className="px-2.5 py-0.5 rounded-lg bg-rose-100/80 dark:bg-rose-900/30 backdrop-blur-sm text-xs font-bold text-rose-700 dark:text-rose-400 border border-rose-200/50 dark:border-rose-800/30">
                              Đã thoát
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-lg bg-amber-100/80 dark:bg-amber-900/30 backdrop-blur-sm text-xs font-bold text-amber-700 dark:text-amber-400 border border-amber-200/50 dark:border-amber-800/30 animate-pulse">
                              Đang làm
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-2">
                          <span className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-full font-medium text-slate-600 dark:text-slate-300">
                            <Clock className="h-3.5 w-3.5 text-[#0066cc]" />
                            {duration} phút
                          </span>
                          <span className="bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-full font-medium text-slate-600 dark:text-slate-300">
                            Bắt đầu: {formatVietnamTime(new Date(s.started_at))}
                          </span>
                          <span className="bg-slate-100 dark:bg-slate-800/80 px-2.5 py-1 rounded-full font-medium text-slate-600 dark:text-slate-300">
                            Cập nhật: {formatVietnamTime(new Date(s.last_activity_at))}
                          </span>
                          {s.exit_count > 0 && (
                            <span className="bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-semibold px-2.5 py-1 rounded-full border border-rose-200/50 dark:border-rose-800/30">
                              Thoát: {s.exit_count} lần
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0 flex items-center justify-between sm:justify-end gap-3.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-white/5">
                        {isSubmitted ? (
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r shadow-md backdrop-blur-sm border border-white/50 dark:border-white/5 bg-slate-50 dark:bg-slate-800">
                            <div className={`inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br ${scoreColorClass}`}>
                              <Trophy className="h-3.5 w-3.5 text-white" />
                            </div>
                            <span className={`font-bold text-lg bg-gradient-to-r ${scoreColorClass} bg-clip-text text-transparent`}>
                              {parseFloat(Number(score).toFixed(2)).toString().replace(".", ",")} điểm
                            </span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-100/80 dark:bg-amber-900/20 backdrop-blur-sm border border-amber-200/50 dark:border-amber-800/30">
                            <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                            <span className="font-bold text-amber-900 dark:text-amber-200">{questionsAnswered} câu</span>
                          </div>
                        )}
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:bg-[#0066cc]/10 dark:group-hover:bg-blue-900/30 group-hover:text-[#0066cc] dark:group-hover:text-blue-400 transition-all">
                          <Eye className="h-4 w-4" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setCurrentPage(Math.max(pageIndex - 1, 1))}
            disabled={pageIndex === 1}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            &larr;
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
            <button
              key={page}
              onClick={() => setCurrentPage(page)}
              className={clsx(
                "h-10 w-10 rounded-full text-[15px] font-semibold transition-all duration-300",
                pageIndex === page
                  ? "bg-[#0066cc] text-white shadow-lg shadow-blue-500/20"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
              )}
            >
              {page}
            </button>
          ))}
          <button
            onClick={() => setCurrentPage(Math.min(pageIndex + 1, totalPages))}
            disabled={pageIndex === totalPages}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            &rarr;
          </button>
        </div>
      )}
      {/* Detail Modal - Glassmorphic */}
      {selectedSessionId && (() => {
        const session = sessions.find((entry: any) => entry.id === selectedSessionId) ?? selectedSession;
        const submissionId = session.submissions?.id || session.submission_id;
        return (
          <StudentWorkReview
            key={selectedSessionId}
            item={{ type: "session", id: selectedSessionId }}
            studentName={session.student_name}
            linkedSubmissionId={submissionId}
            status={submissionId ? "submitted" : session.status === "exited" ? "exited" : "active"}
            guest={!registeredStudentNames.includes(session.student_name?.toLowerCase().trim()) &&
              Boolean(session.is_guest || session.draft_answers?.__sessionMeta?.isGuest)}
            liveInterval={8000}
            onClose={() => setSelectedSession(null)}
            onGraded={refetch}
          />
        );
      })()}
    </div>
  );
}
