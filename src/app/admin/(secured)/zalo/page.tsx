"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { Activity, ArrowUpRight, Bell, CircleAlert, History, LayoutDashboard, Link2, Send, Settings2 } from "lucide-react";
import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { Button } from "@/components/ui/Button";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { labels, reminderLabels, type NotificationPreferences, type Reminder, type Settings } from "@/lib/zalo/logic";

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
  sentText: string | null;
};
type Data = {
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
const kinds: Record<string, string> = {
  ...labels,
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
  "space-y-4 rounded-[2rem] border border-black/5 bg-white/80 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80 sm:p-6";
const field =
  "block min-h-11 w-full min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-black";
const date = (v: string) =>
  v ? new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "Chưa ghi nhận";
const name = (l?: LinkRow) => l?.student_profiles?.full_name || "Khách";
const url = "/api/admin/zalo";

function ZaloActionDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="zalo-action-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-[2rem] border border-white/80 bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-[#1d1d1f] dark:text-slate-100 sm:p-6">
      <h2 id="zalo-action-title" className="mb-4 text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </dialog>
  );
}

export default function ZaloAdmin() {
  const [data, setData] = useState<Data>();
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const actionInProgress = useRef(false);
  const { addToast } = useToast();
  const [loadFailed, setLoadFailed] = useState(false);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [template, setTemplate] = useState<Reminder | "">("");
  const [previews, setPreviews] = useState<{ id: string; text: string | null }[]>([]);
  const [batch, setBatch] = useState("");
  const [recipient, setRecipient] = useState("");
  const [draft, setDraft] = useState<Data["c"]>();
  const [connection, setConnection] = useState("");
  const [confirmation, setConfirmation] = useState<{ text: string; proceed: () => void }>();
  const [resendError, setResendError] = useState("");
  const [resendPreview, setResendPreview] = useState<{ id: string; text: string; batch: string }>();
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
    if (confirmText) {
      setConfirmation({ text: confirmText, proceed: () => { void act(action, body); } });
      return;
    }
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
          setResendPreview({ id: String(body.id), text: result.text, batch: crypto.randomUUID() });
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
          setTemplate("");
          setPreviews([]);
          change(4);
        }
      }
      await refresh();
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
  function change(i: number) {
    if (draft && tab === 2 && i !== 2) {
      setConfirmation({ text: "Bỏ thay đổi thông báo chưa lưu?", proceed: () => switchTab(i) });
      return;
    }
    switchTab(i);
  }
  function switchTab(i: number) {
    if (i !== 2) setDraft(undefined);
    setTab(i);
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
      match(name(links.find((l) => l.id === j.link_id)) + " " + kinds[j.kind]),
  );
  const next = c.last_run ? new Date(Math.ceil((Date.parse(c.last_run) + 1) / 300000) * 300000).toISOString() : "";
  const update = (settings: Partial<Settings>) => setDraft({ ...c, settings: { ...c.settings, ...settings } });
  const selected = eligible.filter((l) => ids.includes(l.id));
  const notificationToggle = (key: keyof NotificationPreferences) => (
    <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-white px-3 py-3 dark:bg-black/30">
      <input type="checkbox" className="size-4 accent-[#0066cc]" checked={c.settings[key]}
        onChange={(e) => update({ [key]: e.target.checked })} />
      {key === "empty" ? "Gửi tổng hợp khi đã hoàn thành hết" : labels[key]}
    </label>
  );
  const historyStatusColor: Record<string, string> = {
    sent: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
    failed: "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
    retry: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
    queued: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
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
              className={"flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-[1.1rem] px-1 text-xs font-medium transition-colors sm:gap-2 sm:px-4 sm:text-sm " +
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
                <h2 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">Điều phối tin nhắn</h2>
                <p className="mt-1 text-slate-600 dark:text-slate-300">Theo dõi lượt gửi và xử lý yêu cầu liên kết.</p>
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
                  onClick={() => { change(target); setFilter(nextFilter); }}>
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
          <section className={card}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Tự động hóa · Giờ Việt Nam</h2>
              <Button variant="outline" onClick={() => { change(4); setFilter("queued"); }}>Xem hàng đợi</Button>
            </div>
            <p>Lần chạy thành công gần nhất · {date(c.last_run)}</p>
            <p>
              {!next
                ? "Chưa ghi nhận lịch chạy"
                : Date.parse(next) < Date.now() - 300000
                  ? "Tác vụ trễ, kiểm tra Supabase Cron"
                  : "Dự kiến theo chu kỳ 5 phút · " + date(next)}
            </p>
            {c.last_error && <p>{c.last_error}</p>}
            <p>
              Ngân sách nội bộ · {c.used}/{c.budget} lượt đã giữ {c.period?.slice(0, 7)} · {counts[2]} tin chưa rõ
              kết quả
            </p>
            {Date.parse(c.blocked_until) > Date.now() && <p>Hết hạn mức · Dừng đến {date(c.blocked_until)}</p>}
          </section>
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
                          <input name={key} type="checkbox" defaultChecked={l.notifications?.[key] !== false} />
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
              <div className="grid items-center gap-3 sm:grid-cols-3">
              <label className="flex items-center gap-3 font-medium">
                <input type="checkbox" className="size-4 accent-[#0066cc]"
                  disabled={!data.live && !c.enabled} checked={c.enabled}
                  onChange={(e) => setDraft({ ...c, enabled: e.target.checked })} />
                Cho phép bot gửi tin
              </label>
              <label className="block space-y-1">Hạn mức gửi mỗi tháng
                <input className={field} type="number" min="0" value={c.budget}
                  onChange={(e) => setDraft({ ...c, budget: Number(e.target.value) })} />
              </label>
              <p className="text-slate-600 dark:text-slate-300 sm:text-right">Đã giữ {data.c.used}/{data.c.budget} lượt trong tháng.</p>
              </div>
            </fieldset>
            <fieldset className="min-w-0 space-y-3 rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
              <legend className="px-2 font-semibold">Bài tập</legend>
              {notificationToggle("new")}
              {notificationToggle("daily")}
              <label className="block space-y-1">Giờ gửi tổng hợp
                <input className={field} type="time" value={c.settings.dailyAt}
                  onChange={(e) => update({ dailyAt: e.target.value })} />
              </label>
              {notificationToggle("empty")}
              {notificationToggle("deadline")}
              <label className="block space-y-1">Số giờ nhắc trước hạn nộp
                <input className={field} value={c.settings.hours} placeholder="24,6"
                  onChange={(e) => update({ hours: e.target.value })} />
                <span className="text-xs text-slate-600 dark:text-slate-300">Ví dụ 24,6,1 để nhắc trước 24 giờ, 6 giờ và 1 giờ. Bot kiểm tra mỗi 5 phút.</span>
              </label>
              {notificationToggle("overdue")}
              {notificationToggle("extension")}
            </fieldset>
            <fieldset className="min-w-0 space-y-3 rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
              <legend className="px-2 font-semibold">Lịch học</legend>
              {notificationToggle("weekly")}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">Ngày gửi bản tin tuần
                  <select className={field} value={c.settings.weeklyDay}
                    onChange={(e) => update({ weeklyDay: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                      <option key={day} value={day}>{day === 7 ? "Chủ nhật" : "Thứ " + (day + 1)}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">Giờ gửi bản tin tuần
                  <input className={field} type="time" value={c.settings.weeklyAt}
                    onChange={(e) => update({ weeklyAt: e.target.value })} />
                </label>
              </div>
              {notificationToggle("changes")}
              {notificationToggle("lessonTomorrow")}
              {notificationToggle("lesson")}
              <label className="block space-y-1">Số phút nhắc trước buổi học
                <input className={field} type="number" min="1" max="1440" value={c.settings.minutes}
                  onChange={(e) => update({ minutes: Number(e.target.value) })} />
              </label>
            </fieldset>
            <fieldset className="min-w-0 space-y-3 rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5 lg:col-span-2">
              <legend className="px-2 font-semibold">Kết quả học tập</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  {notificationToggle("results")}
                  <p className="px-3 text-xs text-slate-600 dark:text-slate-300">Gửi khi điểm của bài được công bố.</p>
                </div>
                <div className="space-y-2">
                  {notificationToggle("progress")}
                  <p className="px-3 text-xs text-slate-600 dark:text-slate-300">
                    Gửi số bài đã hoàn thành và còn có thể làm theo ngày giờ gửi bản tin tuần.
                  </p>
                </div>
              </div>
            </fieldset>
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
            <span>Loại tin nhắn</span>
            <select className={field} value={template} disabled={busy}
              onChange={(e) => { setTemplate(e.target.value as Reminder | ""); setBatch(""); }}>
              <option value="">Soạn tin nhắn</option>
              {Object.entries(reminderLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {!template && (
            <textarea className={field} rows={4} placeholder="Soạn nội dung" maxLength={2000}
              value={text} disabled={busy} onChange={(e) => { setText(e.target.value); setBatch(""); }} />
          )}
          {!batch ? (
            <Button variant="brand" loading={busy}
              disabled={busy || !selected.length || (!template && !text.trim())}
              onClick={() => template ? act("preview-reminder", { ids, template }) : setBatch(crypto.randomUUID())}>
              Xem trước · {selected.length} người
            </Button>
          ) : (
            <>
              {template ? previews.map((preview) => (
                <div key={preview.id} className="rounded-2xl bg-blue-50 p-4 dark:bg-blue-950">
                  <p className="font-medium">{name(links.find((l) => l.id === preview.id))}</p>
                  <p className="whitespace-pre-wrap break-words">{preview.text ?? "Không có nội dung cần nhắc"}</p>
                </div>
              )) : (
                <>
                  <p>{selected.map((l) => name(l) + " · " + l.student_id.slice(0, 6)).join(", ")}</p>
                  <p className="whitespace-pre-wrap break-words rounded-2xl bg-blue-50 p-4 dark:bg-blue-950">{text}</p>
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
                    ids: recipients, template, text, batch, confirm: true,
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
      {tab === 4 && (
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
                    <p className="break-words font-semibold">{name(links.find((link) => link.id === job.link_id))}</p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      {kinds[job.kind] ?? job.kind} · {date(job.updated_at)}
                    </p>
                  </div>
                  <span className={"rounded-full px-2.5 py-1 text-xs font-medium " +
                    (historyStatusColor[job.state] ?? "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200")}>
                    {status[job.state]}
                  </span>
                </div>
                {job.reason && <p className="text-sm text-slate-600 dark:text-slate-300">{job.reason}</p>}
                {job.state === "sent" && (job.sentText ? (
                  <details className="rounded-2xl bg-slate-50 px-3 py-2.5 dark:bg-black/25">
                    <summary className="cursor-pointer font-medium text-[#0066cc] dark:text-blue-300">Nội dung đã gửi</summary>
                    <p className="mt-3 whitespace-pre-wrap break-words leading-relaxed">{job.sentText}</p>
                  </details>
                ) : (
                  <p className="text-xs text-slate-600 dark:text-slate-300">Không lưu nội dung của tin cũ này.</p>
                ))}
                {job.state === "sent" && (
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
      {confirmation && (
        <ZaloActionDialog title="Xác nhận thao tác" onClose={() => setConfirmation(undefined)}>
          <p className="text-sm text-slate-600 dark:text-slate-300">{confirmation.text}</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="outline" autoFocus onClick={() => setConfirmation(undefined)}>Hủy</Button>
            <Button variant="brand" onClick={() => {
              setConfirmation(undefined);
              confirmation.proceed();
            }}>Xác nhận</Button>
          </div>
        </ZaloActionDialog>
      )}
      {resendPreview && (
        <ZaloActionDialog title="Xem trước tin gửi lại" onClose={() => { if (!busy) setResendPreview(undefined); }}>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
            Người nhận: {name(links.find((link) => link.id === jobs.find((job) => job.id === resendPreview.id)?.link_id))}
          </p>
          <p className="whitespace-pre-wrap break-words rounded-2xl bg-blue-50 p-4 text-sm dark:bg-blue-950">
            {resendPreview.text}
          </p>
          {resendError && <p role="alert" className="mt-3 text-sm text-rose-700 dark:text-rose-300">{resendError}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setResendPreview(undefined)}>Hủy</Button>
            <Button variant="brand" loading={busy} disabled={!canSend}
              onClick={() => act("resend", { id: resendPreview.id, batch: resendPreview.batch })}>Gửi tin</Button>
          </div>
        </ZaloActionDialog>
      )}
    </div>
  );
}
