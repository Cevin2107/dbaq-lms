"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Clock3, FileText, Search, Zap } from "lucide-react";
import { MathText } from "@/components/MathText";
import { cn } from "@/lib/utils";
import { allowsAssignmentRetry, assignmentDeadlineOrder, getAssignmentStatus } from "@/features/assignments/assignmentStatus";
import type { Assignment } from "@/lib/types";

const groups = [
  { id: "not_started", label: "Cần làm" },
  { id: "completed", label: "Đã nộp" },
  { id: "overdue", label: "Quá hạn" },
  { id: "all", label: "Tất cả" },
] as const;
const field = "min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#1d1d1f] dark:text-white";
const action = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors";
const dueTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });

export function AssignmentList({ assignments, initialNow }: { assignments: Assignment[]; initialNow: number }) {
  const [now, setNow] = useState(initialNow);
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState("");
  const [group, setGroup] = useState<(typeof groups)[number]["id"]>("not_started");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const subjects = [...new Set(assignments.map((a) => a.subject).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  const items = assignments.map((assignment) => ({ assignment, status: getAssignmentStatus(assignment, now) }));
  const query = search.trim().toLocaleLowerCase("vi");
  const filtered = items.filter(({ assignment, status }) =>
    (group === "all" || group === status) && (!subject || assignment.subject === subject) &&
    `${assignment.title} ${assignment.subject}`.toLocaleLowerCase("vi").includes(query));
  filtered.sort((a, b) => group === "completed"
    ? (b.assignment.latestSubmission?.submittedAt ?? "").localeCompare(a.assignment.latestSubmission?.submittedAt ?? "")
    : assignmentDeadlineOrder(a.assignment, b.assignment));

  return (
    <section id="student-assignments" aria-labelledby="student-assignments-heading" className="min-w-0 scroll-mt-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 id="student-assignments-heading" className="text-xl font-bold tracking-tight sm:text-2xl">Bài tập của bạn</h2>
        <span role="status" className="text-sm font-medium text-slate-600 dark:text-slate-400">{filtered.length} bài</span>
      </div>
      <div className="grid gap-3 rounded-[1.5rem] border border-white/70 bg-white/80 p-3 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/85 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
        <div className="grid grid-cols-4 gap-0.5 rounded-xl bg-slate-100/80 p-1 dark:bg-white/5" role="group" aria-label="Trạng thái bài tập">
          {groups.map(({ id, label }) => (
            <button type="button" key={id} aria-pressed={group === id} onClick={() => setGroup(id)}
              className={cn("flex min-h-9 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-semibold sm:gap-1.5 sm:px-3 sm:text-sm",
                group === id ? "bg-white text-[#0066cc] shadow-sm dark:bg-[#2a2a2c] dark:text-blue-300" : "text-slate-600 hover:bg-white/65 dark:text-slate-300 dark:hover:bg-white/10")}>
              {label}<span className="tabular-nums opacity-80">{id === "all" ? items.length : items.filter(({ status }) => status === id).length}</span>
            </button>
          ))}
        </div>
        <div className={cn("grid gap-2", subjects.length > 1 && "grid-cols-[minmax(0,1fr)_auto]")}>
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
            <input type="search" aria-label="Tìm theo tên bài hoặc môn học" placeholder="Tìm bài tập" value={search}
              onChange={(event) => setSearch(event.target.value)} className={field + " w-full pl-9"} />
          </label>
          {subjects.length > 1 && <select aria-label="Môn học" value={subject}
            onChange={(event) => setSubject(event.target.value)} className={field + " max-w-[8rem] sm:max-w-none"}>
            <option value="">Mọi môn</option>
            {subjects.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>}
        </div>
      </div>

      {!filtered.length ? (
        <div className="space-y-2 rounded-[2rem] border border-slate-200 bg-white px-4 py-8 text-center dark:border-white/10 dark:bg-[#1d1d1f]">
          <p className="font-semibold">{!assignments.length ? "Bạn chưa được giao bài tập" : query || subject ? "Không tìm thấy bài phù hợp" : group === "not_started" ? "Bạn không có bài cần làm" : group === "completed" ? "Bạn chưa nộp bài nào" : "Bạn không có bài quá hạn"}</p>
          {!!assignments.length && <button type="button" onClick={() => { setSearch(""); setSubject(""); setGroup("all"); }}
            className="min-h-10 text-sm font-semibold text-[#0066cc] hover:underline dark:text-blue-300">Xem tất cả bài</button>}
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map(({ assignment, status }) => {
            const latest = assignment.latestSubmission;
            const pending = latest?.status === "pending";
            const date = Date.parse(assignment.dueAt);
            const urgent = status === "not_started" && date - now < 24 * 60 * 60 * 1000;
            const href = `/assignments/${assignment.id}`;
            const quiz = assignment.type === "QUIZ";
            const Icon = quiz ? Zap : FileText;
            return (
              <li key={assignment.id} className="flex min-w-0 flex-col rounded-[1.5rem] border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-300 dark:border-white/10 dark:bg-[#1d1d1f] dark:hover:border-blue-800 sm:p-5">
                <div className="min-w-0 flex-1">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold",
                      quiz ? "bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200" : "bg-blue-50 text-[#0066cc] dark:bg-blue-950 dark:text-blue-300")}>
                      <Icon className="size-3.5" aria-hidden /> {quiz ? "Quiz" : assignment.subject || "Bài tập"}
                    </span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium",
                      status === "completed" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : urgent ? "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"
                        : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300")}>
                      {pending ? "Chờ chấm" : latest ? "Đã nộp" : urgent ? "Sắp đến hạn" : status === "overdue" ? "Quá hạn" : "Cần làm"}
                    </span>
                  </div>
                  <h3 className="min-w-0 break-words font-semibold leading-snug"><MathText text={assignment.title} /></h3>
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                    {quiz && assignment.subject && <span>{assignment.subject}</span>}
                    {assignment.grade && <span>{assignment.grade}</span>}
                    {assignment.durationMinutes && <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" aria-hidden />{assignment.durationMinutes} phút</span>}
                    {latest && !pending && !assignment.hideScore && <span className="font-semibold">{latest.score}/{assignment.totalScore} điểm</span>}
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <CalendarDays className="size-3.5 shrink-0" aria-hidden />
                    {Number.isFinite(date) ? <time dateTime={assignment.dueAt}>{dueTime.format(date)}</time> : "Không có hạn nộp"}
                  </span>
                  <div className="ml-auto flex flex-wrap items-center gap-1">
                  {latest && <Link className={action + " bg-blue-50 text-[#0066cc] hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-300"} href={`${href}/result?sid=${encodeURIComponent(latest.id)}`}>Xem kết quả</Link>}
                  {latest && allowsAssignmentRetry(assignment, now) && <Link className={action + " text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"} href={href + "/start"}>Làm lại</Link>}
                  {!latest && status !== "overdue" && <Link className={action + " bg-[#0066cc] text-white hover:bg-[#005bb5]"} href={href + "/start"}>Vào bài <ArrowRight className="size-4" aria-hidden /></Link>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
