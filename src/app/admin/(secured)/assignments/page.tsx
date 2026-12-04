"use client";

import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import Link from "next/link";
import { useAdminAssignments } from "@/features/admin/hooks/useAdminAssignments";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { MathText } from "@/components/MathText";
import { LayoutList, Plus, Search, Copy, Zap, FileText } from "lucide-react";
import { useState } from "react";
import { CreateQuizModal } from "@/features/admin/components/CreateQuizModal";
import { CreateAssignmentModal } from "@/features/admin/components/CreateAssignmentModal";

const field = "min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#1d1d1f] dark:text-white";
const rowAction = "inline-flex min-h-10 items-center rounded-full px-2.5 text-sm font-semibold text-[#0066cc] hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950";

export default function AssignmentsPage() {
  const { data: assignments = [], isLoading, isError, refetch } = useAdminAssignments();
  const { addToast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState("all");
  const [kind, setKind] = useState("all");
  const [sortBy, setSortBy] = useState("date");
  const [showCreateQuizModal, setShowCreateQuizModal] = useState(false);
  const [showCreateAssignmentModal, setShowCreateAssignmentModal] = useState(false);

  const handleCopyLink = async (assignmentId: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/assignments/${assignmentId}/start`);
      addToast({
        title: "Đã sao chép!",
        description: "Link bài tập đã được sao chép vào clipboard",
        variant: "success",
        duration: 3000,
      });
    } catch {
      addToast({
        title: "Lỗi",
        description: "Không thể sao chép link",
        variant: "error",
        duration: 3000,
      });
    }
  };

  const hiddenCount = assignments.filter((assignment) => assignment.is_hidden).length;
  const statuses = [
    { value: "all", label: "Tất cả", count: assignments.length },
    { value: "visible", label: "Đang hiển thị", count: assignments.length - hiddenCount },
    { value: "hidden", label: "Đã ẩn", count: hiddenCount },
  ];
  const hasFilters = Boolean(searchTerm || filter !== "all" || kind !== "all" || sortBy !== "date");
  const resetFilters = () => {
    setSearchTerm("");
    setFilter("all");
    setKind("all");
    setSortBy("date");
  };

  const search = searchTerm.trim().toLocaleLowerCase("vi");
  const filtered = assignments.filter((a) => {
    if (kind !== "all" && (a.type === "QUIZ") !== (kind === "quiz")) return false;
    const matchesSearch = a.title.toLocaleLowerCase("vi").includes(search) ||
                          a.subject?.toLocaleLowerCase("vi").includes(search);
    if (!matchesSearch) return false;
    
    if (filter === "hidden") return a.is_hidden;
    if (filter === "visible") return !a.is_hidden;
    return true;
  });

  // Sort assignments
  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "title") return a.title.localeCompare(b.title, "vi");
    if (sortBy === "date") {
      const dateA = a.created_at ? new Date(a.created_at).getTime() : (a.due_at ? new Date(a.due_at).getTime() : 0);
      const dateB = b.created_at ? new Date(b.created_at).getTime() : (b.due_at ? new Date(b.due_at).getTime() : 0);
      return dateB - dateA;
    }
    if (sortBy === "score") return (b.total_score || 0) - (a.total_score || 0);
    return 0;
  });


  return (
    <div className={adminPageStyle}>
      <AdminPageHeader title="Bài tập" description="Soạn đề, giao bài và theo dõi bài nộp."
        actions={<>
          <Button id="create-quiz-btn" variant="outline" onClick={() => setShowCreateQuizModal(true)}><Zap className="size-4" /> Tạo Quiz</Button>
          <Button variant="brand" onClick={() => setShowCreateAssignmentModal(true)}><Plus className="size-4" /> Tạo bài tập</Button>
        </>} />

      <section aria-label="Kho bài tập" className="rounded-[2rem] border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#1d1d1f]">
        <div className="space-y-3 rounded-t-[2rem] border-b border-slate-200 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-white/[0.03] sm:p-4">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Lọc trạng thái">
            {statuses.map(({ value, label, count }) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
                className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold sm:px-3 sm:text-sm",
                  filter === value ? "bg-[#0066cc] text-white" : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10")}>
                {label} {!isLoading && !isError && <span className="tabular-nums opacity-80">{count}</span>}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
              <input type="search" aria-label="Tìm kiếm bài tập" placeholder="Tìm tên bài hoặc môn học"
                value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} className={field + " w-full pl-9"} />
            </label>
            <div className="grid grid-cols-2 gap-2 sm:contents">
              <select className={field} aria-label="Loại bài" value={kind} onChange={(event) => setKind(event.target.value)}>
                <option value="all">Mọi loại bài</option>
                <option value="assignment">Bài tập</option>
                <option value="quiz">Quiz</option>
              </select>
              <select className={field} aria-label="Sắp xếp bài tập" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="date">Mới nhất</option>
                <option value="title">Tên A–Z</option>
                <option value="score">Điểm cao nhất</option>
              </select>
            </div>
          </div>
        </div>

        {isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">Không tải được danh sách bài tập. <Button variant="outline" onClick={() => refetch()}>Thử lại</Button></div>
        ) : isLoading ? (
          <div role="status" className="divide-y divide-slate-100 px-4 dark:divide-white/10">
            <span className="sr-only">Đang tải bài tập</span>
            {[1, 2, 3].map((row) => <div key={row} aria-hidden className="space-y-2 py-4"><div className="h-4 w-1/2 animate-pulse rounded-md bg-slate-200 dark:bg-white/10" /><div className="h-3 w-1/3 animate-pulse rounded-md bg-slate-100 dark:bg-white/5" /></div>)}
          </div>
        ) : (
          <>
            <div className="flex min-h-10 items-center justify-between gap-2 px-4 text-xs text-slate-600 dark:text-slate-400">
              <span role="status">{sorted.length} bài</span>
              {hasFilters && <button type="button" onClick={resetFilters} className="min-h-10 font-semibold text-[#0066cc] hover:underline dark:text-blue-300">Xóa bộ lọc</button>}
            </div>
            {!sorted.length ? (
              <div className="flex flex-col items-center gap-2 border-t border-slate-200 p-6 text-center dark:border-white/10 sm:p-10">
                <LayoutList className="size-7 text-slate-400" aria-hidden />
                <p className="font-semibold">{assignments.length ? "Không có bài phù hợp" : "Chưa có bài tập"}</p>
                {!assignments.length && <Button variant="brand" onClick={() => setShowCreateAssignmentModal(true)}>Tạo bài đầu tiên</Button>}
              </div>
            ) : (
              <ul className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-white/10 dark:border-white/10">
                {sorted.map((assignment) => {
                  const href = `/admin/assignments/${assignment.id}`;
                  const quiz = assignment.type === "QUIZ";
                  return (
                    <li key={assignment.id} className="grid min-w-0 items-center gap-2 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.025] lg:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className={cn("mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-xl sm:flex",
                          quiz ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "bg-blue-50 text-[#0066cc] dark:bg-blue-950 dark:text-blue-300")}>
                          {quiz ? <Zap className="size-4" /> : <FileText className="size-4" />}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            <Link href={href} className="min-w-0 break-words font-semibold text-slate-950 hover:text-[#0066cc] dark:text-white dark:hover:text-blue-300">
                              <MathText text={assignment.title} />
                            </Link>
                            <span className={cn("rounded-full px-2 py-0.5 text-xs",
                              assignment.is_hidden ? "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300")}>
                              {assignment.is_hidden ? "Đã ẩn" : "Đang hiển thị"}
                            </span>
                          </div>
                          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                            <span>{quiz ? "Quiz" : "Bài tập"} · {assignment.subject || "Chung"}{assignment.grade ? ` · ${assignment.grade}` : ""}</span>
                            <span>{assignment.duration_minutes ? `${assignment.duration_minutes} phút` : "Không giới hạn"} · {assignment.total_score || 0} điểm</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {assignment.is_hidden && <Link className={rowAction} href={href + "?tab=questions"}>Soạn câu hỏi</Link>}
                        <Link className={rowAction} href={href + "?tab=assign"}>Giao bài</Link>
                        <Link className={rowAction} href={href + "?tab=students"}>Bài nộp</Link>
                        <Button variant="ghost" size="icon" aria-label={`Sao chép link ${assignment.title}`} title="Sao chép link" onClick={() => handleCopyLink(assignment.id)}><Copy className="size-4" /></Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      <CreateQuizModal isOpen={showCreateQuizModal} onClose={() => setShowCreateQuizModal(false)} />
      <CreateAssignmentModal isOpen={showCreateAssignmentModal} onClose={() => setShowCreateAssignmentModal(false)} />
    </div>
  );
}
