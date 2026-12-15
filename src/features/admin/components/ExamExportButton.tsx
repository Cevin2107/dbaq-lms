import { useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { FileDown } from "lucide-react";
import { MathText } from "@/components/MathText";
import { Button } from "@/components/ui/Button";
import type { Assignment, Question } from "@/lib/types";
import { countActualQuestions } from "@/lib/utils";

type Exam = { assignment: Assignment; questions: Question[] };

function ExamPaper({ assignment, questions }: Exam) {
  let number = 0;
  return <main>
    <header>
      <div className="mast"><strong>Gia sư Đào Bá Anh Quân</strong><span>{[assignment.subject, assignment.grade].filter(Boolean).join(" · ")}</span></div>
      <h1><MathText text={assignment.title} /></h1>
      <div className="meta">{countActualQuestions(questions)} câu hỏi
        {!!assignment.durationMinutes && <> · Thời gian làm bài {assignment.durationMinutes} phút</>}
      </div>
      <div className="student">Họ và tên <i /> Lớp <i /></div>
    </header>
    {questions.map((q, index) => {
      const note = q.type === "section";
      if (!note) number++;
      return <article key={q.id} className={q.type}>
        <div>{!note && <b>Câu {number}. </b>}<MathText text={q.content} /></div>
        {q.imageUrl && <img src={q.imageUrl} alt={note ? "ghi chú " + (index + 1) : "câu " + number} referrerPolicy="no-referrer" />}
        {q.type === "mcq" && <div className="options">
          {q.choices?.map((choice, i) => <div key={i}><b>{String.fromCharCode(65 + i)}.</b><div><MathText text={choice} /></div></div>)}
        </div>}
        {q.type === "true_false" && <table className="statements">
          <thead><tr><th>Mệnh đề</th><th>Đúng</th><th>Sai</th></tr></thead>
          <tbody>{q.subQuestions?.map((sub, i) => <tr key={i}>
            <td><b>{String.fromCharCode(97 + i)}) </b><MathText text={sub.content} /></td><td /><td />
          </tr>)}</tbody>
        </table>}
        {q.type === "short_answer" && <div className="answer">Trả lời <i /></div>}
      </article>;
    })}
    <footer>— HẾT —</footer>
  </main>;
}

const styles = `
  @page {
    size: A4;
    margin: 14mm 16mm 16mm;
    @bottom-right { content: "Trang " counter(page) " / " counter(pages); font: 10pt Arial; color: #475569 }
  }
  html, body { background: white; color: black; margin: 0; font: 12pt/1.36 "Times New Roman",serif }
  main { width: 178mm; margin: auto; overflow-wrap: anywhere }
  .mast, .student, .answer { display:flex; align-items:baseline; gap: 2mm }
  .mast { justify-content:space-between; border-bottom:1.5pt solid #233956; padding-bottom:2mm; color:#233956; font:11pt Arial }
  h1 { font:bold 17pt/1.25 "Times New Roman"; text-align:center; margin:4mm 0 1mm }
  .meta, footer { text-align:center; font-style:italic }
  .student { margin:4mm 0 2mm; padding-bottom:3mm; border-bottom:1px solid #94a3b8 }
  i { border-bottom:1px dotted; width:40mm }
  .student i:first-child { flex:1 }
  .answer { margin-top:3mm; font-style:italic }
  .answer i { width:62mm }
  article { padding:2mm 0; break-inside:avoid }
  header, .section { break-after:avoid; break-inside:avoid }
  .section { font-weight:bold; color:#233956 }
  img { display:block; max-width:100%; max-height:58mm; margin:2mm auto; object-fit:contain }
  .options { display:grid; gap:1mm 4mm; margin-top:1.5mm }
  .options > div { display:flex; gap:1.5mm; min-width:0; break-inside:avoid }
  .options > div > b { flex:none; white-space:nowrap; min-width:1em }
  .options > div > div { min-width:0 }
  table { border-collapse:collapse; margin:2mm auto; max-width:100%; font:inherit }
  tr { break-inside:avoid }
  th, td { border:1px solid #64748b; padding:1mm 2mm; color:black; font-size:inherit }
  .statements { width:100%; table-layout:fixed; margin-bottom:0 }
  .statements th:not(:first-child) { width:16mm; text-align:center }
  .statements th:first-child { text-align:left }
  main .whitespace-pre-wrap { white-space:pre-line }
  main .font-bold { color:black }
  main .overflow-x-auto, main .katex-display { overflow:visible; margin:1mm 0; padding:0; box-shadow:none; border:0 }
  main .katex { font-size:1.06em; max-width:none }
  main .katex-html { max-width:none }
  footer { font-weight:bold; margin-top:3mm; break-before:avoid }
  @media screen {
    body { background:#eef2f7; padding-bottom:10mm }
    main { box-sizing:content-box; background:white; padding:14mm 16mm; box-shadow:0 4px 24px #11224415 }
    nav { position:sticky; top:0; z-index:5; background:white; padding:12px; text-align:center; font:14px Arial; border-bottom:1px solid #dae2ec }
    button { background:#0066cc; color:white; padding:10px 18px; border-radius:30px; margin-left:12px; font-weight:bold }
  }
  @media print { nav { display:none } }
`;

