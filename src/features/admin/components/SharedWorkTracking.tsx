"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ChevronRight } from "lucide-react";
import { MathText } from "@/components/MathText";
import { Button } from "@/components/ui/Button";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { formatDuration } from "@/lib/sessionTime";
import { formatVietnamTime } from "@/utils/date";
import { AdminCardHeader } from "./AdminCardHeader";
import { StudentWorkReview } from "./StudentWorkReview";
import type { StudentReviewStatus } from "./StudentReviewDialog";
import { fetchTracking, TrackingUnavailable } from "./useStudentReview";

type TrackingRow = {
  key: string;
  token: string;
  name: string;
  status: StudentReviewStatus;
  startedAt: string;
  duration: number;
  score: number | null;
  answered: number | null;
};

type AssignmentOverview = { title: string; rows: TrackingRow[] };

const statusLabel: Record<StudentReviewStatus, string> = {
  active: "Đang làm",
  exited: "Đã rời màn hình",
  submitted: "Đã nộp",
};
const statusColor: Record<StudentReviewStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
  exited: "bg-amber-50 text-amber-800 dark:bg-amber-400/10 dark:text-amber-200",
  submitted: "bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300",
};
const statusOrder: Record<StudentReviewStatus, number> = { active: 0, exited: 1, submitted: 2 };

function AssignmentTracking({ token }: { token: string }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<TrackingRow | null>(null);
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["shared-assignment-tracking", token],
    queryFn: async ({ signal }) => {
      const overview = await fetchTracking<AssignmentOverview>(token, signal);
      if (!Array.isArray(overview.rows)) throw new TrackingUnavailable("Liên kết theo dõi bài tập không hợp lệ.");
      return overview;
    },
    retry: (count, failure) => !(failure instanceof TrackingUnavailable) && count < 1,
    refetchInterval: (query) => query.state.error instanceof TrackingUnavailable ? false : 8000,
  });

  if (isLoading) return <PanelLoading label="Đang tải danh sách học sinh…" />;
  if (error instanceof TrackingUnavailable) return <p role="alert" className="text-sm font-medium">{error.message}</p>;

  const query = search.trim().toLocaleLowerCase("vi");
  const rows = (data?.rows ?? []).filter((row) => (!filter || row.status === filter) && row.name.toLocaleLowerCase("vi").includes(query))
    .sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || Date.parse(b.startedAt) - Date.parse(a.startedAt));

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-[2rem] border border-white/70 bg-white/80 p-4 backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80 sm:p-6">
        <AdminCardHeader title={data ? <MathText text={data.title} /> : "Theo dõi bài tập"} icon={<Activity />} heading="h2"
          description={data ? `${data.rows.length} bài làm · Tự cập nhật` : undefined}
          actions={<Button type="button" variant="outline" size="sm" loading={isFetching} onClick={() => void refetch()}>Làm mới</Button>} />
        {data && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input type="search" aria-label="Tìm tên học sinh" placeholder="Tìm tên học sinh…" value={search}
              onChange={(event) => setSearch(event.target.value)} className="min-h-11 min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-4 text-sm dark:border-white/10 dark:bg-[#121214]" />
            <select aria-label="Lọc theo trạng thái" value={filter} onChange={(event) => setFilter(event.target.value)}
              className="min-h-11 rounded-full border border-slate-200 bg-white px-4 text-sm dark:border-white/10 dark:bg-[#121214]">
              <option value="">Tất cả trạng thái</option>
              {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
        )}
      </section>
      {error && <p role="alert" className="text-sm text-amber-800 dark:text-amber-200">Chưa cập nhật được danh sách. Hãy bấm Làm mới.</p>}
      {data && (rows.length ? (
        <ul className="divide-y divide-black/5 overflow-hidden rounded-[2rem] border border-black/5 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#1d1d1f]">
          {rows.map((row) => (
            <li key={row.key}>
              <button type="button" onClick={() => setSelected(row)}
                className="flex w-full items-center gap-3 p-4 text-left transition hover:bg-blue-50/80 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-[#0066cc] dark:hover:bg-white/5 sm:px-6">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{row.name}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-1 font-semibold ${statusColor[row.status]}`}>{statusLabel[row.status]}</span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">{formatDuration(row.duration)}</span>
                    <time dateTime={row.startedAt} className="tabular-nums text-slate-600 dark:text-slate-400">
                      {formatVietnamTime(new Date(row.startedAt), "HH:mm · dd/MM")}
                    </time>
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {row.status === "submitted"
                    ? (row.score === null ? "Chờ chấm" : `${Number(row.score).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} điểm`)
                    : `${row.answered ?? 0} câu`}
                </span>
                <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-[2rem] bg-white p-5 text-sm text-slate-600 dark:bg-[#1d1d1f] dark:text-slate-300">
          {data.rows.length ? "Không có học sinh phù hợp với bộ lọc." : "Chưa có học sinh bắt đầu làm bài."}
        </p>
      ))}
      {selected && (
        <StudentWorkReview item={{ type: "session", id: selected.key }} studentName={selected.name}
          assignmentTitle={data?.title} status={selected.status} liveInterval={5000} trackingToken={selected.token}
          onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

export function SharedWorkTracking() {
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const link = hash?.match(/^#(bai-tap|bai-lam)=([A-Za-z0-9_-]{40,300})$/);

  return (
    <main className="min-h-dvh bg-[#f5f5f7] text-slate-950 dark:bg-black dark:text-white">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-10 md:px-8">
        <div className="mx-auto max-w-5xl space-y-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold tracking-tight">ĐBAQ LMS</p>
            <span className="rounded-full bg-[#0066cc]/10 px-3 py-1 text-xs font-semibold text-[#0066cc] dark:text-blue-300">Chỉ xem</span>
          </header>
          {hash === null ? <PanelLoading label="Đang mở liên kết…" /> : !link ? (
            <p role="alert" className="rounded-[2rem] bg-white p-5 text-sm dark:bg-[#1d1d1f]">Liên kết theo dõi không hợp lệ. Hãy mở lại đường dẫn được chia sẻ.</p>
          ) : link[1] === "bai-tap" ? (
            <AssignmentTracking key={link[2]} token={link[2]} />
          ) : (
            <StudentWorkReview key={link[2]} item={{ type: "session", id: "" }} studentName="" status="active"
              trackingToken={link[2]} liveInterval={5000} inline />
          )}
        </div>
      </div>
    </main>
  );
}
