"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Send,
  LoaderCircle,
  Bot,
  Search,
  MessagesSquare,
  RefreshCw,
  CheckCheck,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabaseClient";
import { useToast } from "@/components/ui/Toast";
import { ZaloMessage } from "./ZaloMessage";
import type { Run } from "@/lib/zalo/styles";

type Thread = {
  chat_id: string;
  at_time: string;
  incoming: boolean;
  preview: string;
  display_name: string;
  student_name: string | null;
  link_id: string | null;
  is_admin: boolean;
};
type Message = {
  id: string;
  at_time: string;
  incoming: boolean;
  body: string;
  state?: string;
  styles: Run[];
};
const time = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const day = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const stamp = (date: string) => day.format(new Date(date));
const title = (person: Thread) => person.student_name || person.display_name;
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d");
const muted = "text-xs text-slate-500 dark:text-slate-400";
const action =
  "rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#0066cc] shadow-sm dark:bg-slate-800 dark:text-blue-300";

function useChat<T>(chat?: string) {
  return useInfiniteQuery({
    queryKey: ["zalo-chat", chat ?? null],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ offset: String(pageParam) });
      if (chat) params.set("chat", chat);
      const response = await fetch("/api/admin/zalo/chat?" + params, {
        cache: "no-store",
        signal,
      });
      const page = await response.json();
      if (!response.ok) throw Error(page.error || "Không tải được tin nhắn.");
      return page as {
        items: T[];
        more: boolean;
        topic?: string;
        pending?: Message[];
      };
    },
    getNextPageParam: (page, _, offset) =>
      page.more ? offset + page.items.length : undefined,
    retry: false,
    refetchInterval: 15000,
    gcTime: 0,
  });
}
function Avatar({ person }: { person: Thread }) {
  const letters = title(person)
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => word[0])
    .join("");
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-100 to-cyan-100 text-sm font-bold text-blue-800 dark:from-blue-900 dark:to-sky-900 dark:text-blue-100">
      {letters.toUpperCase() || "Z"}
    </span>
  );
}

const delivery: Record<string, string> = {
  queued: "Chờ gửi",
  sending: "Đang gửi",
  retry: "Chờ thử lại",
  failed: "Gửi thất bại",
  skipped: "Đã bỏ qua",
  unknown: "Chưa rõ kết quả",
};
type Draft = { text: string; batch: string; busy: boolean };
type Composer = {
  draft?: Draft;
  update: (value?: Draft) => void;
  blocked: string;
};

