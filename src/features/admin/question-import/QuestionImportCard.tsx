import { memo, useId, useRef, useState } from "react";
import { Check, ChevronDown, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { MathText } from "@/components/MathText";
import { cn } from "@/lib/utils";
import { QuestionImportImage } from "./QuestionImportImage";
import { isQuestionImageUrl, LETTERS, QUESTION_TYPES, type ReviewQuestion, type ImportType } from "./schema";

type Problem = { message: string; required: boolean };
type Update = (key: string, change: Partial<ReviewQuestion>, answerChanged?: boolean) => void;
const field = "mt-1 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-blue-400/25 dark:border-white/15 dark:bg-black/30";
const option = (selected: boolean) => `min-h-10 shrink-0 rounded-full border px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#0066cc] ${selected
  ? "border-emerald-500 bg-emerald-100 text-emerald-900 dark:bg-emerald-900/45 dark:text-emerald-200"
  : "border-slate-200 bg-white text-slate-700 hover:border-[#0066cc] dark:border-white/15 dark:bg-white/5 dark:text-slate-200"}`;
const optionCard = (selected: boolean) => selected
  ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-600/65 dark:bg-emerald-950/25"
  : "border-slate-200 dark:border-white/10";

const RichPreview = memo(MathText);

function ContentEditor({ label, value, onChange, preferPreview = false, invalid = false }: {
  label: string; value: string; onChange: (value: string) => void; preferPreview?: boolean; invalid?: boolean;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const formatted = /[$\\]|\*\*|(?:^|\n)\s*\|/.test(value);
  const showPreview = formatted && (preferPreview ? !editing : editing) && !invalid;
  return <div className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-1">
      {showPreview ? <p id={id} className="text-sm font-semibold">{label}</p>
        : <label htmlFor={id} className="text-sm font-semibold">{label}</label>}
      {formatted && !invalid && <button type="button" aria-label={showPreview ? `Sửa ${label.toLowerCase()}` : `Xem định dạng ${label.toLowerCase()}`}
        onClick={() => setEditing(!editing)} className="min-h-8 rounded-full px-2 text-xs font-semibold text-[#0066cc] hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950/50">
        {showPreview ? "Sửa" : "Xem định dạng"}
      </button>}
    </div>
    {showPreview ? <div aria-labelledby={id} className="mt-1 max-w-full overflow-x-auto break-words rounded-xl bg-slate-50 px-3 py-2.5 text-sm leading-relaxed dark:bg-white/5">
      <RichPreview text={value} />
    </div> : <textarea id={id} aria-invalid={invalid || undefined}
      className={cn(field, "block min-h-11 resize-y [field-sizing:content]", invalid && "border-rose-400 dark:border-rose-500/70")}
      rows={value.length > 160 ? 4 : 2} value={value} onChange={(event) => {
        if (preferPreview) setEditing(true);
        onChange(event.target.value);
      }} />}
  </div>;
}

export const QuestionImportCard = memo(function QuestionImportCard({ question: q, problems, expanded, inlineReview, activePaste, uploading, disabled, checking, quiz, onExpand, onUpdate, onRemove, onReviewed, onPasteFocus, onUploadState, onImage }: {
  question: ReviewQuestion;
  problems: Problem[];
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
  onReviewed: (key: string) => void;
  onPasteFocus: (key: string | null) => void;
  onUploadState: (key: string, pending: boolean) => void;
  onImage: (key: string, url: string) => void;
}) {
  const contentId = useId();
  const imageDetails = useRef<HTMLDetailsElement>(null);
  const problem = problems.length > 0;
  const showEditor = inlineReview || expanded;
  const blockers = problems.filter((item) => item.required);
  const notes = problems.filter((item) => !item.required);
  const invalid = (label: string) => blockers.some((item) => item.message.includes(label));
  const needsType = !q.type || (quiz && q.type !== "mcq");
  const showImage = q.requiresImage || Boolean(q.imageUrl) || uploading;
  const excerpt = q.question.split(/\r?\n\s*\r?\n/, 1)[0];
  const selectOption = (letter: typeof LETTERS[number]) => {
    if (q.correctAnswer !== letter) onUpdate(q.key, { correctAnswer: letter }, true);
  };
  const editOption = (letter: typeof LETTERS[number]) => (
    <ContentEditor label={`Phương án ${letter}`} value={q.options[letter]} invalid={invalid(`phương án ${letter}`)}
      onChange={(value) => onUpdate(q.key, { options: { ...q.options, [letter]: value } })} />
  );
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
          {!showEditor && <span className="mt-1.5 block max-h-24 overflow-hidden break-words text-sm font-semibold">
            {excerpt.length > 600 ? `${excerpt.slice(0, 597)}…`
              : <RichPreview text={excerpt || "Thiếu nội dung câu hỏi"} />}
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

      {showEditor && <div id={contentId} className="space-y-4 px-3.5 pb-4 sm:px-5">
        {problem && <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950 dark:border-amber-500/25 dark:bg-amber-950/35 dark:text-amber-100">
          <p className="font-bold">Vì sao câu này cần kiểm tra?</p>
          {blockers.length > 0 && <ul aria-label="Việc cần sửa" className="list-disc space-y-1 break-words pl-5 font-medium">
            {blockers.map(({ message }) => <li key={message}>{message}</li>)}
          </ul>}
          {notes.length > 0 && <ul aria-label="Ghi chú đối chiếu" className="list-disc space-y-1 break-words pl-5">
            {notes.map(({ message }) => <li key={message}>{message}</li>)}
          </ul>}
          {q.requiresImage && !isQuestionImageUrl(q.imageUrl) && (
            <button type="button" disabled={disabled || uploading}
              className="min-h-8 rounded-full px-2 text-xs font-semibold text-[#0066cc] hover:bg-white/70 dark:text-blue-300 dark:hover:bg-white/10"
              onClick={() => {
                const section = imageDetails.current;
                if (!section) return;
                section.open = true;
                section.querySelector<HTMLElement>("[data-image-question]")?.focus();
              }}>Tới mục bổ sung ảnh</button>
          )}
        </div>}
        <fieldset disabled={disabled} className="grid min-w-0 gap-4">
          {needsType && <label className="text-sm font-semibold">
            Loại câu hỏi
            <select value={q.type} className={`${field} block sm:max-w-xs`} onChange={(event) => onUpdate(q.key, { type: event.target.value as ImportType }, true)}>
              <option value="" disabled>Chọn loại câu hỏi</option>
              {Object.entries(QUESTION_TYPES).filter(([type]) => !quiz || type === "mcq" || q.type === type)
                .map(([type, label]) => <option key={type} value={type} disabled={quiz && type !== "mcq"}>{label}</option>)}
            </select>
          </label>}
          <ContentEditor label="Nội dung câu hỏi" value={q.question} preferPreview invalid={invalid("nội dung câu hỏi")}
            onChange={(question) => onUpdate(q.key, { question })} />
          {q.type === "mcq" && (inlineReview ? <div className="grid gap-2 sm:grid-cols-2">
            {LETTERS.map((letter) => <div key={letter} className={`flex min-w-0 items-start gap-2 rounded-2xl border p-2 ${optionCard(q.correctAnswer === letter)}`}>
              <button type="button" className={option(q.correctAnswer === letter)} aria-pressed={q.correctAnswer === letter}
                aria-label={`Chọn ${letter} là đáp án đúng`} onClick={() => selectOption(letter)}>{letter}</button>
              <div className="min-w-0 flex-1">{editOption(letter)}</div>
            </div>)}
          </div> : <div className="space-y-2">
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-semibold">Chọn đáp án đúng</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {LETTERS.map((letter) => {
                  const selected = q.correctAnswer === letter;
                  return <label key={letter} className={cn(
                    "flex min-h-12 min-w-0 items-start gap-2.5 rounded-2xl border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-[#0066cc]",
                    !disabled && "cursor-pointer",
                    !disabled && !selected && "hover:border-[#0066cc]",
                    optionCard(selected),
                  )}>
                    <input className="sr-only" type="radio" name={contentId + "-answer"} value={letter}
                      checked={selected} onChange={() => selectOption(letter)} />
                    <span className={cn("grid size-7 shrink-0 place-items-center rounded-full font-bold", selected
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200"
                      : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200")}>{letter}</span>
                    <span className="min-w-0 flex-1 overflow-x-auto break-words pt-1">
                      {q.options[letter] ? <RichPreview text={q.options[letter]} /> : <span className="text-slate-500 dark:text-slate-400">Chưa có nội dung</span>}
                    </span>
                    {selected && <Check className="mt-1 size-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden />}
                  </label>;
                })}
              </div>
            </fieldset>
            <details className="rounded-2xl border border-slate-200 px-3 dark:border-white/10">
              <summary className="cursor-pointer py-2 text-sm font-semibold text-[#0066cc] dark:text-blue-300">Sửa nội dung phương án</summary>
              <div className="grid gap-3 pb-3 sm:grid-cols-2">
                {LETTERS.map((letter) => <div className="min-w-0" key={letter}>{editOption(letter)}</div>)}
              </div>
            </details>
          </div>)}
          {q.type === "true_false" && <div className="grid gap-3">
            {Array.from({ length: Math.max(4, q.subQuestions.length) }, (_, index) => {
              const sub = q.subQuestions[index];
              const letter = String.fromCharCode(97 + index);
              return <div key={index} className="min-w-0 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
                <ContentEditor label={`Mệnh đề ${letter}`} value={sub?.content || ""} invalid={invalid(`trong mệnh đề ${letter}`) || !sub?.content}
                  onChange={(content) => updateSub(index, { content })} />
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
            value={q.answerKey} invalid={invalid("đáp án")} onChange={(answerKey) => onUpdate(q.key, { answerKey }, true)} />}
          <ContentEditor label="Lời giải" value={q.explanation} preferPreview invalid={invalid("lời giải")}
            onChange={(explanation) => onUpdate(q.key, { explanation })} />
        </fieldset>
        <details ref={imageDetails} open={showImage || undefined} className="rounded-2xl border border-slate-200 px-3 dark:border-white/10">
          <summary className="cursor-pointer py-2.5 text-sm font-semibold text-[#0066cc] dark:text-blue-300">
            {isQuestionImageUrl(q.imageUrl) ? "Ảnh minh họa" : q.requiresImage ? "Ảnh cần bổ sung" : "Thêm ảnh minh họa"}
          </summary>
          <div className="space-y-3 pb-3">
            <QuestionImportImage question={q} active={activePaste} uploading={uploading} disabled={disabled}
              onFocusChange={onPasteFocus} onUploadState={onUploadState} onImage={onImage} />
            <label className="flex w-fit items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="size-4 accent-[#0066cc]" checked={q.requiresImage} disabled={disabled || uploading}
                onChange={(event) => onUpdate(q.key, { requiresImage: event.target.checked })} />
              Câu này cần hình để làm bài
            </label>
          </div>
        </details>
        {q.source && <p className="break-words text-xs text-slate-600 dark:text-slate-400">Nguồn · {q.source}</p>}
        <details className="rounded-2xl border border-slate-200 px-3 dark:border-white/10">
          <summary className="cursor-pointer py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300">{quiz || needsType ? "Sửa nguồn trích dẫn" : "Loại câu và nguồn"}</summary>
          <fieldset disabled={disabled || uploading} className="grid min-w-0 gap-3 pb-3">
            {!needsType && !quiz && <label className="text-sm font-semibold">
              Loại câu hỏi
              <select value={q.type} className={`${field} block sm:max-w-xs`}
                onChange={(event) => onUpdate(q.key, { type: event.target.value as ImportType }, true)}>
                {Object.entries(QUESTION_TYPES).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
              </select>
            </label>}
            <label className="text-sm font-semibold">Nguồn trích dẫn
              <input className={field} value={q.source} onChange={(event) => onUpdate(q.key, { source: event.target.value })} />
            </label>
          </fieldset>
        </details>
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={disabled || uploading} onClick={() => onRemove(q.key)}
            className="text-rose-700 dark:text-rose-300"><Trash2 className="mr-1.5 size-4" aria-hidden />Bỏ câu</Button>
          {problem && !inlineReview && <Button type="button" variant="brand" size="sm" disabled={disabled || checking || uploading || blockers.length > 0}
            onClick={() => onReviewed(q.key)}><Check className="mr-1.5 size-4" aria-hidden />Xác nhận câu này</Button>}
        </div>
      </div>}
    </article>
  );
});
