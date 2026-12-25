"use client";

import { useRef, useState, type ReactNode } from "react";
import { Bold, Italic, Underline, Strikethrough, RemoveFormatting, Heading, List, ListOrdered } from "lucide-react";
import { automaticStyles, compress, marks, type Format, type Run } from "@/lib/zalo/styles";

const classes: Record<Format, string> = {
  b: "font-bold", i: "italic", u: "underline", s: "line-through", f_18: "text-lg",
  c_db342e: "text-[#db342e] dark:text-red-300", c_f27806: "text-amber-700 dark:text-orange-300",
  c_15a85f: "text-green-700 dark:text-green-300",
};

export function ZaloMessage({text, styles = automaticStyles(text), inline}: {text: string; styles?: Run[]; inline?: boolean}) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const r of styles) {
    parts.push(text.slice(last, r.start));
    last = r.start + r.len;
    parts.push(<span key={r.start} className={r.st.map(s => classes[s]).join(" ")}>
      {text.slice(r.start, last)}
    </span>);
  }
  if (inline) return <>{parts}{text.slice(last)}</>;
  return <div className="mt-2 whitespace-pre-wrap rounded-2xl rounded-tl-md border border-blue-100 bg-blue-50/70 p-4 text-[15px] leading-relaxed text-slate-900 [overflow-wrap:anywhere] dark:border-white/10 dark:bg-slate-800 dark:text-white">
    {parts}{text.slice(last)}
  </div>;
}

const tools = [
  ["b", "In đậm", Bold], ["i", "In nghiêng", Italic], ["u", "Gạch chân", Underline],
  ["s", "Gạch ngang", Strikethrough], ["f_18", "Chữ lớn", Heading],
  ["bullet", "Danh sách", List], ["number", "Danh sách đánh số", ListOrdered],
  ["c_15a85f", "Xanh lá"], ["c_f27806", "Cam"], ["c_db342e", "Đỏ"],
  ["clear", "Bỏ định dạng", RemoveFormatting],
] as const;

export function ZaloEditor({text, styles, disabled, onChange}: {
  text: string; styles: Run[]; disabled: boolean; onChange: (text: string, styles: Run[]) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [hint, setHint] = useState("");
  function edit(next: string) {
    let a = 0, b = 0;
    const caret = input.current?.selectionStart ?? next.length;
    while (a < Math.min(text.length, caret) && text[a] === next[a]) a++;
    while (b < Math.min(text.length-a, next.length-caret) && text[text.length-1-b] === next[next.length-1-b]) b++;
    const cells = marks(text, styles);
    const inherited = a < text.length-b ? cells[a] : cells[a-1];
    const inserted = Array.from({length: next.length-a-b}, () => inherited ?? []);
    onChange(next, compress([...cells.slice(0,a), ...inserted, ...cells.slice(text.length-b)]));
    setHint("");
  }
  function apply(code: typeof tools[number][0]) {
    const el = input.current!;
    let a = el.selectionStart, b = el.selectionEnd;
    const cells = marks(text, styles);
    let next = text;
    if (code === "bullet" || code === "number") {
      a = text.slice(0,a).lastIndexOf("\n")+1;
      const rows = text.slice(a,b).split("\n");
      let pos = a;
      rows.forEach((line,i) => {
        const prefix = code === "bullet" ? "• " : (i+1)+". ";
        next = next.slice(0,pos) + prefix + next.slice(pos);
        cells.splice(pos,0,...marks(prefix,[]));
        pos += prefix.length + line.length + 1;
        b += prefix.length;
      });
      if (next.length > 2000) return setHint("Danh sách vượt quá 2.000 ký tự.");
    } else {
      if (a === b) return setHint("Hãy chọn đoạn chữ cần định dạng trước.");
      const remove = code === "clear" || cells.slice(a,b).every(c => c.includes(code));
      for (let i=a;i<b;i++) {
        if (code === "clear") cells[i] = [];
        else {
          const rest = cells[i].filter(c => c !== code && !(code.startsWith("c_") && c.startsWith("c_")));
          cells[i] = remove ? rest : [...rest,code];
        }
      }
    }
    setHint("");
    onChange(next, compress(cells));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a,b); });
  }
  return <div className="space-y-2">
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white focus-within:border-[#0066cc] dark:border-white/15 dark:bg-black">
      <div role="group" aria-label="Định dạng tin nhắn" className="flex flex-wrap gap-0.5 border-b border-slate-200 bg-slate-50 p-1.5 dark:border-white/10 dark:bg-white/5">
        {tools.map(([code,label,Icon]) => (
          <button key={code} type="button" title={label} aria-label={label} disabled={disabled}
            onMouseDown={e=>e.preventDefault()} onClick={()=>apply(code)}
            className="grid size-10 place-items-center rounded-xl hover:bg-blue-100 hover:text-[#0066cc] dark:hover:bg-white/10">
            {Icon ? <Icon size={17}/> : <span className="size-4 rounded-full" style={{backgroundColor:"#"+code.slice(2)}}/>}
          </button>
        ))}
      </div>
      <textarea ref={input} className="block w-full bg-transparent p-3 text-base outline-none" rows={5}
        aria-label="Soạn nội dung" placeholder="Soạn nội dung" maxLength={2000} value={text} disabled={disabled}
        onChange={e=>edit(e.target.value)} />
    </div>
    <div className="flex justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span role="status">{hint || "Chọn đoạn chữ rồi nhấn nút định dạng."}</span>
      <span>{text.length}/2000</span>
    </div>
    {text.trim() && <><p className="pt-2 font-semibold">Xem trước</p><ZaloMessage text={text} styles={styles}/></>}
  </div>;
}