function useLiveChat(topic?: string) {
  const client = useQueryClient();
  const [online, setOnline] = useState(false);
  useEffect(() => {
    if (!topic) return;
    const supabase = createSupabaseBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let active = true;
    const refresh = () => {
      if (!active || timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        void client.invalidateQueries({ queryKey: ["zalo-chat"] });
      }, 180);
    };
    const channel = supabase
      .channel(topic)
      .on("broadcast", { event: "changed" }, refresh)
      .subscribe((status) => {
        if (!active) return;
        setOnline(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") refresh();
      });
    return () => {
      active = false;
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [topic, client]);
  return online;
}

function Conversation({
  person,
  back,
  draft,
  update,
  blocked,
  online,
}: { person: Thread; back: () => void; online: boolean } & Composer) {
  const client = useQueryClient();
  const { addToast } = useToast();
  const field = useRef<HTMLTextAreaElement>(null);
  const sending = useRef(false);
  const text = draft?.text ?? "";
  useLayoutEffect(() => {
    if (!field.current) return;
    field.current.style.height = "auto";
    field.current.style.height =
      Math.min(field.current.scrollHeight, 120) + "px";
  }, [text]);
  async function send() {
    if (!draft || draft.busy || sending.current || blocked || !text.trim())
      return;
    sending.current = true;
    update({ ...draft, busy: true });
    try {
      const response = await fetch("/api/admin/zalo/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat: person.chat_id,
          linkId: person.link_id,
          admin: person.is_admin,
          text,
          batch: draft.batch,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      update();
      bottom.current = true;
      void client.invalidateQueries({ queryKey: ["zalo-chat"] });
    } catch (error) {
      update({ ...draft, busy: false });
      addToast({
        variant: "error",
        title: "Chưa gửi được cho " + title(person),
        description:
          error instanceof Error ? error.message : "Vui lòng thử lại.",
      });
    } finally {
      sending.current = false;
    }
  }
  const query = useChat<Message>(person.chat_id);
  const history = Array.from(
    new Map(
      query.data?.pages.flatMap((page) =>
        page.items.map((m) => [m.id, m] as const),
      ),
    ).values(),
  ).reverse();
  const pending = (query.data?.pages[0]?.pending ?? []).filter(
    (item) => !history.some((m) => m.id === item.id),
  );
  const messages = [...history, ...pending].sort(
    (a, b) => Date.parse(a.at_time) - Date.parse(b.at_time),
  );
  const panel = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);
  const anchor = useRef(0);
  const first = messages[0]?.id,
    last = messages.at(-1)?.id;
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (anchor.current) {
      el.scrollTop = el.scrollHeight - anchor.current;
      anchor.current = 0;
    } else if (bottom.current) el.scrollTop = el.scrollHeight;
  }, [first, last]);
  return (
    <section
      className="flex h-full min-w-0 flex-col bg-[#eef3f9] dark:bg-black/40"
      aria-label="Nội dung hội thoại"
    >
      <header className="flex items-center gap-3 border-b border-black/5 bg-white/90 px-3 py-3 backdrop-blur-xl sm:px-5 dark:border-white/10 dark:bg-[#1d1d1f]">
        <button
          aria-label="Quay lại danh sách"
          className="p-2 text-[#0066cc] md:hidden dark:text-blue-300"
          onClick={back}
        >
          <ArrowLeft size={20} />
        </button>
        <Avatar person={person} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{title(person)}</h3>
          <p className={"truncate " + muted}>
            {person.is_admin
              ? "Quản trị viên"
              : person.student_name &&
                  person.student_name !== person.display_name
                ? "Zalo · " + person.display_name
                : "Tài khoản Zalo"}
            {online && (
              <span
                className="ml-2 inline-block size-2 rounded-full bg-emerald-500"
                title="Đang cập nhật trực tiếp"
              />
            )}
          </p>
        </div>
        <button
          className="rounded-full p-2 hover:bg-blue-50 dark:hover:bg-white/10"
          aria-label="Cập nhật tin nhắn"
          onClick={() => query.refetch()}
        >
          <RefreshCw
            className={query.isFetching ? "animate-spin" : ""}
            size={16}
          />
        </button>
      </header>
      <div
        ref={panel}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4 [overflow-anchor:none] sm:px-6"
        onScroll={(e) => {
          const el = e.currentTarget;
          bottom.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 64;
        }}
      >
        {query.isPending && <p className="text-center">Đang tải tin nhắn…</p>}
        {query.error && <p role="alert">{query.error.message}</p>}
        {query.hasNextPage && (
          <div className="text-center">
            <button
              disabled={query.isFetching}
              className={action}
              onClick={() => {
                const el = panel.current!;
                anchor.current = el.scrollHeight - el.scrollTop;
                void query.fetchNextPage();
              }}
            >
              Xem tin cũ hơn
            </button>
          </div>
        )}
        {!query.isPending && !query.error && !messages.length && (
          <p className="text-center">Chưa có tin nhắn trong 30 ngày qua.</p>
        )}
        {messages.map((m, index) => (
          <div key={m.id}>
            {(!index ||
              stamp(m.at_time) !== stamp(messages[index - 1].at_time)) && (
              <div className="mb-4 text-center">
                <span className="rounded-full bg-slate-200/80 px-3 py-1 text-xs text-slate-600 dark:bg-white/10 dark:text-slate-300">
                  {stamp(m.at_time)}
                </span>
              </div>
            )}
            <div
              className={
                "flex " + (m.incoming ? "justify-start" : "justify-end")
              }
            >
              <div
                className={
                  "max-w-[90%] rounded-[1.25rem] px-3.5 py-2.5 shadow-sm sm:max-w-[80%] " +
                  (m.incoming
                    ? "rounded-tl-md bg-white dark:bg-[#262629]"
                    : "rounded-tr-md bg-[#dceeff] dark:bg-[#153456]")
                }
              >
                <div
                  className={
                    "mb-1 flex items-center gap-1 text-xs font-semibold " +
                    (m.incoming
                      ? "text-slate-600 dark:text-slate-300"
                      : "text-[#0056ad] dark:text-blue-200")
                  }
                >
                  {!m.incoming && <Bot size={14} />}
                  <span className="truncate">
                    {m.incoming ? person.display_name : "DBAQ Bot"}
                  </span>
                </div>
                <div className="whitespace-pre-wrap text-[15px] leading-relaxed [overflow-wrap:anywhere]">
                  <ZaloMessage inline text={m.body} styles={m.styles ?? []} />
                </div>
                <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                  {time.format(new Date(m.at_time))}
                  {m.state ? (
                    <span
                      className={
                        ["failed", "unknown", "skipped"].includes(m.state)
                          ? "text-rose-600 dark:text-rose-300"
                          : ""
                      }
                    >
                      {delivery[m.state]}
                    </span>
                  ) : (
                    !m.incoming && <CheckCheck size={14} aria-label="Đã gửi" />
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <form
        className="shrink-0 border-t border-black/5 bg-white/95 px-3 py-3 dark:border-white/10 dark:bg-[#1d1d1f]"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {blocked ? (
          <p className="px-2 py-1 text-sm text-slate-600 dark:text-slate-300">
            {blocked}
          </p>
        ) : (
          <>
            {!person.link_id && !person.is_admin && (
              <p className={"mb-2 px-2 " + muted}>
                Chưa liên kết học sinh. Tránh gửi thông tin cá nhân.
              </p>
            )}
            <div className="flex items-end gap-2">
              <textarea
                rows={1}
                ref={field}
                maxLength={2000}
                readOnly={draft?.busy}
                className="min-h-11 min-w-0 flex-1 resize-none rounded-[1.35rem] bg-slate-100 px-4 py-2.5 text-base leading-6 outline-none focus:ring-2 focus:ring-[#0066cc]/40 sm:text-sm sm:leading-6 dark:bg-white/10"
                aria-label="Soạn tin nhắn"
                placeholder={"Nhắn cho " + title(person) + "…"}
                value={text}
                onChange={(e) =>
                  update({
                    text: e.target.value,
                    batch: crypto.randomUUID(),
                    busy: false,
                  })
                }
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    window.matchMedia("(pointer:fine)").matches
                  ) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button
                type="submit"
                aria-label="Gửi tin nhắn"
                disabled={!text.trim() || draft?.busy}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-[#0066cc] text-white transition active:scale-95 disabled:opacity-40"
              >
                {draft?.busy ? (
                  <LoaderCircle size={18} className="animate-spin" />
                ) : (
                  <Send size={19} />
                )}
              </button>
            </div>
            {text.length >= 1800 && (
              <p className={"mt-1 text-right " + muted}>{text.length}/2000</p>
            )}
          </>
        )}
      </form>
    </section>
  );
}

export function ZaloChat({
  recipient,
  canSend,
  eligible,
  pending,
}: {
  recipient: string;
  canSend: boolean;
  eligible: string[];
  pending: string[];
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft | undefined>>({});
  const query = useChat<Thread>();
  const online = useLiveChat(query.data?.pages[0]?.topic);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string>();
  const [open, setOpen] = useState(Boolean(recipient));
  const threads = Array.from(
    new Map(
      query.data?.pages.flatMap((p) =>
        p.items.map((t) => [t.chat_id, t] as const),
      ),
    ).values(),
  );
  const list = threads.filter((t) =>
    fold(title(t) + " " + t.display_name).includes(fold(search.trim())),
  );
  const current = selected
    ? threads.find((t) => t.chat_id === selected)
    : recipient
      ? threads.find((t) => t.link_id === recipient)
      : list[0];
  const show = Boolean(open && current);
  const { hasNextPage, isFetching, error, fetchNextPage } = query;
  useEffect(() => {
    if (!selected && current) setSelected(current.chat_id);
  }, [current, selected]);
  useEffect(() => {
    if (
      (search || (recipient && !current)) &&
      hasNextPage &&
      !isFetching &&
      !error
    ) {
      void fetchNextPage();
    }
  }, [
    search,
    recipient,
    current,
    hasNextPage,
    isFetching,
    error,
    fetchNextPage,
  ]);
  return (
    <div className="grid h-[min(72dvh,760px)] min-h-[390px] min-w-0 grid-cols-1 overflow-hidden rounded-[2rem] border border-slate-200/80 bg-white/80 shadow-sm backdrop-blur-xl md:grid-cols-[minmax(260px,32%)_minmax(0,1fr)] dark:border-white/10 dark:bg-[#1d1d1f]/80">
      <aside
        className={
          (show ? "hidden " : "flex ") +
          "min-h-0 min-w-0 flex-col border-slate-200 md:flex md:border-r dark:border-white/10"
        }
      >
        <div className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Hội thoại</h2>
            <button
              aria-label="Cập nhật hội thoại"
              className="p-2"
              onClick={() => query.refetch()}
            >
              <RefreshCw
                size={16}
                className={query.isFetching ? "animate-spin" : ""}
              />
            </button>
          </div>
          <label className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-2.5 dark:bg-white/10">
            <Search size={16} />
            <input
              aria-label="Tìm hội thoại"
              className="min-w-0 flex-1 bg-transparent outline-none"
              placeholder="Tìm học sinh hoặc tên Zalo"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          {query.error && (
            <p role="alert" className="p-3">
              {query.error.message}
            </p>
          )}
          {query.isPending ? (
            <p className="p-3">Đang tải hội thoại…</p>
          ) : (
            !query.error &&
            (!list.length || (!current && recipient)) && (
              <p className="p-3">Không tìm thấy hội thoại trong 30 ngày qua.</p>
            )
          )}
          {list.map((t) => (
            <button
              key={t.chat_id}
              type="button"
              aria-pressed={current?.chat_id === t.chat_id}
              onClick={() => {
                setSelected(t.chat_id);
                setOpen(true);
              }}
              className={
                "flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors " +
                (current?.chat_id === t.chat_id
                  ? "bg-blue-50 dark:bg-blue-500/20"
                  : "hover:bg-slate-100 dark:hover:bg-white/5")
              }
            >
              <Avatar person={t} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <strong className="truncate">{title(t)}</strong>
                  <span className={"shrink-0 " + muted}>
                    {stamp(t.at_time) === stamp(new Date().toISOString())
                      ? time.format(new Date(t.at_time))
                      : stamp(t.at_time).slice(0, 5)}
                  </span>
                </span>
                <span className={"mt-1 block truncate " + muted}>
                  {!t.incoming && "Bot: "}
                  {t.preview}
                </span>
              </span>
            </button>
          ))}
          {query.hasNextPage && (
            <button
              className={action}
              disabled={query.isFetching}
              onClick={() => query.fetchNextPage()}
            >
              Xem thêm hội thoại
            </button>
          )}
        </div>
      </aside>
      <div
        className={(show ? "block " : "hidden ") + "min-h-0 min-w-0 md:block"}
      >
        {current ? (
          <Conversation
            key={current.chat_id + String(show)}
            person={current}
            online={online}
            draft={drafts[current.chat_id]}
            update={(value) =>
              setDrafts((old) => ({ ...old, [current.chat_id]: value }))
            }
            blocked={
              !canSend
                ? "Đang tắt gửi tin qua Zalo."
                : !current.is_admin &&
                    current.link_id &&
                    !eligible.includes(current.link_id) &&
                    !pending.includes(current.link_id)
                  ? "Liên kết không còn hiệu lực hoặc tài khoản đang tạm dừng nhận tin."
                  : ""
            }
            back={() => setOpen(false)}
          />
        ) : (
          <div className="grid h-full place-content-center justify-items-center gap-3 bg-slate-50 text-slate-500 dark:bg-black/20">
            <MessagesSquare size={36} />
            Chọn một hội thoại để xem
          </div>
        )}
      </div>
    </div>
  );
}
