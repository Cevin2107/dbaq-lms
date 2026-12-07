"use client";

import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardCopy, FileUp, Sparkles, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QuestionImportCard } from "../question-import/QuestionImportCard";
import { QUESTION_IMPORT_PROMPT } from "../question-import/prompt";
import { getQuestionProblems, isQuestionImageUrl, MAX_JSON_SIZE, QUESTION_TYPES, serializeQuestionImport, type ImportType, type ReviewQuestion } from "../question-import/schema";
import { runQuestionPreview } from "../question-import/runPreview";
import type { PreviewInput } from "../question-import/preparePreview";
import type { Question } from "@/lib/types";

export { parseMcqAnswers } from "../question-import/parseMcqAnswers";

const PAGE_SIZE = 10;
const ISSUE_PAGE_SIZE = 5;
type Tab = "issues" | "all";
type SaveAttempt = { body: string; count: number };
const pendingWarning = [{ message: "Xác nhận đã kiểm tra câu này", required: false }];
const noProblems: ReturnType<typeof getQuestionProblems> = [];

export function AiGeneratorModal({ assignmentId, isOpen, isQuiz, onClose, onSuccess }: {
  assignmentId: string;
  isOpen: boolean;
  isQuiz: boolean;
  onClose: () => void;
  onSuccess: (message: string, snapshot?: Question[]) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [raw, setRaw] = useState("");
  const [format, setFormat] = useState<PreviewInput["format"]>("json");
  const [answerKey, setAnswerKey] = useState("");
  const [limit, setLimit] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [questions, setQuestions] = useState<ReviewQuestion[] | null>(null);
  const [pendingReview, setPendingReview] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<Tab>("issues");
  const [filter, setFilter] = useState<ImportType | "">("");
  const [page, setPage] = useState(0);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [activePasteQuestionId, setActivePasteQuestionId] = useState<string | null>(null);
  const [uploading, setUploading] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewingInput, setReviewingInput] = useState(false);
  const [uncertain, setUncertain] = useState<SaveAttempt | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const rawVersion = useRef(0);
  const inputByFormat = useRef({ json: "", text: "" });
  const edited = useRef(false);
  const draftInput = useRef<PreviewInput | null>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const validation = useMemo(() => new WeakMap<ReviewQuestion, { quiz: boolean; warnings: ReturnType<typeof getQuestionProblems> }>(), []);

  useEffect(() => setMounted(true), []);
  useEffect(() => () => previewRequest.current?.abort(), []);
  useEffect(() => {
    if (!isOpen || !mounted) return;
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, [isOpen, mounted]);

  const deferredQuestions = useDeferredValue(questions);
  const checkingEdits = deferredQuestions !== questions;
  const validatingInput = parsing || readingFile;
  const reviewing = questions !== null && reviewingInput;
  useEffect(() => {
    if (reviewing) title.current?.focus();
  }, [reviewing]);

  const checks = useMemo(() => new Map((deferredQuestions || []).map((question) => {
    const cached = validation.get(question);
    const warnings = cached?.quiz === isQuiz ? cached.warnings : getQuestionProblems(question, isQuiz);
    validation.set(question, { quiz: isQuiz, warnings });
    return [question.key, { question, problems: !warnings.length && pendingReview.has(question.key) ? pendingWarning : warnings }];
  })), [deferredQuestions, isQuiz, pendingReview, validation]);
  const total = questions?.length ?? 0;
  const needsReview = questions?.filter((question) => checks.get(question.key)?.problems.length) ?? [];
  const typeCounts = new Map<ImportType, number>();
  const reviewPositions = new Map<string, number>();
  let priorIssues = 0;
  for (const question of questions ?? []) {
    if (question.type) typeCounts.set(question.type, (typeCounts.get(question.type) ?? 0) + 1);
    reviewPositions.set(question.key, priorIssues);
    if (checks.get(question.key)?.problems.length) priorIssues++;
  }
  const missingImages = questions?.filter((question) => question.requiresImage && !isQuestionImageUrl(question.imageUrl)).length ?? 0;
  const activeFilter = filter && typeCounts.has(filter) ? filter : "";
  const filt = tab === "issues" ? needsReview : (questions || []).filter((question) => !activeFilter || question.type === activeFilter);
  const pageSize = tab === "issues" ? ISSUE_PAGE_SIZE : PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(filt.length / pageSize));
  const activePage = Math.min(page, pages - 1);
  const ready = total - needsReview.length;
  const dirty = !!raw.trim() || !!questions || !!inputByFormat.current.json.trim() || !!inputByFormat.current.text.trim();
  const changesLocked = saving || uncertain !== null;

  const jump = useCallback((next: Tab, kind?: ImportType | "") => {
    setTab(next);
    if (kind !== undefined) setFilter(kind);
    setPage(0);
    setExpanded(null);
    setActivePasteQuestionId(null);
    list.current?.scrollTo({ top: 0 });
  }, []);

  function reset() {
    rawVersion.current++;
    inputByFormat.current = { json: "", text: "" };
    draftInput.current = null;
    previewRequest.current?.abort();
    previewRequest.current = null;
    setParsing(false);
    setReadingFile(false);
    edited.current = false;
    setRaw("");
    setFormat("json");
    setAnswerKey("");
    setLimit("");
    setQuestions(null);
    setReviewingInput(false);
    setPendingReview(new Set());
    setUploading(new Set());
    setUncertain(null);
    setNotice("");
    setError("");
    jump("issues", "");
  }

  function close() {
    if (inFlight.current || uploading.size) return;
    if (dirty && !window.confirm("Đóng cửa sổ và bỏ bộ đề chưa lưu?")) return;
    reset();
    onClose();
  }

  async function loadFile(file: File) {
    if (!/\.json$/i.test(file.name) || file.size > MAX_JSON_SIZE) {
      setError("Hãy chọn tệp .json có kích thước tối đa 1 MB.");
      return;
    }
    const version = ++rawVersion.current;
    setReadingFile(true);
    setError("");
    try {
      const content = await file.text();
      if (version !== rawVersion.current) return;
      inputByFormat.current[format] = raw;
      setRaw(content);
      setFormat("json");
      setNotice(`Đã đọc ${file.name}.`);
    } catch (cause) {
      if (version !== rawVersion.current) return;
      console.error("Unable to read question import file:", cause);
      setError("Không đọc được tệp JSON. Bạn có thể dán trực tiếp nội dung.");
    } finally {
      if (version === rawVersion.current) setReadingFile(false);
    }
  }

  function switchFormat(next: PreviewInput["format"]) {
    if (format === next) return;
    inputByFormat.current[format] = raw;
    setRaw(inputByFormat.current[next]);
    setFormat(next);
    setError("");
    setNotice("");
  }

  async function parse() {
    if (validatingInput || previewRequest.current) return;
    setError("");
    setNotice("");
    const input: PreviewInput = { raw, quiz: isQuiz, format, answerKey, limit };
    const last = draftInput.current;
    if (questions && last && raw === last.raw && format === last.format && answerKey === last.answerKey && limit === last.limit) {
      setReviewingInput(true);
      jump(needsReview.length ? "issues" : "all", "");
      return;
    }
    if (questions && edited.current && !window.confirm("Thay dữ liệu sẽ bỏ các chỉnh sửa vừa thực hiện. Tiếp tục?")) return;
    rawVersion.current++;
    const request = new AbortController();
    previewRequest.current = request;
    setParsing(true);
    let showingPreview = false;
    try {
      const preview = await runQuestionPreview(input, request.signal);
      if (request.signal.aborted) return;
      const flagged = new Set<string>();
      preview.questions.forEach((question, index) => {
        const warnings = preview.problems[index];
        validation.set(question, { quiz: isQuiz, warnings });
        if (warnings.length) flagged.add(question.key);
      });
      draftInput.current = input;
      edited.current = false;
      showingPreview = true;
      startTransition(() => {
        setQuestions(preview.questions);
        setReviewingInput(true);
        setPendingReview(flagged);
        setParsing(false);
        jump(flagged.size ? "issues" : "all", "");
      });
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Không đọc được bộ đề.");
    } finally {
      if (previewRequest.current === request) {
        previewRequest.current = null;
        if (!showingPreview) setParsing(false);
      }
    }
  }

  const update = useCallback((key: string, change: Partial<ReviewQuestion>, answerChanged = false) => {
    edited.current = true;
    setQuestions((current) => current?.map((question) => question.key === key ? {
      ...question, ...change, reviewed: false, answerChanged: answerChanged || question.answerChanged,
    } : question) ?? null);
    setError("");
  }, []);

  const onImage = useCallback((key: string, imageUrl: string) => update(key, { imageUrl }), [update]);
  const setUploadState = useCallback((key: string, busy: boolean) => {
    setUploading((current) => {
      const next = new Set(current);
      if (busy) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const remove = useCallback((key: string) => {
    if (!window.confirm("Bỏ câu hỏi này khỏi bộ đề nhập?")) return;
    edited.current = true;
    setQuestions((current) => current?.filter((question) => question.key !== key) ?? null);
    setActivePasteQuestionId(null);
    setError("");
  }, []);

  const markReviewed = useCallback((key: string) => {
    edited.current = true;
    setQuestions((current) => current?.map((question) => {
      if (question.key !== key || getQuestionProblems(question, isQuiz).some((item) => item.required)) return question;
      return { ...question, reviewed: true, answerChanged: false };
    }) ?? null);
    setPendingReview((current) => new Set([...current].filter((id) => id !== key)));
    setActivePasteQuestionId(null);
    setError("");
  }, [isQuiz]);

  const requestReview = useCallback((key: string, index: number) => {
    setPendingReview((current) => new Set([...current, key]));
    jump("issues");
    setPage(Math.floor(Math.max(index, 0) / ISSUE_PAGE_SIZE));
    setError("");
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-image-question="${key}"]`)?.focus());
  }, [jump]);

  const toggleExpanded = useCallback((key: string) => {
    setExpanded((current) => current === key ? null : key);
    setActivePasteQuestionId(null);
  }, []);

  async function save() {
    if (inFlight.current || !questions?.length || uploading.size || checkingEdits || needsReview.length) return;
    const attempt = uncertain ?? {
      body: JSON.stringify({ ...serializeQuestionImport(questions), batchId: crypto.randomUUID() }),
      count: questions.length,
    };
    inFlight.current = true;
    setSaving(true);
    setError("");
    let acknowledged: { count: number; snapshot?: Question[] } | undefined;
    try {
      const response = await fetch(`/api/admin/assignments/${encodeURIComponent(assignmentId)}/ai-save`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: attempt.body, signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status >= 500) throw new Error(result.error);
        setUncertain(null);
        setError(result.error || "Không lưu được bộ đề. Kiểm tra rồi thử lại.");
        return;
      }
      if (result.ok !== true || result.count !== attempt.count) throw new Error("Invalid import receipt");
      const snapshot = Array.isArray(result.questions) ? result.questions as Question[] : undefined;
      acknowledged = { count: result.count, snapshot };
    } catch (cause) {
      console.error("Question import save failed:", cause);
      setUncertain(attempt);
      setError("Chưa xác nhận được kết quả lưu. Bộ đề vẫn được giữ. Bấm Thử lưu lại để kiểm tra và tránh lưu trùng.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
    if (acknowledged) {
      reset();
      onClose();
      onSuccess(`Đã lưu ${acknowledged.count} câu hỏi thành công.`, acknowledged.snapshot);
    }
  }

  if (!mounted || !isOpen) return null;

  return createPortal(
    <dialog ref={dialog} aria-labelledby="question-import-title"
      className="m-auto max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-slate-900 backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm dark:text-slate-100 sm:w-[min(96vw,80rem)]"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden border border-white/40 bg-[#f5f5f7] shadow-2xl dark:border-white/10 dark:bg-[#121214] sm:h-[94dvh] sm:rounded-[2rem]">
        <header className="border-b border-slate-200 bg-white px-3.5 pt-3 dark:border-white/10 dark:bg-[#1d1d1f] sm:px-6 sm:pt-4">
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 id="question-import-title" ref={title} tabIndex={-1} className="flex items-center gap-2 text-base font-bold tracking-tight outline-none sm:text-xl">
              {isQuiz ? <Zap className="size-5 shrink-0 text-[#0066cc] dark:text-blue-300" aria-hidden />
                : <Sparkles className="size-5 shrink-0 text-[#0066cc] dark:text-blue-300" aria-hidden />}
              {reviewing ? "Kiểm tra trước khi thêm" : isQuiz ? "Nhập câu hỏi Quiz" : "Nhập câu hỏi từ JSON"}
            </h2>
            <Button type="button" variant="ghost" size="icon" aria-label="Đóng cửa sổ nhập bộ đề" disabled={saving || uploading.size > 0} onClick={close}><X className="size-5" /></Button>
          </div>
          {reviewing && <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 sm:text-sm" aria-label="Thống kê bộ đề">
              <strong>{total} câu</strong>
              {Object.entries(QUESTION_TYPES).map(([type, label]) => {
                const count = typeCounts.get(type as ImportType);
                return count ? <span key={type}>{label} {count}</span> : null;
              })}
              <span className={needsReview.length ? "font-semibold text-amber-800 dark:text-amber-300" : "font-semibold text-emerald-800 dark:text-emerald-300"}>
                {needsReview.length ? `${needsReview.length} cần kiểm tra` : "Sẵn sàng thêm"}
              </span>
              <span role="progressbar" aria-label="Số câu đã hợp lệ" aria-valuemin={0} aria-valuenow={ready} aria-valuemax={Math.max(total, 1)}
                className="h-2 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-white/15 sm:w-36">
                <span className="block h-full rounded-full bg-[#0066cc] transition-[width] dark:bg-blue-400" style={{ width: `${total ? 100 * ready / total : 0}%` }} />
              </span>
            </div>
            <div role="tablist" aria-label="Kiểm tra bộ đề" className="mt-2 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-white/5" onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const target = tab === "issues" ? "all" : "issues";
              jump(target);
              document.getElementById(`import-tab-${target}`)?.focus();
            }}>
              {([["issues", "Cần kiểm tra", needsReview.length], ["all", "Toàn bộ đề", total]] as const).map(([key, label, count]) => (
                <button type="button" key={key} id={`import-tab-${key}`} role="tab" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} aria-controls="question-import-panel"
                  onClick={() => jump(key)} className={`min-h-9 rounded-xl px-2 text-xs font-semibold sm:text-sm ${tab === key ? "bg-white text-[#0066cc] shadow-sm dark:bg-[#29292c] dark:text-blue-300" : ""}`}>
                  {label} <span className="tabular-nums">({count})</span>
                </button>
              ))}
            </div>
          </>}
          <div className="h-2" />
        </header>

        {reviewing ? (
          <div id="question-import-panel" role="tabpanel" aria-labelledby={`import-tab-${tab}`} ref={list}
            className="space-y-3 overflow-y-auto overscroll-contain p-3.5 sm:px-6 sm:py-4">
            {tab === "all" && <label className="flex w-fit items-center gap-2 text-xs font-semibold sm:text-sm">
              Loại câu hỏi
              <select className="min-h-10 rounded-full border border-slate-200 bg-white px-3 dark:border-white/15 dark:bg-[#1d1d1f]"
                value={activeFilter} onChange={(event) => jump("all", event.target.value as ImportType | "")}>
                <option value="">Tất cả ({total})</option>
                {Object.entries(QUESTION_TYPES).map(([key, label]) => {
                  const count = typeCounts.get(key as ImportType);
                  return count ? <option key={key} value={key}>{label} ({count})</option> : null;
                })}
              </select>
            </label>}
            {filt.slice(activePage * pageSize, (activePage + 1) * pageSize).map((question) => (
              <QuestionImportCard key={question.key} question={question} problems={checks.get(question.key)?.problems ?? noProblems}
                reviewIndex={tab === "all" ? reviewPositions.get(question.key) ?? 0 : 0}
                expanded={expanded === question.key} inlineReview={tab === "issues"} activePaste={activePasteQuestionId === question.key}
                uploading={uploading.has(question.key)} disabled={changesLocked} checking={checkingEdits && checks.get(question.key)?.question !== question} quiz={isQuiz} onExpand={toggleExpanded}
                onUpdate={update} onRemove={remove} onRequestReview={requestReview} onReviewed={markReviewed} onPasteFocus={setActivePasteQuestionId}
                onUploadState={setUploadState} onImage={onImage} />
            ))}
            {!filt.length && <p className="rounded-2xl bg-white p-5 text-sm text-slate-600 dark:bg-[#1d1d1f] dark:text-slate-300">
              {tab === "issues" ? "Không còn câu nào cần kiểm tra." : "Không có câu hỏi trong danh sách này."}
              {tab === "issues" && total > 0 && (
                <Button type="button" variant="outline" size="sm" className="ml-2" onClick={() => jump("all", "")}>
                  Xem đề để kiểm tra hoặc bổ sung ảnh
                </Button>
              )}
            </p>}
            {pages > 1 && <nav aria-label="Trang danh sách câu hỏi" className="flex items-center justify-between gap-2 py-1">
              <Button type="button" variant="outline" size="sm" disabled={activePage === 0} onClick={() => {
                setPage(activePage - 1); setExpanded(null); setActivePasteQuestionId(null); list.current?.scrollTo({ top: 0 });
              }}>Trang trước</Button>
              <span className="text-xs">Trang {activePage + 1}/{pages}</span>
              <Button type="button" variant="outline" size="sm" disabled={activePage + 1 === pages} onClick={() => {
                setPage(activePage + 1); setExpanded(null); setActivePasteQuestionId(null); list.current?.scrollTo({ top: 0 });
              }}>Trang sau</Button>
            </nav>}
          </div>
        ) : (
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3.5 sm:px-6 sm:py-4">
            {isQuiz && <div className="flex flex-wrap gap-2" role="group" aria-label="Định dạng nhập Quiz">
              {([["json", "JSON bộ đề"], ["text", "Văn bản A–D"]] as const).map(([kind, label]) => (
                <Button key={kind} type="button" size="sm" variant={format === kind ? "brand" : "outline"}
                  aria-pressed={format === kind} disabled={validatingInput} onClick={() => switchFormat(kind)}>
                  {label}
                </Button>
              ))}
            </div>}
            <div className="flex flex-wrap gap-2">
              {format === "json" &&
              <Button type="button" variant="outline" size="sm" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(QUESTION_IMPORT_PROMPT + (isQuiz ? "\nĐây là Quiz. Tất cả câu phải dùng type mcq." : ""));
                  setError("");
                  setNotice("Đã sao chép prompt.");
                } catch {
                  setError("Không sao chép được. Hãy cấp quyền clipboard và thử lại.");
                }
              }}><ClipboardCopy className="mr-1.5 size-4" />Sao chép prompt cho AI</Button>}
              {format === "json" && <Button type="button" variant="outline" size="sm" loading={readingFile} disabled={parsing} onClick={() => fileInput.current?.click()}>
                {!readingFile && <FileUp className="mr-1.5 size-4" />}Chọn tệp .json
              </Button>}
              <input ref={fileInput} type="file" accept=".json,application/json" aria-label="Tải tệp JSON" className="hidden" onChange={(event) => {
                const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void loadFile(file);
              }} />
              <Button type="button" size="sm" variant="ghost" disabled={!raw || validatingInput} onClick={() => { inputByFormat.current[format] = ""; setRaw(""); setError(""); setNotice(""); }}>Xóa nội dung</Button>
            </div>
            {format === "json" && <p id="question-import-hint" className="text-sm text-slate-600 dark:text-slate-300">
              Dán bộ đề hoặc chọn tệp .json, tối đa 100 câu và 1 MB. {isQuiz && "Quiz dùng câu trắc nghiệm A–D."}
            </p>}
            <label htmlFor="question-import-json" className="text-sm font-semibold">{format === "json" ? "JSON bộ đề" : "Câu hỏi trắc nghiệm"}</label>
            <textarea id="question-import-json" spellCheck={false} value={raw} readOnly={validatingInput} aria-describedby={format === "json" ? "question-import-hint" : undefined}
              onChange={(event) => { setRaw(event.target.value); setError(""); setNotice(""); }}
              placeholder={format === "json" ? "Dán JSON dbaq-lms-v1 hoặc khối Markdown JSON…" : "Câu 1. …\nA. …\nB. …\nC. …\nD. …"}
              className="min-h-40 flex-1 resize-none rounded-2xl border border-slate-200 bg-white p-3 font-mono text-sm outline-none focus:border-[#0066cc] focus:ring-2 focus:ring-blue-500/25 dark:border-white/15 dark:bg-black/25" />
            {format === "text" && <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
              <label className="text-sm font-semibold">Bảng đáp án (tùy chọn)
                <textarea className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent p-2 text-sm dark:border-white/15"
                  value={answerKey} readOnly={parsing} rows={2} placeholder="1. A, 2. C, …" onChange={(event) => setAnswerKey(event.target.value)} />
              </label>
              <label className="text-sm font-semibold">Số câu đầu để nhập
                <input className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent p-2 text-sm dark:border-white/15"
                  type="number" min={1} max={100} value={limit} readOnly={parsing} placeholder="Tất cả" onChange={(event) => setLimit(event.target.value)} />
              </label>
            </div>}
            {parsing && <p role="status" className="text-sm text-[#0066cc] dark:text-blue-300">Đang đọc và kiểm tra bộ đề…</p>}
            {notice && <p role="status" className="text-xs text-slate-600 dark:text-slate-300">{notice}</p>}
          </div>
        )}

        <footer className="space-y-2 border-t border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#1d1d1f] sm:px-6">
          {error && <p role="alert" className="max-h-24 overflow-auto rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {reviewing ? <>
              <p aria-live="polite" className="text-xs text-slate-600 dark:text-slate-300">
                {checkingEdits ? "Đang kiểm tra thay đổi…" : missingImages ? `Còn ${missingImages} câu thiếu ảnh.`
                  : needsReview.length ? `Còn ${needsReview.length} câu cần kiểm tra.`
                  : `${total} câu sẽ được thêm vào cuối ${isQuiz ? "Quiz" : "bài tập"}.`}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" disabled={changesLocked || uploading.size > 0} onClick={() => {
                  setActivePasteQuestionId(null); setError(""); setReviewingInput(false);
                }}>Sửa dữ liệu nguồn</Button>
                <Button type="button" variant="brand" size="sm" loading={saving}
                  disabled={!total || uploading.size > 0 || checkingEdits || (tab === "issues" && needsReview.length > 0)} onClick={() => {
                  if (!uncertain && needsReview.length) {
                    jump("issues", "");
                    requestAnimationFrame(() => document.getElementById("import-tab-issues")?.focus());
                  } else void save();
                }}>
                  {saving ? "Đang lưu…" : uncertain ? "Thử lưu lại" : tab === "all" && needsReview.length ? "Tới câu cần kiểm tra" : `Thêm ${total} câu`}
                </Button>
              </div>
            </> : <div className="ml-auto flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={close}>Đóng</Button>
              {questions && <Button type="button" variant="outline" size="sm" disabled={validatingInput} onClick={() => {
                const previous = draftInput.current;
                if (!previous) return;
                rawVersion.current++; setRaw(previous.raw); setFormat(previous.format); setAnswerKey(previous.answerKey); setLimit(previous.limit);
                setReviewingInput(true); setError(""); setNotice("");
                jump(needsReview.length ? "issues" : "all", "");
              }}>Tiếp tục kiểm tra bản hiện tại</Button>}
              <Button type="button" variant="brand" size="sm" loading={parsing} disabled={!raw.trim() || readingFile} onClick={() => void parse()}>Xem trước bộ đề</Button>
            </div>}
          </div>
        </footer>
      </div>
    </dialog>,
    document.body
  );
}
