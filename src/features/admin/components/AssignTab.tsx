"use client";

import { useConfirmation } from "@/components/ui/Confirmation";
import { useCallback, useEffect, useState } from "react";
import { Search, Users } from "lucide-react";
import { AdminCardHeader } from "./AdminCardHeader";
import { Button } from "@/components/ui/Button";
import { LocalTabLink } from "@/components/ui/LocalTabLink";
import { PanelLoading } from "@/components/ui/PanelLoading";

interface Student {
  id: string;
  full_name: string;
  isAssigned: boolean;
}

export function AssignTab({ assignmentId, hidden, onDirtyChange }: {
  assignmentId: string;
  hidden: boolean;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const askConfirmation = useConfirmation();
  const endpoint = `/api/admin/assignments/${assignmentId}/assign`;
  const [students, setStudents] = useState<Student[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [assignedOnly, setAssignedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async (signal?: AbortSignal, draft?: { additions: string[]; removals: string[] }) => {
    setLoading(true);
    setLoadFailed(false);
    setNotice(null);
    try {
      const response = await fetch(endpoint, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load assignment recipients");
      const payload: { students: Student[]; assignedIds: string[] } = await response.json();
      if (signal?.aborted) return;
      setStudents(payload.students);
      setSaved(payload.assignedIds);
      if (draft) {
        const removed = new Set(draft.removals);
        const eligible = new Set(payload.students.map((student) => student.id));
        const next = new Set(payload.assignedIds.filter((id) => !removed.has(id)));
        for (const id of draft.additions) {
          if (eligible.has(id)) next.add(id);
        }
        const dropped = draft.additions.filter((id) => !eligible.has(id)).length;
        const changed = next.size !== payload.assignedIds.length || payload.assignedIds.some((id) => !next.has(id));
        setSelected([...next]);
        const result = changed ? "Kiểm tra lựa chọn rồi bấm Lưu giao bài." : "Danh sách đã cập nhật. Không còn thay đổi cần lưu.";
        setNotice({ text: dropped ? `${dropped} học sinh đã rời danh sách. ${result}` : result });
      } else {
        setSelected(payload.assignedIds);
      }
      setNeedsReview(false);
    } catch (error) {
      if (!signal?.aborted) {
        console.error(error);
        if (draft) {
          setNotice({ text: "Không tải được danh sách mới. Lựa chọn của bạn vẫn được giữ. Hãy thử tải lại.", error: true });
        } else {
          setLoadFailed(true);
        }
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const chosen = new Set(selected);
  const previouslyAssigned = new Set(saved);
  const additions = selected.filter((id) => !previouslyAssigned.has(id));
  const removals = saved.filter((id) => !chosen.has(id));
  const dirty = additions.length > 0 || removals.length > 0;
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const visible = students.filter((student) =>
    student.full_name.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")) &&
    (!assignedOnly || chosen.has(student.id)));
  const allVisible = visible.length > 0 && visible.every((student) => chosen.has(student.id));

  function toggleVisible() {
    const next = new Set(selected);
    for (const student of visible) {
      if (allVisible) next.delete(student.id);
      else next.add(student.id);
    }
    setSelected([...next]);
  }

  async function save() {
    if (!dirty || saving || loading || loadFailed || needsReview) return;
    if (!selected.length && !(await askConfirmation("Gỡ bài tập khỏi toàn bộ học sinh đã được giao?"))) return;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignedIds: selected, expectedIds: saved }),
      });
      if (response.status === 409) {
        setNeedsReview(true);
        setNotice({ text: "Danh sách giao bài trên hệ thống đã thay đổi. Tải danh sách mới để đối chiếu với lựa chọn của bạn.", error: true });
        return;
      }
      if (!response.ok) {
        const data = await response.json();
        setNotice({ text: data.error || "Không thể lưu danh sách giao bài.", error: true });
        return;
      }
      setSaved(selected);
      setNotice({ text: "Đã lưu danh sách giao bài." });
    } catch (error) {
      console.error(error);
      setNotice({ text: "Mất kết nối khi lưu. Thử lại hoặc tải lại danh sách để kiểm tra.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#1d1d1f]" aria-label="Giao bài">
      <AdminCardHeader title="Danh sách nhận bài" icon={<Users />} divided className="px-4 pt-4 sm:px-6"
        description={hidden && <p className="text-amber-800 dark:text-amber-300">Bài đang ẩn. Bật hiển thị sau khi đã chọn và lưu danh sách nhận bài.</p>} />
      <div className="space-y-3 p-4 sm:px-6">
      {loading ? <PanelLoading label="Đang tải học sinh…" /> : loadFailed ? (
        <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">Không tải được danh sách học sinh. Hãy bấm Tải lại.</p>
      ) : (
        <>
          <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <label className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
              <input type="search" aria-label="Tìm học sinh để giao bài" placeholder="Tìm theo tên học sinh" value={search} onChange={(event) => setSearch(event.target.value)}
                className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-transparent pl-9 pr-3 text-sm dark:border-white/10" />
            </label>
            <div role="group" aria-label="Lọc danh sách nhận bài" className="grid grid-cols-2 rounded-full bg-slate-100 p-1 dark:bg-white/10">
              {([[false, "Tất cả"], [true, "Đã chọn"]] as const).map(([value, label]) => (
                <button key={label} type="button" aria-pressed={assignedOnly === value} onClick={() => setAssignedOnly(value)}
                  className={`min-h-9 rounded-full px-3 text-sm font-medium ${assignedOnly === value ? "bg-white text-[#0066cc] shadow-sm dark:bg-[#29292c] dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" size="sm" disabled={saving || !visible.length} onClick={toggleVisible}>
              {allVisible ? "Bỏ chọn kết quả đang xem" : "Chọn kết quả đang xem"}
            </Button>
            <span className="text-xs text-slate-600 dark:text-slate-400">{visible.length} kết quả</span>
          </div>
          {visible.length ? (
            <ul className="max-h-[45vh] divide-y divide-slate-200 overflow-y-auto rounded-2xl border border-slate-200 dark:divide-white/10 dark:border-white/10">
              {visible.map((student) => (
                <li key={student.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-blue-50 dark:hover:bg-white/5">
                    <input type="checkbox" className="size-4 accent-[#0066cc]" checked={chosen.has(student.id)} disabled={saving}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setSelected((current) => checked ? [...current, student.id] : current.filter((id) => id !== student.id));
                      }} />
                    <span className="min-w-0 flex-1 break-words">{student.full_name}</span>
                    {previouslyAssigned.has(student.id) && <span className="text-xs text-slate-500 dark:text-slate-400">Đã giao</span>}
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-600 dark:text-slate-400">{students.length ? "Không có học sinh phù hợp." : "Chưa có học sinh trong hệ thống."}</p>}
        </>
      )}
      </div>
      <div className="space-y-2 rounded-b-[2rem] border-t border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-white/10 dark:bg-white/[0.04] sm:px-6">
        {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-rose-700 dark:text-rose-300" : "text-sm text-emerald-700 dark:text-emerald-300"}>{notice.text}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div aria-live="polite" className="text-sm text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-slate-900 dark:text-white">{selected.length} học sinh đã chọn</span>
            {dirty && <span className="block text-xs">{additions.length} thêm · {removals.length} gỡ · Chưa lưu</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant={needsReview ? "brand" : "ghost"} disabled={saving || loading} onClick={async () => {
              if (needsReview) {
                void load(undefined, { additions, removals });
              } else if (!dirty || (await askConfirmation("Bỏ thay đổi và tải lại danh sách đã giao?"))) {
                void load();
              }
            }}>{needsReview ? "Tải danh sách mới" : "Tải lại"}</Button>
            {hidden && !dirty && saved.length > 0 && !loading && !loadFailed && !needsReview ? (
              <LocalTabLink href="?tab=overview" canLeave={async () => !dirty || (await askConfirmation("Bỏ thay đổi danh sách giao bài chưa lưu?"))} className="inline-flex min-h-10 items-center rounded-full bg-[#0066cc] px-4 text-sm font-semibold text-white hover:bg-[#005bb5]">
                Đến cài đặt hiển thị
              </LocalTabLink>
            ) : (
              <Button variant={needsReview ? "outline" : "brand"} loading={saving} disabled={!dirty || loading || loadFailed || needsReview} onClick={save}>Lưu giao bài</Button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
