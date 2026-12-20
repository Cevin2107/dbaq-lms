"use client";

import { useEffect, useState } from "react";
import { Users } from "lucide-react";

type Student = { id: string; full_name: string };

function normalize(text: string) {
  return text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}

export function RecipientPicker({ selected, onChange, disabled }: {
  selected: string[];
  onChange: (ids: string[]) => void;
  disabled: boolean;
}) {
  const [students, setStudents] = useState<Student[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch("/api/admin/student-limits", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Cannot load recipients");
        const rows: Student[] = await response.json();
        if (!controller.signal.aborted) setStudents(rows);
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          console.error(error);
          setFailed(true);
        }
      });
    return () => controller.abort();
  }, [retry]);

  const chosen = new Set(selected);
  const term = normalize(query);
  const visible = (students ?? []).filter(s => (!onlySelected || chosen.has(s.id)) && normalize(s.full_name ?? "").includes(term));
  const all = visible.length > 0 && visible.every(s => chosen.has(s.id));
  function toggle(ids: string[], remove: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (remove) next.delete(id);
      else next.add(id);
    }
    onChange([...next]);
    if (!next.size) setOnlySelected(false);
  }

  return (
    <section aria-label="Giao bài ngay" className="rounded-[1.5rem] border border-black/5 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.04] p-4 sm:p-5 space-y-4 text-sm text-slate-900 dark:text-slate-100">
      <header className="flex items-start gap-2 text-sm font-bold text-slate-700 dark:text-slate-200">
        <Users className="mt-0.5 size-4 shrink-0 text-[#0066cc]" />
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Giao bài ngay</span>
          <span className="mt-0.5 block truncate text-xs font-normal text-slate-600 dark:text-slate-300">
            {selected.length ? students?.filter(s => chosen.has(s.id)).map(s => s.full_name).join(", ") : "Tùy chọn · Có thể giao sau trong tab Giao bài"}
          </span>
        </span>
        {!!selected.length && <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-bold text-blue-800">{selected.length} em</span>}
      </header>
      <fieldset disabled={disabled} className="min-w-0">
        {failed ? <div role="alert">Không tải được học sinh. <button type="button" className="font-semibold underline" onClick={() => setRetry(retry + 1)}>Thử lại</button></div>
          : !students ? <p role="status">Đang tải học sinh…</p>
          : !students.length ? <p>Chưa có học sinh trong hệ thống.</p> : <>
            <input type="search" aria-label="Tìm học sinh" placeholder="Tìm theo tên học sinh" value={query}
              onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
              className="w-full rounded-xl border border-slate-200/80 bg-white px-3 py-2 outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-blue-500/20 dark:border-white/10 dark:bg-black/40" />
            <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs font-semibold text-[#0066cc] dark:text-blue-300">
              <button type="button" disabled={!visible.length} className="py-1 disabled:opacity-50" onClick={() => toggle(visible.map(s => s.id), all)}>
                {all ? "Bỏ chọn" : "Chọn tất cả"} ({visible.length})
              </button>
              <button type="button" aria-pressed={onlySelected} disabled={!selected.length} className="py-1 disabled:opacity-50"
                onClick={() => { setQuery(""); setOnlySelected(!onlySelected); }}>
                {onlySelected ? "Xem tất cả" : "Đã chọn (" + selected.length + ")"}
              </button>
            </div>
            <div className="max-h-44 overflow-y-auto overscroll-contain">
              {!visible.length && <p className="py-2 text-xs">Không tìm thấy học sinh.</p>}
              {visible.map(s => <label key={s.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl px-3 hover:bg-black/5 has-[:checked]:bg-blue-50 dark:hover:bg-white/5 dark:has-[:checked]:bg-blue-400/15">
                <input type="checkbox" className="size-4 accent-[#0066cc]" checked={chosen.has(s.id)} onChange={() => toggle([s.id], chosen.has(s.id))} />
                {s.full_name || "Chưa có tên"}
              </label>)}
            </div>
          </>}
      </fieldset>
    </section>
  );
}
