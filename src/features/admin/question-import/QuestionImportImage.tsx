import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { ImagePlus, Upload, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { isQuestionImageUrl, type ReviewQuestion } from "./schema";

export function QuestionImportImage({ question, active, disabled, uploading, onFocusChange, onUploadState, onImage }: {
  question: ReviewQuestion;
  active: boolean;
  disabled: boolean;
  uploading: boolean;
  onFocusChange: (key: string | null) => void;
  onUploadState: (key: string, uploading: boolean) => void;
  onImage: (key: string, url: string) => void;
}) {
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [zoomed, setZoomed] = useState(false);
  const inFlight = useRef(false);
  const inputId = useId();
  const image = preview || (isQuestionImageUrl(question.imageUrl) ? question.imageUrl : "");
  const missing = question.requiresImage && !image;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function upload(file: File) {
    if (disabled || uploading || inFlight.current) return;
    if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || !file.size || file.size > 10 * 1024 * 1024) {
      setError("Hãy chọn ảnh hợp lệ, tối đa 10 MB.");
      return;
    }
    inFlight.current = true;
    setPreview(URL.createObjectURL(file));
    setError("");
    onUploadState(question.key, true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/admin/upload-image", { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
      const result = await response.json();
      if (!response.ok || !isQuestionImageUrl(result.url)) {
        throw new Error(typeof result.error === "string" ? result.error : "Máy chủ chưa trả về đường dẫn ảnh.");
      }
      onImage(question.key, result.url);
    } catch (cause) {
      console.error("Question image upload failed:", cause);
      setError("Chưa tải được ảnh. Chọn hoặc dán lại ảnh để thử lại.");
    } finally {
      setPreview("");
      onUploadState(question.key, false);
      inFlight.current = false;
    }
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    event.preventDefault();
    if (disabled || uploading || inFlight.current) return;
    const { files, items } = event.clipboardData;
    const file = Array.from(files).find((entry) => entry.type.startsWith("image/"))
      ?? Array.from(items).find((item) => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (file) {
      void upload(file);
    } else {
      setError("Clipboard chưa có ảnh. Hãy sao chép ảnh rồi dán lại, hoặc bấm Chọn ảnh.");
    }
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    const file = Array.from(event.dataTransfer.files).find((file) => file.type.startsWith("image/"));
    if (!file) return;
    event.preventDefault();
    void upload(file);
  }

  return (
    <div className="space-y-2">
      <div onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); }}
        onDrop={drop}
        className={`relative rounded-2xl border-2 border-dashed px-3 py-3 transition-colors ${active
          ? "border-[#0066cc] bg-blue-50 ring-2 ring-blue-500/30 dark:bg-blue-950/40"
          : missing ? "border-amber-400 bg-amber-50 dark:border-amber-500/60 dark:bg-amber-950/25"
          : "border-slate-200 bg-slate-50 dark:border-white/15 dark:bg-white/5"}`}>
        <p className="flex items-center gap-2 text-sm font-semibold"><ImagePlus className="size-4" aria-hidden />
          {active ? `Đang nhận ảnh cho câu ${question.number} – Nhấn Ctrl + V hoặc Cmd + V` : `Dán ảnh vào câu ${question.number}`}
        </p>
        <p id={inputId + "-paste-hint"} className="mt-1 text-xs text-slate-600 dark:text-slate-400">Chọn vùng này để dán ảnh hoặc kéo ảnh vào đây.</p>
        {missing && question.source && <p className="mt-1 break-words text-xs text-amber-900 dark:text-amber-200">Nguồn ảnh · {question.source}</p>}
        <textarea data-image-question={question.key} aria-label={`Dán ảnh vào câu ${question.number}`}
          aria-describedby={inputId + "-paste-hint"} autoComplete="off" spellCheck={false} inputMode="none"
          disabled={disabled} value="" onChange={() => {}} onPaste={paste}
          onFocus={() => onFocusChange(question.key)} onBlur={() => onFocusChange(null)}
          className="absolute inset-0 h-full w-full cursor-text resize-none rounded-2xl border-0 bg-transparent p-0 text-transparent caret-transparent outline-none" />
      </div>
      {image && (
        <button type="button" onClick={() => setZoomed((value) => !value)} aria-label={zoomed ? "Thu nhỏ ảnh" : "Phóng to ảnh"}
          aria-expanded={zoomed} className="relative block max-w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
          <img src={image} alt={`Ảnh câu ${question.number}`} className={`max-w-full object-contain ${zoomed ? "max-h-[60vh]" : "max-h-48"}`} />
          <ZoomIn className="absolute bottom-2 right-2 size-7 rounded-full bg-white p-1 text-slate-900 shadow" aria-hidden />
        </button>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input id={inputId} type="file" className="hidden" accept="image/*" disabled={disabled || uploading} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }} />
        <Button type="button" variant="outline" size="sm" loading={uploading} disabled={disabled}
          onClick={() => document.getElementById(inputId)?.click()}>
          {!uploading && <Upload className="mr-1.5 size-4" aria-hidden />}
          {uploading ? "Đang tải ảnh…" : image ? "Thay ảnh" : "Chọn ảnh"}
        </Button>
        {question.imageUrl && <Button type="button" variant="ghost" size="sm" disabled={disabled || uploading}
          onClick={() => { onImage(question.key, ""); setError(""); setZoomed(false); }}>Xóa ảnh</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}
