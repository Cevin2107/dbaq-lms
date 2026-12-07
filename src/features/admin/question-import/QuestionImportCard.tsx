import { memo, useDeferredValue, useId } from "react";
import { Check, ChevronDown, ImagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MathText } from "@/components/MathText";
import { QuestionImportImage } from "./QuestionImportImage";
import { LETTERS, QUESTION_TYPES, type ReviewQuestion, type ImportType } from "./schema";

type Problem = { message: string; required: boolean };
type Update = (key: string, change: Partial<ReviewQuestion>, answerChanged?: boolean) => void;
const field = "mt-1 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-blue-400/25 dark:border-white/15 dark:bg-black/30";
const option = (selected: boolean) => `min-h-10 shrink-0 rounded-full border px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#0066cc] ${selected
  ? "border-emerald-500 bg-emerald-100 text-emerald-900 dark:bg-emerald-900/45 dark:text-emerald-200"
  : "border-slate-200 bg-white text-slate-700 hover:border-[#0066cc] dark:border-white/15 dark:bg-white/5 dark:text-slate-200"}`;

const RichPreview = memo(MathText);

function ContentEditor({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const preview = useDeferredValue(value);
  return <label className="min-w-0 text-xs font-semibold text-slate-700 dark:text-slate-300">
    {label}
    <textarea className={`${field} block min-h-[3.25rem] resize-y`} rows={2} value={value} onChange={(event) => onChange(event.target.value)} />
    {/[$\\]|\*\*|\n/.test(preview) && preview.trim() && <span className="mt-1.5 block rounded-xl bg-slate-50 px-3 py-1.5 text-sm font-normal dark:bg-white/5"><RichPreview text={preview} /></span>}
  </label>;
}

export const QuestionImportCard = memo(function QuestionImportCard({ question: q, problems, reviewIndex, expanded, inlineReview, activePaste, uploading, disabled, checking, quiz, onExpand, onUpdate, onRemove, onRequestReview, onReviewed, onPasteFocus, onUploadState, onImage }: {
  question: ReviewQuestion;
  problems: Problem[];
  reviewIndex: number;
  expanded: boolean;
  inlineReview: boolean;
  activePaste: boolean;
  uploading: boolean;
  disabled: boolean;
  checking: boolean;
  quiz: boolean;
  onExpand: (key: string) => void;
  onUpdate: Update;
  onRemove: (key: string) => void;
  onRequestReview: (key: string, index: number) => void;
  onReviewed: (key: string) => void;
  onPasteFocus: (key: string | null) => void;
  onUploadState: (key: string, pending: boolean) => void;
  onImage: (key: string, url: string) => void;
}) {
  const contentId = useId();
  const problem = problems.length > 0;
  const showEditor = inlineReview || expanded;
  const previewQuestion = useDeferredValue(q.question);
  const excerpt = previewQuestion.split(/\r?\n\s*\r?\n/, 1)[0];
  const updateSub = (index: number, change: Partial<ReviewQuestion["subQuestions"][number]>) => {
    const subs = q.subQuestions.slice();
    while (subs.length <= index) subs.push({ content: "", answerKey: "" });
    subs[index] = { ...subs[index], ...change };
    onUpdate(q.key, { subQuestions: subs }, change.answerKey !== undefined && q.subQuestions[index]?.answerKey !== change.answerKey);
  };
  const heading = (
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <strong className="text-[#0066cc] dark:text-blue-300">Câu {q.number}</strong>
            <span className="font-semibold text-slate-600 dark:text-slate-300">{q.type ? QUESTION_TYPES[q.type] : "Chưa chọn loại"}</span>
            <span className={`rounded-full px-2 py-1 font-medium ${problem ? "bg-amber-100 text-amber-900 dark:bg-amber-900/45 dark:text-amber-200" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/45 dark:text-emerald-200"}`}>
              {checking ? "Đang kiểm tra" : problems.some((item) => item.required) ? "Cần sửa" : problem ? "Chờ xác nhận" : "Hợp lệ"}
            </span>
          </span>
          {!inlineReview && <span className="mt-1.5 block max-h-24 overflow-hidden break-words text-sm font-semibold">
            {!expanded && excerpt.length > 600 ? `${excerpt.slice(0, 597)}…`
              : <RichPreview text={(expanded ? previewQuestion : excerpt) || "Thiếu nội dung câu hỏi"} />}
          </span>}
        </span>
  );
  return (
    <article className={`rounded-[1.5rem] border bg-white dark:bg-[#1d1d1f] ${problem ? "border-amber-300/80 dark:border-amber-500/35" : "border-slate-200 dark:border-white/10"}`}>
      {inlineReview ? <div className="px-3.5 py-3 sm:px-5">{heading}</div> : (
        <button type="button" onClick={() => onExpand(q.key)} aria-expanded={expanded} aria-controls={contentId}
          className="flex w-full items-start justify-between gap-3 rounded-[1.5rem] px-3.5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#0066cc] sm:px-5">
          {heading}
          <ChevronDown className={`mt-1 size-5 shrink-0 text-slate-500 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden />
        </button>
      )}

      {problem && <ul className="flex flex-wrap gap-1.5 px-3.5 pb-3 sm:px-5" aria-label={`Cảnh báo câu ${q.number}`}>
        {problems.map(({ message }) => <li key={message} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">{message}</li>)}
      </ul>}

      {(problem || showEditor) && <div className="space-y-3 px-3.5 pb-4 sm:px-5">
        {showEditor && <label className="flex w-fit items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="size-4 accent-[#0066cc]" checked={q.requiresImage} disabled={disabled || uploading}
            onChange={(event) => onUpdate(q.key, { requiresImage: event.target.checked })} />
          Câu này cần hình để làm bài
        </label>}
        <QuestionImportImage question={q} active={activePaste} uploading={uploading} disabled={disabled}
          onFocusChange={onPasteFocus} onUploadState={onUploadState} onImage={onImage} />
        {problem && !showEditor && <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="brand" size="sm" disabled={disabled || checking || uploading || problems.some((item) => item.required)}
            onClick={() => onReviewed(q.key)}><Check className="mr-1.5 size-4" aria-hidden />Đã kiểm tra</Button>
        </div>}
      </div>}

      {!problem && !showEditor && <div className="px-3.5 pb-3 sm:px-5">
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onRequestReview(q.key, reviewIndex)}
          aria-label={`Kiểm tra hoặc bổ sung ảnh cho câu ${q.number}`}
          className="text-[#0066cc] dark:text-blue-300">
          <ImagePlus className="mr-1.5 size-4" aria-hidden />Kiểm tra / bổ sung ảnh
        </Button>
      </div>}

      {showEditor && <div id={contentId} className="border-t border-slate-200 p-3.5 dark:border-white/10 sm:p-5">
        <fieldset disabled={disabled} className="grid min-w-0 gap-4">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Loại câu hỏi
            <select value={q.type} className={`${field} block sm:max-w-xs`} onChange={(event) => onUpdate(q.key, { type: event.target.value as ImportType }, true)}>
              <option value="" disabled>Chọn loại câu hỏi</option>
              {Object.entries(QUESTION_TYPES).filter(([type]) => !quiz || type === "mcq" || q.type === type)
                .map(([type, label]) => <option key={type} value={type} disabled={quiz && type !== "mcq"}>{label}</option>)}
            </select>
          </label>
          <ContentEditor label="Nội dung câu hỏi" value={q.question} onChange={(question) => onUpdate(q.key, { question })} />
          {q.type === "mcq" && <div className="grid gap-2 sm:grid-cols-2">
            {LETTERS.map((letter) => <div key={letter} className={`flex min-w-0 items-start gap-2 rounded-2xl border p-2 ${q.correctAnswer === letter
              ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600/65 dark:bg-emerald-950/25"
              : "border-slate-200 dark:border-white/10"}`}>
              <button type="button" className={option(q.correctAnswer === letter)} aria-pressed={q.correctAnswer === letter}
                aria-label={`Chọn ${letter} là đáp án đúng`} onClick={() => {
                  if (q.correctAnswer !== letter) onUpdate(q.key, { correctAnswer: letter }, true);
                }}>{letter}</button>
              <div className="min-w-0 flex-1"><ContentEditor label={`Phương án ${letter}`} value={q.options[letter]}
                onChange={(value) => onUpdate(q.key, { options: { ...q.options, [letter]: value } })} /></div>
            </div>)}
          </div>}
          {q.type === "true_false" && <div className="grid gap-3">
            {Array.from({ length: Math.max(4, q.subQuestions.length) }, (_, index) => {
              const sub = q.subQuestions[index];
              const letter = String.fromCharCode(97 + index);
              return <div key={index} className="min-w-0 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
                <ContentEditor label={`Mệnh đề ${letter}`} value={sub?.content || ""} onChange={(content) => updateSub(index, { content })} />
                <div className="mt-2 flex flex-wrap gap-2">
                  {(["true", "false"] as const).map((value) => <button type="button" key={value} className={option(sub?.answerKey === value)}
                    aria-pressed={sub?.answerKey === value} aria-label={`Mệnh đề ${letter}: ${value === "true" ? "Đúng" : "Sai"}`}
                    onClick={() => updateSub(index, { answerKey: value })}>{value === "true" ? "Đúng" : "Sai"}</button>)}
                  {q.subQuestions.length > 4 && <Button type="button" size="sm" variant="ghost" onClick={() => onUpdate(q.key, {
                    subQuestions: q.subQuestions.filter((_, position) => position !== index),
                  }, true)}>Bỏ mệnh đề này</Button>}
                </div>
              </div>;
            })}
          </div>}
          {(q.type === "short_answer" || q.type === "essay") && <ContentEditor label={q.type === "essay" ? "Đáp án / hướng dẫn giải" : "Đáp án"}
            value={q.answerKey} onChange={(answerKey) => onUpdate(q.key, { answerKey }, true)} />}
          <ContentEditor label="Lời giải" value={q.explanation} onChange={(explanation) => onUpdate(q.key, { explanation })} />
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Nguồn trích dẫn <input className={field} value={q.source} onChange={(event) => onUpdate(q.key, { source: event.target.value })} />
          </label>
        </fieldset>
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={disabled || uploading} onClick={() => onRemove(q.key)}
            className="text-rose-700 dark:text-rose-300"><Trash2 className="mr-1.5 size-4" aria-hidden />Bỏ câu</Button>
          {problem && <Button type="button" variant="brand" size="sm" disabled={disabled || checking || uploading || problems.some((item) => item.required)}
            onClick={() => onReviewed(q.key)}><Check className="mr-1.5 size-4" aria-hidden />Đã kiểm tra</Button>}
        </div>
      </div>}
    </article>
  );
});