// Measure the rendered formulas, since character counts don't predict their printed width.
function fitPaper(doc: Document) {
  for (const grid of doc.querySelectorAll<HTMLElement>(".options")) {
    const options = Array.from(grid.children) as HTMLElement[];
    grid.style.gridTemplateColumns = "max-content";
    const widest = Math.max(...options.map(el => el.offsetWidth));
    const gap = parseFloat(doc.defaultView!.getComputedStyle(grid).columnGap);
    const columns = [4, 2, 1].find(n => options.length >= n && n * widest + (n - 1) * gap <= grid.clientWidth) ?? 1;
    grid.style.gridTemplateColumns = "repeat(" + columns + ", minmax(0,1fr))";
  }
  for (const math of doc.querySelectorAll<HTMLElement>("main .katex, main table:not(.statements)")) {
    const container = math.closest("td, th, .options > div > div, article, h1");
    const width = Math.max(math.scrollWidth, math.getBoundingClientRect().width);
    if (container && width > container.clientWidth) {
      const padding = container.matches("td, th") ? 18 : 4;
      math.style.zoom = String((container.clientWidth - padding) / width);
    }
  }
}

async function preparePaper(win: Window, exam: Exam) {
  const doc = win.document;
  doc.title = exam.assignment.title;
  const nav = doc.createElement("nav");
  nav.textContent = "Đang chuẩn bị đề và tải hình ảnh…";
  const host = doc.createElement("div");
  doc.body.append(nav, host);
  const sheets = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'), node => {
    const copy = node.cloneNode(true) as HTMLStyleElement | HTMLLinkElement;
    const loaded = new Promise<void>((resolve, reject) => {
      if (copy.tagName === "STYLE") resolve();
      copy.onload = () => resolve();
      copy.onerror = () => reject(new Error("Không tải được định dạng đề."));
    });
    doc.head.append(copy);
    return loaded;
  });
  const css = doc.createElement("style");
  css.textContent = styles;
  doc.head.append(css);
  const root = createRoot(host);
  flushSync(() => root.render(<ExamPaper {...exam} />));
  const ready = async () => {
    await Promise.all([...sheets, ...Array.from(doc.images, async img => {
      try { await img.decode(); }
      catch { throw new Error("Không tải được ảnh " + img.alt + ". Hãy kiểm tra ảnh rồi xuất lại."); }
    })]);
    // Trigger layout so the browser starts fetching the KaTeX fonts before measuring.
    void host.offsetHeight;
    await doc.fonts.ready;
  };
  let timer: number | undefined;
  try {
    await Promise.race([ready(), new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error("Tải đề quá lâu. Hãy kiểm tra kết nối rồi xuất lại.")), 30000);
    })]);
  } finally {
    window.clearTimeout(timer);
  }
  if (win.closed) return;
  fitPaper(doc);
  nav.textContent = "Chọn “Lưu dưới dạng PDF” trong cửa sổ in.";
  const print = doc.createElement("button");
  print.textContent = "In / Lưu PDF";
  print.onclick = () => win.print();
  nav.append(print);
  win.print();
}

export function ExamExportButton({ assignment, questions, disabled, onError }: Exam & {
  disabled: boolean; onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function exportExam() {
    const win = window.open("", "_blank");
    if (!win) return onError("Hãy cho phép mở cửa sổ mới để xuất PDF.");
    setBusy(true);
    try {
      await preparePaper(win, { assignment, questions });
    } catch (error) {
      win.close();
      onError(error instanceof Error ? error.message : "Không thể xuất đề. Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }
  return <Button variant="outline" size="sm" loading={busy} disabled={disabled} onClick={exportExam}>
    <FileDown className="size-4" /> Xuất bài tập PDF
  </Button>;
}
