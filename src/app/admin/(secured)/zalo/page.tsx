"use client";

import { useEffect, useState } from "react";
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
const tabs = ["Tổng quan", "Liên kết", "Thông báo", "Gửi tin", "Lịch sử"];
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

export default function ZaloAdmin() {
  const [data, setData] = useState<Data>();
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
  async function refresh() {
    const r = await fetch(url, { cache: "no-store" });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    setData(result);
    setDraft(undefined);
  }
  useEffect(() => {
    void refresh().catch((e) => setMessage(e.message));
  }, []);
  async function act(action: string, body: Record<string, unknown> = {}, confirmText?: string) {
    if (busy || (confirmText && !window.confirm(confirmText))) return;
    setBusy(true);
    setMessage("");
    try {
      if (action !== "reload") {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...body }),
        });
        const result = await r.json();
        if (!r.ok) throw Error(result.error);
        if (action === "preview-reminder") {
          setPreviews(result.messages);
          setBatch(crypto.randomUUID());
          return;
        }
        if (["register", "check"].includes(action)) setConnection(result.message);
        else setMessage(result.message);
        if (action === "manual" || action === "reminder") {
          setBatch("");
          setIds([]);
          setText("");
          change(4);
        }
      }
      await refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Không kết nối được");
    } finally {
      setBusy(false);
    }
  }
  function change(i: number) {
    if (draft && tab === 2 && i !== 2 && !window.confirm("Bỏ thay đổi chưa lưu?")) return;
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
        {message ? <p role="alert">{message}</p> : <PanelLoading label="Đang tải Zalo Bot" />}
      </div>
    );
  const { links, jobs, counts } = data;
  const c = draft ?? data.c;
  const linked = links.filter((l) => l.state === "approved");
  const eligible = linked.filter((l) => !l.paused && !l.opted_out);
  const canSend = data.live && data.c.enabled;
  const match = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase());
  const people = links.filter(
    (l) => (!filter || l.state === filter) && match(name(l) + " " + l.display_name + " " + l.student_id),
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
  const control = (
    <div className="flex flex-wrap gap-2">
      <input
        className={field + " flex-1 basis-48"}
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
      <nav className="flex flex-wrap gap-2">
        {tabs.map((t, i) => (
          <Button
            key={t}
            variant={tab === i ? "brand" : "outline"}
            onClick={() => {
              change(i);
              setMessage("");
            }}
          >
            {t}
          </Button>
        ))}
      </nav>
      {message && (
        <p role="status" className="rounded-2xl bg-blue-50 p-4 dark:bg-blue-950">
          {message}
        </p>
      )}
      {!canSend && (
        <p className="rounded-2xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          Đang tắt gửi tin. {data.live ? "Kiểm tra cài đặt thông báo." : "Chế độ gửi thật chưa được cấu hình."}
        </p>
      )}
      {tab === 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Đã liên kết", linked.length],
              ["Chờ duyệt", links.filter((l) => l.state === "pending").length],
              ["Đã gửi", counts[0]],
              ["Thất bại", counts[1]],
            ].map(([k, v]) => (
              <div key={k} className={card}>
                <p>{k}</p>
                <strong className="text-2xl">{v}</strong>
              </div>
            ))}
          </div>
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
          <section className={card}>
            <h2 className="text-lg font-bold">Tự động hóa · Giờ Việt Nam</h2>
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
                        <label key={key} className="flex items-center gap-2 text-sm">
                          <input name={key} type="checkbox" defaultChecked={l.notifications?.[key] !== false} />
                          {label}{!data.c.settings[key] && " · Đang tắt toàn hệ thống"}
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
          <label className="flex gap-3 font-bold">
            <input
              type="checkbox"
              disabled={!data.live && !c.enabled}
              checked={c.enabled}
              onChange={(e) => setDraft({ ...c, enabled: e.target.checked })}
            />
            Cho phép gửi tin qua Zalo
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {Object.entries({ ...labels, empty: "Gửi tổng hợp khi đã hoàn thành hết" }).map(([k, v]) => (
              <label key={k} className="flex gap-3">
                <input
                  type="checkbox"
                  className="accent-[#0066cc]"
                  checked={Boolean(c.settings[k as keyof Settings])}
                  onChange={(e) => update({ [k]: e.target.checked })}
                />
                {v}
              </label>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              Ngân sách lượt gửi mỗi tháng
              <input
                className={field}
                type="number"
                min="0"
                value={c.budget}
                onChange={(e) => setDraft({ ...c, budget: Number(e.target.value) })}
              />
            </label>
            <label>
              Giờ tổng hợp
              <input
                className={field}
                type="time"
                value={c.settings.dailyAt}
                onChange={(e) => update({ dailyAt: e.target.value })}
              />
            </label>
            <label>
              Ngày gửi lịch tuần
              <select
                className={field}
                value={c.settings.weeklyDay}
                onChange={(e) => update({ weeklyDay: Number(e.target.value) })}
              >
                {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <option key={i} value={i}>
                    {i === 7 ? "Chủ nhật" : "Thứ " + (i + 1)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Giờ gửi lịch tuần
              <input
                className={field}
                type="time"
                value={c.settings.weeklyAt}
                onChange={(e) => update({ weeklyAt: e.target.value })}
              />
            </label>
            <label>
              Nhắc trước hạn (giờ, ví dụ 24,6)
              <input
                className={field}
                value={c.settings.hours}
                onChange={(e) => update({ hours: e.target.value })}
              />
            </label>
            <label>
              Nhắc trước buổi học (phút)
              <input
                className={field}
                type="number"
                value={c.settings.minutes}
                onChange={(e) => update({ minutes: Number(e.target.value) })}
              />
            </label>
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
              value={text} onChange={(e) => { setText(e.target.value); setBatch(""); }} />
          )}
          {!batch ? (
            <Button variant="brand" loading={busy}
              disabled={!selected.length || (!template && !text.trim())}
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
              <Button variant="brand"
                disabled={busy || !canSend || (!!template && !previews.some((p) => p.text))}
                onClick={() => {
                  const recipients = template ? previews.filter((p) => p.text).map((p) => p.id) : ids;
                  return act(template ? "reminder" : "manual",
                    { ids: recipients, template, text, batch, confirm: true },
                    "Gửi cho " + recipients.length + " học sinh đã chọn?");
                }}>
                Xác nhận gửi
              </Button>
            </>
          )}
        </section>
      )}
      {tab === 4 && (
        <section className={card}>
          {control}
          <p>500 tin gần nhất · Nhấn Làm mới để xem kết quả.</p>
          {recipient && (
            <Button variant="outline" onClick={() => setRecipient("")}>
              Xem mọi học sinh
            </Button>
          )}
          {!history.length && <p>Chưa có tin nhắn phù hợp.</p>}
          {history.map((j) => (
            <div key={j.id} className="border-t border-black/10 py-2 dark:border-white/10">
              <strong>
                {name(links.find((l) => l.id === j.link_id))} · {kinds[j.kind]}
              </strong>
              <p>
                {date(j.updated_at)} · {status[j.state]} {j.reason}
              </p>
              {j.state === "retry" && Date.parse(j.expires) > Date.now() && (
                <Button variant="outline" onClick={() => act("retry", { id: j.id }, "Thử gửi lại tin này?")}>
                  Thử lại
                </Button>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
