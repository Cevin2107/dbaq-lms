"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ZaloChat } from "@/features/admin/components/ZaloChat";
import { ZaloEditor, ZaloMessage } from "@/features/admin/components/ZaloMessage";
import type { Run } from "@/lib/zalo/styles";
import { TimeField24 } from "@/components/ui/DateTimeField24";
import { useCallback, useEffect, useRef, useState } from "react";
import { DialogActions, SystemDialog, useConfirmation } from "@/components/ui/Confirmation";
import { useToast } from "@/components/ui/Toast";
import { Activity, ArrowUpRight, Bell, CircleAlert, History, LayoutDashboard, Link2, Send, Settings2 } from "lucide-react";
import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { Button } from "@/components/ui/Button";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { adminAlerts, labels, reminderLabels, type NotificationPreferences, type Reminder, type Settings } from "@/lib/zalo/logic";

type LinkRow = {
  id: string;
  student_id: string;
  student_profiles: { full_name: string };
  state: string;
  display_name: string;
  created_at: string;
  paused: boolean;
  opted_out: boolean;
  notifications: NotificationPreferences;
};
type Job = {
  id: string;
  link_id: string;
  kind: string;
  state: string;
  reason: string;
  updated_at: string;
  expires: string;
  sentStyles?: Run[];
  admin?: string;
  sentText: string | null;
};
type Data = {
  actions?: {id:string;summary:string;status:string;created_at:string;result:string|null}[] | null;
  admins?: {id: string; display_name: string; state: string; requested_at: string; preferences: Record<string, boolean>}[] | null;
  links: LinkRow[];
  jobs: Job[];
  counts: number[];
  configured: boolean;
  live: boolean;
  c: {
    settings: Settings;
    budget: number;
    enabled: boolean;
    used: number;
    period: string;
    last_run: string;
    last_error: string;
    blocked_until: string;
  };
};
const tabs = ["Tổng quan", "Liên kết", "Thông báo", "Gửi tin", "Lịch sử", "Cài đặt"];
const tabIcons = [LayoutDashboard, Link2, Bell, Send, History, Settings2];
const status: Record<string, string> = {
  pending: "Chờ duyệt",
  approved: "Đã liên kết",
  rejected: "Đã từ chối",
  revoked: "Đã hủy",
  queued: "Chờ gửi",
  sending: "Đang gửi",
  sent: "Đã gửi",
  failed: "Thất bại",
  retry: "Chờ thử lại",
  unknown: "Chưa rõ kết quả",
  skipped: "Bỏ qua",
};
const actionLabels: Record<string,string> = {
  preview:"Chờ xác nhận", done:"Đã thực hiện", cancelled:"Đã hủy", conflict:"Dữ liệu đã đổi",
  failed:"Cần kiểm tra", queued:"Chờ xử lý", running:"Đang xử lý", expired:"Hết hạn",
};
const adminKinds: Record<string, string> = { ...adminAlerts, reply: "Phản hồi quản trị", verify: "Mã duyệt quản trị" };
const kinds: Record<string, string> = {
  ...labels,
  lesson: "Nhắc giờ học (cũ)",
  manual: "Thủ công",
  test: "Tin thử cũ",
  reminder: "Nhắc theo yêu cầu",
  resend: "Gửi lại",
  changes_week: "Lịch tuần này sau thay đổi",
  reply: "Trả lời",
  public: "Đăng ký",
  decision: "Duyệt liên kết",
};
const card =
  "min-w-0 [overflow-wrap:anywhere] space-y-4 rounded-[2rem] border border-black/5 bg-white/80 p-4 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80 sm:p-6";
const field =
  "block min-h-11 w-full min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-black";
const date = (v: string) =>
  v ? new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa ghi nhận";
const name = (l?: LinkRow) => l?.student_profiles?.full_name || "Khách";
const url = "/api/admin/zalo";

