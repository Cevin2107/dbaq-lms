"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Users } from "lucide-react";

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
    <details className="group rounded-[1.25rem] border border-black/10 bg-white/70 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-100">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <Users className="size-5 shrink-0 text-[#0066cc] dark:text-blue-400" />
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Giao bài ngay</span>
          <span className="block truncate text-xs text-slate-600 dark:text-slate-300">
            {selected.length ? students?.filter(s => chosen.has(s.id)).map(s => s.full_name).join(", ") : "Tùy chọn · Có thể giao sau trong tab Giao bài"}
          </span>
        </span>
        {!!selected.length && <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-bold text-blue-800">{selected.length} em</span>}
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
      </summary>
      <fieldset disabled={disabled} className="min-w-0 px-4 pb-4">
        {failed ? <div role="alert">Không tải được học sinh. <button type="button" className="font-semibold underline" onClick={() => setRetry(retry + 1)}>Thử lại</button></div>
          : !students ? <p role="status">Đang tải học sinh…</p>
          : !students.length ? <p>Chưa có học sinh trong hệ thống.</p> : <>
            <input type="search" aria-label="Tìm học sinh" placeholder="Tìm theo tên học sinh" value={query}
              onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
              className="w-full rounded-2xl border border-black/10 bg-transparent px-3 py-2 outline-none focus:ring-2 focus:ring-[#0066cc] dark:border-white/15" />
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
    </details>
  );
}