export default function ZaloAdmin() {
  const queryClient=useQueryClient();
  const [data, setData] = useState<Data>();
  const [delivery,setDelivery]=useState(false);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const actionInProgress = useRef(false);
  const { addToast } = useToast();
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [styles, setStyles] = useState<Run[]>([]);
  const [text, setText] = useState("");
  const [template, setTemplate] = useState<Reminder | "">("");
  const [previews, setPreviews] = useState<{ id: string; text: string | null }[]>([]);
  const [batch, setBatch] = useState("");
  const [recipient, setRecipient] = useState("");
  const [draft, setDraft] = useState<Data["c"]>();
  const [connection, setConnection] = useState("");
  const askConfirmation = useConfirmation();
  const [resendError, setResendError] = useState("");
  const [resendPreview, setResendPreview] = useState<{ id: string; text: string; styles?: Run[]; batch: string }>();
  const refresh = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    setData(result);
    setLoadFailed(false);
  }, []);
  useEffect(() => {
    void refresh().catch((error) => {
      setLoadFailed(true);
      addToast({ variant: "error", title: "Không tải được Zalo Bot", description: error.message });
    });
  }, [refresh, addToast]);
  async function act(action: string, body: Record<string, unknown> = {}, confirmText?: string) {
    if (actionInProgress.current) return;
    if (confirmText && !(await askConfirmation(confirmText))) return;
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setBusy(true);
    if (action === "preview-resend" || action === "resend") setResendError("");
    let saved = false;
    try {
      if (action !== "reload") {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...body }),
        });
        const result = await r.json();
        if (!r.ok) throw Error(result.error);
        if (action === "preview-resend") {
          setResendPreview({ id: String(body.id), text: result.text, styles: result.styles, batch: crypto.randomUUID() });
          return;
        }
        if (action === "resend") setResendPreview(undefined);
        if (action === "preview-reminder") {
          setPreviews(result.messages);
          setBatch(crypto.randomUUID());
          return;
        }
        saved = true;
        if (action === "settings") setDraft(undefined);
        const isConnectionAction = action === "register" || action === "check";
        if (isConnectionAction) setConnection(result.message);
        addToast({
          variant: isConnectionAction ? "info" : "success",
          title: result.message,
        });
        if (action === "manual" || action === "reminder") {
          setBatch("");
          setIds([]);
          setText("");
          setStyles([]);
          setTemplate("");
          setPreviews([]);
          change(4);
        }
      }
      await refresh();
      if(tab===4) void queryClient.invalidateQueries({queryKey:["zalo-chat"]});
      if (action === "reload") addToast({ variant: "success", title: "Đã làm mới dữ liệu Zalo Bot" });
    } catch (e) {
      if (action === "resend" && !saved) setResendError(e instanceof Error ? e.message : "Không gửi lại được tin.");
      addToast({
        variant: saved ? "warning" : "error",
        title: saved ? "Đã ghi nhận thao tác, chưa tải được dữ liệu mới" : "Không hoàn tất thao tác",
        description: e instanceof Error ? e.message : "Không kết nối được",
      });
    } finally {
      actionInProgress.current = false;
      setBusy(false);
    }
  }
  async function change(i: number) {
    if (draft && JSON.stringify(draft) !== JSON.stringify(data?.c) && tab === 2 && i !== 2 && !(await askConfirmation("Bỏ thay đổi thông báo chưa lưu?"))) return;
    switchTab(i);
  }
  function switchTab(i: number) {
    if (i !== 2) setDraft(undefined);
    setTab(i);
    setDelivery(false);
    setSearch("");
    setFilter("");
    setRecipient("");
    setBatch("");
  }
  const header = (
    <AdminPageHeader
      section="zalo"
      actions={
        <Button variant="outline" loading={busy} onClick={() => act("reload")}>
          Làm mới
        </Button>
      }
    />
  );
  if (!data)
    return (
      <div className={adminPageStyle}>
        {header}
        {!loadFailed && <PanelLoading label="Đang tải Zalo Bot" />}
      </div>
    );
  const { links, jobs, counts } = data;
  const c = draft ?? data.c;
  const linked = links.filter((l) => l.state === "approved");
  const eligible = linked.filter((l) => !l.paused && !l.opted_out);
  const canSend = data.live && data.c.enabled;
  const match = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase());
  const people = links.filter(
    (l) => l.state !== "revoked" && (!filter || l.state === filter) && match(name(l) + " " + l.display_name + " " + l.student_id),
  );
  const history = jobs.filter(
    (j) =>
      (!recipient || recipient === j.link_id) &&
      (!filter || j.state === filter) &&
      match(j.admin ? "Quản trị " + adminKinds[j.admin] : name(links.find((l) => l.id === j.link_id)) + " " + kinds[j.kind]),
  );
  const next = c.last_run ? new Date(Math.ceil((Date.parse(c.last_run) + 1) / 300000) * 300000).toISOString() : "";
  const update = (settings: Partial<Settings>) => setDraft({ ...c, settings: { ...c.settings, ...settings } });
  const selected = eligible.filter((l) => ids.includes(l.id));
  const switchStyle = "relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition-colors after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform checked:bg-[#0066cc] checked:after:translate-x-5 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:bg-slate-600 dark:checked:bg-[#0066cc]";
  const notificationToggle = (key: keyof NotificationPreferences, detail?: React.ReactNode) => (
    <div className="py-1">
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 font-medium">
        {key === "empty" ? "Gửi cả khi đã hoàn thành hết" : labels[key]}
        <input role="switch" type="checkbox" className={switchStyle} checked={c.settings[key]}
          onChange={(e) => update({ [key]: e.target.checked })} />
      </label>
      {detail && c.settings[key] && <div className="mb-2 space-y-2 rounded-2xl bg-slate-50 p-3 dark:bg-white/5">{detail}</div>}
    </div>
  );
  const historyStatusColor: Record<string, string> = {
    sent: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
    failed: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
    retry: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
    queued: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  };
  const templateHelp: Record<Reminder | "", string> = {
    "": "Viết nội dung chung cho các học sinh đã chọn.",
    homework: "Gồm bài còn hạn và bài không đặt hạn. Bỏ qua bài đã nộp hoặc quá hạn.",
    deadline: "Chỉ nhắc bài chưa nộp có hạn còn hiệu lực, xếp hạn gần trước.",
    week: "Chỉ xem các ca chưa bắt đầu, từ bây giờ đến hết Chủ nhật.",
    currentWeek: "Xem toàn bộ ca trong tuần này, kể cả ca đã qua.",
    nextWeek: "Xem lịch từ thứ Hai đến Chủ nhật của tuần sau.",
    progress: "Tính bài đã nộp từ đầu tuần và trung bình các điểm đã công bố.",
  };
  const control = (
    <div className="flex flex-wrap gap-2">
      <input
        className={field + " flex-1 basis-48"}
        aria-label="Tìm học sinh"
        placeholder="Tìm học sinh"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {tab !== 3 && (
        <select
          className={field + " sm:w-auto"}
          aria-label="Trạng thái"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">Mọi trạng thái</option>
          {Object.keys(status)
            .slice(tab === 1 ? 0 : 4, tab === 1 ? 4 : undefined)
            .filter((key) => key !== "revoked")
            .map((k) => (
              <option key={k} value={k}>
                {status[k]}
              </option>
            ))}
        </select>
      )}
    </div>
  );
  return (
    <div className={adminPageStyle + " text-sm text-slate-900 dark:text-slate-100"}>
      {header}
      <nav aria-label="Quản lý Zalo Bot"
        className="grid grid-cols-3 gap-1 rounded-[1.5rem] sm:flex sm:flex-wrap border border-slate-200/70 bg-white/75 p-1.5 backdrop-blur-xl dark:border-white/10 dark:bg-white/5 sm:w-fit">
        {tabs.map((label, index) => {
          const Icon = tabIcons[index];
          return (
            <button key={label} type="button" aria-pressed={tab === index}
              className={"flex min-h-11 min-w-0 items-center justify-center flex-col sm:flex-row gap-1.5 rounded-[1.1rem] px-1 text-xs font-medium transition-colors sm:gap-2 sm:px-4 sm:text-sm " +
                (tab === index
                  ? "bg-[#0066cc] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10")}
              disabled={busy}
            onClick={() => change(index)}>
              <Icon size={16} aria-hidden="true" className="shrink-0" />
              {label}
            </button>
          );
        })}
      </nav>
      {tab !== 5 && data.admins?.some(a=>a.state==="pending") && (
        <Button variant="outline" onClick={()=>change(5)}>Yêu cầu quản trị chờ duyệt →</Button>
      )}
      {!canSend && (
        <p className="rounded-2xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          Đang tắt gửi tin. {data.live ? "Kiểm tra cài đặt thông báo." : "Chế độ gửi thật chưa được cấu hình."}
        </p>
      )}
      {tab === 0 && (
        <>
          <section className="overflow-hidden rounded-[2rem] border border-blue-100 bg-white dark:border-white/10 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-br from-blue-50 via-white to-sky-50 px-5 py-6 dark:from-blue-950 dark:via-[#111827] dark:to-slate-900 sm:px-7">
              <div>
                <span className={"inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold " +
                  (canSend ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                    : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200")}>
                  <Activity size={14} aria-hidden="true" />
                  {canSend ? "Đang bật gửi tin" : "Đang tắt gửi tin"}
                </span>
                <h2 className="mt-3 text-xl font-bold tracking-tight">Hạn mức tháng này</h2>
                <p className="mt-1 tabular-nums">{data.c.used} / {data.c.budget} lượt đã giữ</p>
                <progress aria-label="Lượt đã giữ" className="mt-2 block h-2 w-full overflow-hidden rounded-full accent-[#0066cc]" max={Math.max(data.c.budget, 1)} value={data.c.used} />
              </div>
              <Button variant="brand" onClick={() => change(3)}>
                <Send size={16} aria-hidden="true" /> Soạn tin
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-px border-t border-slate-200/80 bg-slate-200/80 dark:border-white/10 dark:bg-white/10 lg:grid-cols-4">
              {[
                { label: "Đã liên kết", count: linked.length, icon: Link2, target: 1, filter: "approved" },
                { label: "Chờ duyệt", count: links.filter((link) => link.state === "pending").length, icon: Bell, target: 1, filter: "pending" },
                { label: "Đã gửi", count: counts[0], icon: Send, target: 4, filter: "sent" },
                { label: "Gửi thất bại", count: counts[1], icon: CircleAlert, target: 4, filter: "failed" },
              ].map(({ label, count, icon: Icon, target, filter: nextFilter }) => (
                <button key={label} type="button"
                  className="group bg-white p-4 text-left hover:bg-blue-50 dark:bg-[#111827] dark:hover:bg-blue-950 sm:p-5"
                  onClick={() => { change(target); setDelivery(target===4); setFilter(nextFilter); }}>
                  <div className="flex items-center justify-between text-blue-700 dark:text-blue-300">
                    <Icon size={18} aria-hidden="true" />
                    <ArrowUpRight size={16} aria-hidden="true" className="opacity-50 group-hover:opacity-100" />
                  </div>
                  <strong className="mt-2 block text-2xl tabular-nums">{count}</strong>
                  <span className="text-slate-600 dark:text-slate-300">{label}</span>
                </button>
              ))}
            </div>
          </section>
          <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Tin nhắn gần đây</h2>
                <Button variant="outline" size="sm" onClick={() => change(4)}>Xem tất cả</Button>
              </div>
              <ul className="divide-y divide-slate-200/70 dark:divide-white/10">
                {jobs.slice(0, 5).map(job => (
                  <li key={job.id} className="space-y-1 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong>{job.admin ? "Quản trị" : name(links.find(link => link.id === job.link_id))}</strong>
                      <span className={"rounded-full px-2 py-1 text-xs " + (historyStatusColor[job.state] ?? "bg-slate-100 dark:bg-white/10")}>{status[job.state]}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{job.admin ? adminKinds[job.admin] : kinds[job.kind] ?? job.kind} · {date(job.updated_at)}</p>
                    <p className="line-clamp-2">{job.reason || job.sentText}</p>
                  </li>
                ))}
              </ul>
              {!jobs.length && <p>Chưa có tin nhắn.</p>}
            </section>
            <section className={card}>
              <h2 className="text-lg font-bold">Gửi tự động</h2>
              <div className="space-y-2 rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Lần chạy thành công · Giờ Việt Nam</p>
                <strong className="block">{date(c.last_run)}</strong>
                <p>{!next ? "Chưa ghi nhận lịch chạy" : Date.parse(next) < Date.now() - 300000
                  ? "Tác vụ trễ, kiểm tra Supabase Cron" : "Lượt tiếp theo dự kiến lúc " + date(next)}</p>
              </div>
              {c.last_error && <p role="alert">{c.last_error}</p>}
              {Date.parse(c.blocked_until) > Date.now() && <p>Hết hạn mức · Dừng đến {date(c.blocked_until)}</p>}
              <p>{counts[2]} tin chưa rõ kết quả</p>
              <Button className="w-full" variant="outline" onClick={() => { change(4); setDelivery(true); setFilter("queued"); }}>Xem hàng đợi</Button>
            </section>
          </div>
        </>
      )}
      {tab === 1 && (
        <section className={card}>
          <header className="space-y-1 border-b border-slate-200/80 pb-4 dark:border-white/10">
            <h2 className="text-xl font-semibold tracking-tight">Liên kết học sinh</h2>
            <p className="text-slate-600 dark:text-slate-300">Duyệt yêu cầu và quản lý thông báo theo từng học sinh.</p>
          </header>
          {control}
          {!people.length && <p>Không có liên kết phù hợp.</p>}
          {people.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 py-3 dark:border-white/10"
            >
              <div className="min-w-0 break-words">
                <strong>
                  {name(l)} · {l.student_id.slice(0, 6)}
                </strong>
                <p>Zalo · {l.display_name}</p>
                <p>
                  {date(l.created_at)} · {status[l.state]}{" "}
                  {l.opted_out ? "· Học sinh đã tắt" : l.paused ? "· Đã tạm dừng" : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {l.state === "pending" && (
                  <>
                    <Button
                      variant="brand"
                      onClick={() =>
                        act(
                          "approve",
                          { id: l.id },
                          "Đã xác minh " +
                            l.display_name +
                            " là " +
                            name(l) +
                            " (" +
                            l.student_id.slice(0, 6) +
                            ")?",
                        )
                      }
                    >
                      Duyệt
                    </Button>
                    <Button variant="outline" onClick={() => act("reject", { id: l.id }, "Từ chối yêu cầu?")}>
                      Từ chối
                    </Button>
                  </>
                )}
                {l.state === "approved" && (
                  <>
                    <Button variant="outline" onClick={() => act(l.paused ? "resume" : "pause", { id: l.id })}>
                      {l.paused ? "Tiếp tục" : "Tạm dừng"}
                    </Button>
                    <Button variant="outline" disabled={l.paused || l.opted_out}
                      onClick={() => { change(3); setIds([l.id]); }}>
                      Soạn tin cho học sinh
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => act("revoke", { id: l.id }, "Hủy liên kết của " + name(l) + "?")}
                    >
                      Hủy liên kết
                    </Button>
                  </>
                )}
                <Button
                  variant="ghost"
                  onClick={() => {
                    change(4);
                    setRecipient(l.id);
                  }}
                >
                  Lịch sử
                </Button>
              </div>
              {l.state === "approved" && (
                <details className="w-full rounded-2xl bg-slate-50 p-3 dark:bg-white/5">
                  <summary className="cursor-pointer font-medium">Cài đặt thông báo</summary>
                  <form className="mt-3 space-y-3" onSubmit={(e) => {
                    e.preventDefault();
                    const fields = new FormData(e.currentTarget);
                    const notifications = Object.fromEntries(
                      Object.keys({ ...labels, empty: true }).map((key) => [key, fields.has(key)]),
                    );
                    void act("student-settings", { id: l.id, notifications });
                  }}>
                    <p className="text-sm">Chỉ gửi những mục được bật ở cả đây và tab Thông báo.</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(Object.entries({ ...labels, empty: "Gửi tổng hợp khi đã hoàn thành hết" }) as
                        [keyof NotificationPreferences, string][]).map(([key, label]) => (
                        <label key={key} className={"flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1 text-sm " +
                          (!data.c.enabled || !data.c.settings[key] ? "opacity-60" : "")}>
                          <input role="switch" className={switchStyle} name={key} type="checkbox" defaultChecked={l.notifications?.[key] !== false} />
                          {label}{(!data.c.enabled || !data.c.settings[key]) && " · Đang tắt toàn hệ thống"}
                        </label>
                      ))}
                    </div>
                    <Button type="submit" variant="brand" loading={busy}>Lưu thông báo</Button>
                  </form>
                </details>
              )}
            </div>
          ))}
        </section>
      )}
      {tab === 2 && (
        <section className={card}>
          <header className="space-y-1 border-b border-slate-200/80 pb-4 dark:border-white/10">
            <h2 className="text-xl font-semibold tracking-tight">Thông báo tự động</h2>
            <p className="text-slate-600 dark:text-slate-300">Chọn loại thông báo, thời điểm gửi và hạn mức mỗi tháng.</p>
          </header>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <fieldset className="min-w-0 space-y-3 rounded-[1.5rem] border border-blue-100 bg-blue-50/60 p-4 dark:border-white/10 dark:bg-blue-950/25 lg:col-span-2">
              <legend className="px-2 font-semibold">Gửi tin qua Zalo</legend>
              <div className="grid items-center gap-3 md:grid-cols-3">
              <label className="flex items-center gap-3 font-medium">
                <input type="checkbox" role="switch" className={switchStyle}
                  disabled={!data.live && !c.enabled} checked={c.enabled}
                  onChange={(e) => setDraft({ ...c, enabled: e.target.checked })} />
                Cho phép bot gửi tin
              </label>
              {c.enabled && <label className="block space-y-1">Hạn mức gửi mỗi tháng
                <input className={field} type="number" min="0" value={c.budget}
                  onChange={(e) => setDraft({ ...c, budget: Number(e.target.value) })} />
              </label>}
              <p className="text-slate-600 dark:text-slate-300 sm:text-right">Đã giữ {data.c.used}/{data.c.budget} lượt trong tháng.</p>
              </div>
            </fieldset>
            <fieldset className="min-w-0 divide-y divide-slate-200/70 rounded-[1.5rem] border border-slate-200 px-4 pb-2 dark:divide-white/10 dark:border-white/10">
              <legend className="px-2 font-semibold">Bài tập</legend>
              {notificationToggle("new")}
              {notificationToggle("daily", <>
              <div className="space-y-1">
                  <p>Giờ gửi tổng hợp</p>
                  <TimeField24 label="Giờ gửi tổng hợp" className={field} value={c.settings.dailyAt}
                    onChange={(value) => update({ dailyAt: value })} />
                </div>
              {notificationToggle("empty")}
              </>)}
              {notificationToggle("deadline",
              <label className="block space-y-1">Số giờ nhắc trước hạn nộp
                <input className={field} value={c.settings.hours} placeholder="24,6"
                  onChange={(e) => update({ hours: e.target.value })} />
                <span className="text-xs text-slate-600 dark:text-slate-300">Ví dụ 24,6,1 để nhắc trước 24 giờ, 6 giờ và 1 giờ. Bot kiểm tra mỗi 5 phút.</span>
              </label>
              )}
              {notificationToggle("overdue")}
              {notificationToggle("extension")}
            </fieldset>
            <div className="grid min-w-0 gap-4">
            <fieldset className="min-w-0 divide-y divide-slate-200/70 rounded-[1.5rem] border border-slate-200 px-4 pb-2 dark:divide-white/10 dark:border-white/10">
              <legend className="px-2 font-semibold">Buổi học và điểm số</legend>
              {notificationToggle("changes")}
              {notificationToggle("lessonTomorrow")}
              {notificationToggle("lessonToday", "Ca sáng 07:30 · Ca chiều 11:30 · Ca tối 18:30")}
              {notificationToggle("results", "Chỉ gửi khi điểm đã được công bố.")}
            </fieldset>
            <fieldset className="min-w-0 space-y-2 rounded-[1.5rem] border border-slate-200 px-4 pb-4 dark:border-white/10">
              <legend className="px-2 font-semibold">Bản tin tuần</legend>
              <div className="divide-y divide-slate-200/70 dark:divide-white/10">
                {notificationToggle("weekly")}
                {notificationToggle("progress")}
              </div>
              {(c.settings.weekly || c.settings.progress) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">Ngày gửi bản tin tuần
                  <select className={field} value={c.settings.weeklyDay}
                    onChange={(e) => update({ weeklyDay: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                      <option key={day} value={day}>{day === 7 ? "Chủ nhật" : "Thứ " + (day + 1)}</option>
                    ))}
                  </select>
                </label>
                <div className="space-y-1">
                  <p>Giờ gửi bản tin tuần</p>
                  <TimeField24 label="Giờ gửi bản tin tuần" className={field} value={c.settings.weeklyAt}
                    onChange={(value) => update({ weeklyAt: value })} />
                </div>
              </div>
              )}
            </fieldset>
            </div>
          </div>
          <Button
            variant="brand"
            disabled={busy}
            onClick={() =>
              act(
                "settings",
                { settings: c.settings, budget: c.budget, enabled: c.enabled },
                c.enabled ? "Lưu và cho phép gửi thật theo cấu hình này?" : undefined,
              )
            }
          >
            Lưu cài đặt
          </Button>
        </section>
      )}
      {tab === 3 && (
        <section className={card}>
          <header className="space-y-1 border-b border-slate-200/80 pb-4 dark:border-white/10">
            <h2 className="text-xl font-semibold tracking-tight">Soạn tin nhắn</h2>
            <p className="text-slate-600 dark:text-slate-300">Chọn học sinh và xem trước tin nhắn trước khi gửi.</p>
          </header>
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(230px,1fr)_minmax(0,2fr)]">
            <section className="min-w-0 space-y-3 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
              <h3 className="font-semibold">Người nhận · {selected.length} đã chọn</h3>
              {control}
          {!eligible.length && <p>Chưa có người nhận đang bật thông báo.</p>}
          <div className="max-h-52 overflow-auto">
            {eligible
              .filter((l) => match(name(l)))
              .map((l) => (
                <label className="flex gap-3 py-2" key={l.id}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={ids.includes(l.id)}
                    onChange={(e) => {
                      setBatch("");
                      setIds(e.target.checked ? [...ids, l.id] : ids.filter((x) => x !== l.id));
                    }}
                  />
                  {name(l)} · {l.student_id.slice(0, 6)}
                </label>
              ))}
          </div>
            </section>
            <section className="min-w-0 space-y-4 rounded-2xl border border-slate-200/80 p-4 dark:border-white/10">
              <h3 className="font-semibold">Nội dung tin nhắn</h3>
              {!canSend && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                  Bạn vẫn có thể xem trước. Để gửi, bật gửi tin trong Thông báo.
                </p>
              )}
          <label className="block space-y-2 text-sm font-medium">
            <span id="zalo-message-type">Loại tin nhắn</span>
            <select aria-labelledby="zalo-message-type" className={field} value={template} disabled={busy}
              onChange={(e) => { setTemplate(e.target.value as Reminder | ""); setBatch(""); }}>
              <option value="">Soạn tin nhắn</option>
              <optgroup label="Bài tập">
                <option value="homework">{reminderLabels.homework}</option>
                <option value="deadline">{reminderLabels.deadline}</option>
              </optgroup>
              <optgroup label="Lịch học">
                <option value="week">{reminderLabels.week}</option>
                <option value="currentWeek">{reminderLabels.currentWeek}</option>
                <option value="nextWeek">{reminderLabels.nextWeek}</option>
              </optgroup>
              <optgroup label="Kết quả học tập">
                <option value="progress">{reminderLabels.progress}</option>
              </optgroup>
            </select>
            <span className="block text-xs font-normal text-slate-600 dark:text-slate-300">{templateHelp[template]}</span>
          </label>
          {!template && !batch && <ZaloEditor text={text} styles={styles} disabled={busy}
            onChange={(value, runs) => { setText(value); setStyles(runs); setBatch(""); }} />}
          {!batch ? (
            <Button variant="brand" loading={busy}
              disabled={busy || !selected.length || (!template && !text.trim())}
              onClick={() => template ? act("preview-reminder", { ids, template }) : setBatch(crypto.randomUUID())}>
              Xem trước · {selected.length} người
            </Button>
          ) : (
            <>
              {template ? previews.map((preview) => (
                <div key={preview.id} className="py-1">
                  <p className="font-medium">{name(links.find((l) => l.id === preview.id))}</p>
                  {preview.text ? <ZaloMessage text={preview.text}/> : <p>Không có nội dung cần nhắc</p>}
                </div>
              )) : (
                <>
                  <p>{selected.map((l) => name(l) + " · " + l.student_id.slice(0, 6)).join(", ")}</p>
                  <ZaloMessage text={text} styles={styles}/>
                </>
              )}
              <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" disabled={busy} onClick={() => setBatch("")}>Quay lại soạn tin</Button>
              <Button variant="brand"
                disabled={busy || !canSend || !selected.length ||
                  (!!template && !previews.some((p) => p.text && selected.some((link) => link.id === p.id)))}
                onClick={() => {
                  const recipients = selected.filter((link) =>
                    !template || previews.some((p) => p.id === link.id && p.text),
                  ).map((link) => link.id);
                  return act(template ? "reminder" : "manual", {
                    ids: recipients, template, text, styles, batch, confirm: true,
                  });
                }}>
                Gửi tin
              </Button>
              </div>
            </>
          )}
            </section>
          </div>
        </section>
      )}
      {tab === 5 && (
        <section className={card}>
          <h2 className="text-lg font-bold">Zalo của quản trị viên</h2>
          {data.admins == null ? <p>Chưa kết nối được dữ liệu quản trị. Kiểm tra phần quản trị Zalo trong supabase/schema.sql.</p> :
            !data.admins.some(a => a.state === "approved") && <p>Nhắn riêng cho bot lần lượt <b>/start</b> → <b>admin</b> → <b>XÁC NHẬN</b>. Nhấn Làm mới rồi nhập mã bot gửi trong 10 phút.</p>}
          {data.actions == null && <p className="text-amber-700 dark:text-amber-300">Chưa đọc được nhật ký. Kiểm tra phần ZALO_COMMANDS trong schema.sql.</p>}
          {data.admins?.map(admin => (
            <form key={admin.id} className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-white/10"
              onSubmit={e => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                if (admin.state === "pending") void act("admin-link", {id: admin.id, decision:"approve", code:form.get("code")}, "Cho phép tài khoản này xem thông tin học sinh, thay đổi bài tập, điểm, lịch học, học phí và gửi tin?");
                else void act("admin-link", {id:admin.id, decision:"preferences",
                  preferences:Object.fromEntries(Object.keys(adminAlerts).map(k=>[k,form.has(k)]))});
              }}>
              <p className="font-semibold">{admin.display_name} · {admin.state === "pending" ? "Chờ duyệt · " + date(admin.requested_at) : "Đã kết nối"}</p>
              {admin.state === "pending" ? (
                <input className={field} required name="code" aria-label="Mã duyệt quản trị" placeholder="Mã 8 ký tự trên Zalo của anh" maxLength={8} minLength={8} autoComplete="off" />
              ) : <>
                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {Object.entries(adminAlerts).map(([key,label]) => (
                    <label key={key} className="flex min-h-12 items-center justify-between gap-3 py-2">
                      {label}<input type="checkbox" role="switch" className={switchStyle} name={key} defaultChecked={admin.preferences[key] !== false}/>
                    </label>
                  ))}
                </div>
                <p className="rounded-2xl bg-blue-50 p-3 leading-relaxed dark:bg-blue-950">Nhắn <b>/menu</b> để quản trị hoặc <b>/lenh</b> để xem cú pháp. Một ca: <b>TOÁN</b>, <b>LÝ</b> hoặc <b>NGHỈ</b>. Nhiều ca: ghép mã với T, L hoặc N, ví dụ <b>12T 13L 14N</b>. Nhắn <b>/diemdanh</b> để xem các ca còn thiếu trong 7 ngày qua.</p>
              </>}
              <div className="flex flex-wrap gap-2">
                <Button variant="brand" type="submit" disabled={busy}>{admin.state === "pending" ? "Duyệt quản trị" : "Lưu thông báo"}</Button>
                <Button variant="outline" type="button" disabled={busy} onClick={()=>act("admin-link", { id:admin.id, decision:admin.state === "pending" ? "reject" : "revoke" }, "Gỡ yêu cầu hoặc kết nối quản trị này?")}>
                  {admin.state === "pending" ? "Từ chối" : "Hủy liên kết"}
                </Button>
              </div>
            </form>
          ))}
          {!!data.actions?.length && (
            <details className="rounded-2xl border border-slate-200 p-4 dark:border-white/10">
              <summary className="cursor-pointer font-semibold">Nhật ký thao tác qua Zalo</summary>
              <ul className="mt-3 divide-y divide-slate-200 dark:divide-white/10">
                {data.actions.map(entry => (
                  <li key={entry.id} className="space-y-1 py-3 [overflow-wrap:anywhere]">
                    <p>{entry.summary}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{date(entry.created_at)} · {actionLabels[entry.status] ?? entry.status}</p>
                    {entry.result && <p>{entry.result}</p>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {tab === 5 && (
        <section className={card}>
            <h2 className="text-lg font-bold">Bot và webhook</h2>
            <p>{connection || (data.configured ? "Đã cấu hình token · Chưa kiểm tra" : "Chưa cấu hình token")}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="brand" disabled={!data.configured || busy} onClick={() => act("check")}>
                Kiểm tra kết nối
              </Button>
              <Button
                variant="outline"
                disabled={!data.live || busy}
                onClick={() => act("register", { confirm: true }, "Thay webhook hiện tại bằng webhook của LMS?")}
              >
                Đăng ký webhook
              </Button>
            </div>
        </section>
      )}
      {tab === 4 && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-full bg-slate-200/70 p-1 dark:bg-white/10">
            {["Hội thoại","Nhật ký gửi"].map((label,index)=><button key={label} aria-pressed={delivery===Boolean(index)} onClick={()=>setDelivery(Boolean(index))} className={"rounded-full px-4 py-2 font-semibold "+(delivery===Boolean(index)?"bg-white text-[#0066cc] shadow-sm dark:bg-[#303033] dark:text-blue-300":"")}>{label}</button>)}
          </div>
          {!delivery&&<p className="text-xs text-slate-600 dark:text-slate-300">Tin văn bản trong 30 ngày qua · Giờ Việt Nam</p>}
        </div>
        {!delivery&&<ZaloChat recipient={recipient} canSend={canSend} eligible={eligible.map(link=>link.id)} pending={links.filter(l=>l.state==="pending").map(l=>l.id)}/>}
      </>}
      {tab === 4 && delivery && (
        <section className={card}>
          <header className="space-y-1 border-b border-slate-200/80 pb-4 dark:border-white/10">
            <h2 className="text-xl font-semibold tracking-tight">Lịch sử gửi tin</h2>
            <p className="text-slate-600 dark:text-slate-300">Tra cứu kết quả gửi theo học sinh và trạng thái.</p>
          </header>
          {control}
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {history.length} kết quả trong tối đa 500 tin gần nhất
          </p>
          {recipient && (
            <Button variant="outline" onClick={() => setRecipient("")}>
              Xem mọi học sinh
            </Button>
          )}
          {!history.length && <p>Chưa có tin nhắn phù hợp.</p>}
          <ul className="space-y-3">
            {history.map((job) => (
              <li key={job.id} className="space-y-3 rounded-[1.25rem] border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-semibold">{job.admin ? "Quản trị" : name(links.find((link) => link.id === job.link_id))}</p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {job.admin ? adminKinds[job.admin] : kinds[job.kind] ?? job.kind} · {date(job.updated_at)}
                    </p>
                  </div>
                  <span className={"rounded-full px-2.5 py-1 text-xs font-medium " +
                    (historyStatusColor[job.state] ?? "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200")}>
                    {status[job.state]}
                  </span>
                </div>
                {job.reason && <p className="text-sm text-slate-600 dark:text-slate-300">{job.reason}</p>}
                {job.state === "sent" && job.admin !== "verify" && (job.sentText ? (
                  <details className="rounded-2xl bg-slate-50 px-3 py-2.5 dark:bg-black/25">
                    <summary className="cursor-pointer font-medium text-[#0066cc] dark:text-blue-300">Nội dung đã gửi</summary>
                    <ZaloMessage text={job.sentText} styles={job.sentStyles ?? []}/>
                  </details>
                ) : (
                  <p className="text-xs text-slate-600 dark:text-slate-300">Không lưu nội dung của tin cũ này.</p>
                ))}
                {job.state === "sent" && !job.admin && (
                  <Button variant="outline" disabled={busy}
                    onClick={() => act("preview-resend", { id: job.id })}>
                    Gửi lại
                  </Button>
                )}
                {job.state === "retry" && Date.parse(job.expires) > Date.now() && (
                  <Button variant="outline" onClick={() => act("retry", { id: job.id }, "Thử gửi lại tin này?")}>
                    Thử lại
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {resendPreview && (
        <SystemDialog title="Xem trước tin gửi lại" icon={<Send />}
          description={"Người nhận: " + name(links.find((link) => link.id === jobs.find((job) => job.id === resendPreview.id)?.link_id))}
          onClose={() => { if (!busy) setResendPreview(undefined); }}
          footer={<DialogActions
            secondary={<Button type="button" variant="outline" disabled={busy} autoFocus onClick={() => setResendPreview(undefined)}>Hủy</Button>}
            primary={<Button type="button" variant="brand" loading={busy} disabled={!canSend}
              onClick={() => act("resend", { id: resendPreview.id, batch: resendPreview.batch })}>Gửi tin</Button>}
          />}>
          <ZaloMessage text={resendPreview.text} styles={resendPreview.styles}/>
          {resendError && <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">{resendError}</p>}
        </SystemDialog>
      )}
    </div>
  );
}
