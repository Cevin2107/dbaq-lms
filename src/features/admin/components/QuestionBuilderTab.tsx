import { WorkImage } from "@/components/WorkImage";
import { useConfirmation } from "@/components/ui/Confirmation";
import React, { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { AdminCardHeader } from "./AdminCardHeader";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { countActualQuestions } from "@/lib/utils";
import { AiGeneratorModal } from "./AiGeneratorModal";
import { AutoQuizImportModal } from "./AutoQuizImportModal";
import { QuestionEditorModal } from "./QuestionEditorModal";
import { ArrowDown, ArrowUp, ArrowDownUp, GripVertical, Plus, Settings2, Trash2, Edit2, CheckCircle2, Zap } from "lucide-react";
import Toast from "@/components/Toast";
import { MathText } from "@/components/MathText";
import { broadcastQuestionsUpdate } from "@/lib/broadcastQuestions";
import { QUESTION_TYPES, type ImportType } from "../question-import/schema";
import { sortQuestionsByType, STANDARD_QUESTION_ORDER } from "./questionOrder";
import { QuestionBodyOnScreen } from "./QuestionBodyOnScreen";
import type { Assignment, Question } from "@/lib/types";
import { ExamExportButton } from "./ExamExportButton";

export function QuestionBuilderTab({ assignment, initialQuestions, isQuiz = false }: { assignment: Assignment; initialQuestions: Question[]; isQuiz?: boolean }) {
  const askConfirmation = useConfirmation();
  const assignmentId = assignment.id;
  const [questions, setQuestions] = useState<any[]>(initialQuestions);
  const [showAiModal, setShowAiModal] = useState(false);
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<any | null>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [autoScrollInterval, setAutoScrollInterval] = useState<NodeJS.Timeout | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);
  const [groupOrder, setGroupOrder] = useState<ImportType[] | null>(null);
  const [reordering, setReordering] = useState(false);
  const [syncingImport, setSyncingImport] = useState(false);
  const reorderInFlight = useRef(false);
  const queryClient = useQueryClient();
  const refreshVersion = useRef(0);

  const refreshQuestions = useCallback(async (signal?: AbortSignal, failureMessage = "Không thể tải danh sách câu hỏi") => {
    const version = ++refreshVersion.current;
    try {
      const res = await fetch(`/api/admin/questions?assignmentId=${encodeURIComponent(assignmentId)}`, {
        cache: "no-store", signal: signal ?? AbortSignal.timeout(12_000),
      });
      if (!res.ok) throw new Error("Failed to fetch questions");
      const data = await res.json();
      if (!Array.isArray(data.questions)) throw new Error("Invalid question list");
      if (signal?.aborted || version !== refreshVersion.current) return false;
      setQuestions(data.questions);
      queryClient.setQueryData(["admin-questions", assignmentId], data.questions);
      return true;
    } catch (error) {
      if (!signal?.aborted && version === refreshVersion.current) {
        console.error("Error refreshing admin questions:", error);
        setToast({ message: failureMessage, type: "error" });
      }
      return false;
    }
  }, [assignmentId, queryClient]);

  useEffect(() => {
    const controller = new AbortController();
    void refreshQuestions(controller.signal);
    return () => controller.abort();
  }, [refreshQuestions]);

  const handleAutoSave = (message: string, snapshot?: Question[]) => {
    setToast({ message, type: "success" });
    if (snapshot) {
      refreshVersion.current++;
      startTransition(() => {
        setQuestions(snapshot);
        queryClient.setQueryData(["admin-questions", assignmentId], snapshot);
      });
    } else {
      setSyncingImport(true);
      void refreshQuestions(undefined, `${message} Chưa tải được danh sách. Hãy mở lại tab Soạn câu hỏi.`)
        .finally(() => setSyncingImport(false));
    }
  };

  // Cleanup auto-scroll interval on unmount
  useEffect(() => {
    return () => {
      if (autoScrollInterval) {
        clearInterval(autoScrollInterval);
      }
    };
  }, [autoScrollInterval]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    
    // Get cursor position relative to viewport
    const cursorY = e.clientY;
    const viewportHeight = window.innerHeight;
    const scrollThreshold = 100; // pixels from edge
    const scrollSpeed = 10; // pixels per interval
    
    // Clear existing interval
    if (autoScrollInterval) {
      clearInterval(autoScrollInterval);
      setAutoScrollInterval(null);
    }
    
    // Scroll up if near top
    if (cursorY < scrollThreshold) {
      const interval = setInterval(() => {
        window.scrollBy(0, -scrollSpeed);
      }, 16); // ~60fps
      setAutoScrollInterval(interval);
    }
    // Scroll down if near bottom
    else if (cursorY > viewportHeight - scrollThreshold) {
      const interval = setInterval(() => {
        window.scrollBy(0, scrollSpeed);
      }, 16);
      setAutoScrollInterval(interval);
    }
  };

  const handleDragEnd = () => {
    if (autoScrollInterval) {
      clearInterval(autoScrollInterval);
      setAutoScrollInterval(null);
    }
  };

  const availableGroups = STANDARD_QUESTION_ORDER.filter((type) => questions.some((question) => question.type === type));
  const sortGroups = groupOrder ? [
    ...groupOrder.filter((type) => availableGroups.includes(type)),
    ...availableGroups.filter((type) => !groupOrder.includes(type)),
  ] : [];
  const groupedQuestions = groupOrder ? sortQuestionsByType(questions, sortGroups) : questions;
  const hasNewOrder = groupedQuestions.some((question, index) => question.id !== questions[index].id);
  const questionNumbers = new Map(groupedQuestions.filter((question) => question.type !== "section")
    .map((question, index) => [question.id, index + 1]));

  const moveGroup = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= sortGroups.length) return;
    const next = [...sortGroups];
    [next[index], next[target]] = [next[target], next[index]];
    setGroupOrder(next);
  };

  const handleDrop = async (targetId: string) => {
    if (reorderInFlight.current || groupOrder || !draggedId || draggedId === targetId) return;
    const oldIndex = questions.findIndex(q => q.id === draggedId);
    const newIndex = questions.findIndex(q => q.id === targetId);
    if (oldIndex === -1 || newIndex === -1) return;

    const newArr = [...questions];
    const [moved] = newArr.splice(oldIndex, 1);
    newArr.splice(newIndex, 0, moved);
    await persistOrder(newArr);
  };

  const persistOrder = async (ordered: typeof questions) => {
    if (reorderInFlight.current) return;
    reorderInFlight.current = true;
    setReordering(true);
    try {
      const res = await fetch("/api/admin/questions/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId,
          orderedIds: ordered.map(q => q.id),
          expectedIds: questions.map(q => q.id),
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        const refreshed = res.status === 409 && await refreshQuestions();
        setToast({ message: res.status === 409 && !refreshed
          ? "Bộ câu hỏi vừa thay đổi. Hãy mở lại tab Soạn câu hỏi."
          : result.error || "Chưa lưu được thứ tự câu hỏi.", type: "error" });
        return;
      }
      setQuestions(ordered.map((question, index) => ({ ...question, order: index + 1 })));
      setGroupOrder(null);
      void broadcastQuestionsUpdate(assignmentId);
      const refreshed = await refreshQuestions();
      setToast(refreshed ? { message: "Đã lưu thứ tự câu hỏi.", type: "success" }
        : { message: "Đã lưu thứ tự. Mở lại tab Soạn câu hỏi để xem điểm cập nhật.", type: "error" });
    } catch (error) {
      console.error("Question reorder failed:", error);
      setToast({ message: "Chưa xác nhận được thứ tự. Hãy thử lại.", type: "error" });
    } finally {
      setReordering(false);
      reorderInFlight.current = false;
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await askConfirmation("Xóa câu hỏi này?"))) return;
    try {
      const res = await fetch(`/api/admin/questions/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Xóa thất bại");
      broadcastQuestionsUpdate(assignmentId);
      setToast({ message: "Xóa thành công", type: "success" });
      refreshQuestions();
    } catch (e) {
      setToast({ message: "Lỗi khi xóa", type: "error" });
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!(await askConfirmation(`Xóa ${selectedIds.size} câu hỏi đã chọn?`))) return;
    
    setIsDeletingBulk(true);
    try {
      const res = await fetch(`/api/admin/questions`, { 
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignmentId,
          questionIds: Array.from(selectedIds)
        })
      });
      if (!res.ok) throw new Error("Xóa thất bại");
      broadcastQuestionsUpdate(assignmentId);
      setToast({ message: `Đã xóa ${selectedIds.size} câu hỏi`, type: "success" });
      setSelectedIds(new Set());
      setIsSelectionMode(false);
      refreshQuestions();
    } catch (e) {
      setToast({ message: "Lỗi khi xóa hàng loạt", type: "error" });
    } finally {
      setIsDeletingBulk(false);
    }
  };

  const toggleSelection = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === questions.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(questions.map(q => q.id)));
    }
  };

  return (
    <div className="space-y-6">
      <AdminCardHeader title={isQuiz ? "Bộ câu hỏi Quiz" : "Bộ câu hỏi bài tập"} icon={isQuiz ? <Zap /> : <Settings2 />}
        className="rounded-[2rem] border border-white/80 bg-white/80 p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#18181b]/80 sm:p-6"
        description={<>
          <p>{countActualQuestions(questions)} câu hỏi · {questions.length - countActualQuestions(questions)} ghi chú</p>
          {syncingImport && <p role="status" className="mt-1 text-[#0066cc] dark:text-blue-300">Đang cập nhật danh sách câu hỏi…</p>}
        </>} actions={isSelectionMode ? (
            <>
              <Button variant="outline" size="sm" onClick={() => { setIsSelectionMode(false); setSelectedIds(new Set()); }} className="rounded-full text-xs font-semibold px-4 py-2">
                 Hủy
              </Button>
              <Button variant="outline" size="sm" onClick={toggleSelectAll} className="rounded-full text-xs font-semibold px-4 py-2">
                 {selectedIds.size === questions.length ? "Bỏ chọn hết" : "Chọn hết"}
              </Button>
              <Button variant="destructive" size="sm" onClick={handleBulkDelete} disabled={selectedIds.size === 0 || isDeletingBulk} className="rounded-full text-xs font-semibold px-5 py-2 shadow-md shadow-red-500/20 active:scale-95 transition-all">
                 <Trash2 className="h-4 w-4 mr-1.5" /> Xóa ({selectedIds.size})
              </Button>
            </>
          ) : (
            <>
              {!isQuiz && countActualQuestions(questions) > 0 && (
                <ExamExportButton assignment={assignment} questions={questions}
                  disabled={reordering || syncingImport || groupOrder !== null}
                  onError={(message) => setToast({ message, type: "error" })} />
              )}
              {questions.length > 0 && (
                <Button variant="outline" size="sm" disabled={reordering || groupOrder !== null} onClick={() => setIsSelectionMode(true)} className="rounded-full bg-white/80 dark:bg-white/5 border-black/[0.06] dark:border-white/10 text-xs font-semibold px-4 py-2 hover:bg-black/[0.04] dark:hover:bg-white/10 active:scale-95 transition-all">
                   Chọn nhiều
                </Button>
              )}
              {availableGroups.length > 1 && <Button variant="outline" size="sm" disabled={reordering} aria-expanded={groupOrder !== null}
                aria-controls="question-order-settings" onClick={() => {
                  setToast(null);
                  setGroupOrder(groupOrder ? null : availableGroups);
                }}>
                <ArrowDownUp className="size-4" aria-hidden /> Sắp xếp câu
              </Button>}
              <Button variant="outline" size="sm" disabled={reordering || groupOrder !== null} onClick={() => { setEditingQuestion(null); setShowEditorModal(true); }} className="rounded-full bg-white/80 dark:bg-white/5 border-black/[0.06] dark:border-white/10 text-xs font-semibold px-4 py-2 hover:bg-black/[0.04] dark:hover:bg-white/10 active:scale-95 transition-all">
                 <Plus className="h-4 w-4 mr-1.5" /> Thủ công
              </Button>
              <Button variant="brand" size="sm" disabled={reordering || groupOrder !== null} onClick={() => setShowAiModal(true)} className="rounded-full bg-[#0066cc] hover:bg-[#005bb5] shadow-lg shadow-blue-500/25 px-5 py-2 text-xs font-semibold active:scale-95 transition-all duration-300 ease-spring">
                {isQuiz ? <Zap className="h-4 w-4" /> : <Settings2 className="h-4 w-4" />} Nhập bộ câu hỏi
              </Button>
            </>
          )} />

      {groupOrder && (
        <section id="question-order-settings" aria-label="Thứ tự nhóm câu hỏi" className="space-y-4 rounded-[2rem] border border-slate-200 bg-white/80 p-4 backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f] sm:p-6">
          <AdminCardHeader title="Thứ tự nhóm câu hỏi" heading="h3" icon={<ArrowDownUp />} divided actions={
            <Button variant="ghost" size="sm" disabled={reordering} onClick={() => setGroupOrder(availableGroups)}>Thứ tự mặc định</Button>
          } />
          {questions.some((question) => question.type === "section") && <p className="text-sm text-slate-600 dark:text-slate-300">
            Sắp xếp bên trong từng phần để giữ các câu hỏi cùng đoạn văn.
          </p>}
          <ol aria-label="Thứ tự các loại câu hỏi" className="space-y-2">
            {sortGroups.map((type, index) => <li key={type} className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 p-2 pl-3 dark:bg-white/5">
              <span className="text-sm font-semibold">{QUESTION_TYPES[type]} <span className="ml-1 font-normal text-slate-500 dark:text-slate-400">
                ({questions.filter((question) => question.type === type).length})
              </span></span>
              <div className="flex gap-1">
                <Button variant="outline" size="icon" disabled={reordering || index === 0} aria-label={`Đưa ${QUESTION_TYPES[type]} lên`} onClick={() => moveGroup(index, -1)}>
                  <ArrowUp className="size-4" aria-hidden />
                </Button>
                <Button variant="outline" size="icon" disabled={reordering || index === sortGroups.length - 1} aria-label={`Đưa ${QUESTION_TYPES[type]} xuống`} onClick={() => moveGroup(index, 1)}>
                  <ArrowDown className="size-4" aria-hidden />
                </Button>
              </div>
            </li>)}
          </ol>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">{hasNewOrder ? "Đang xem trước thứ tự mới." : "Các câu đã theo thứ tự này."}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={reordering} onClick={() => setGroupOrder(null)}>Hủy</Button>
              <Button variant="brand" size="sm" loading={reordering} disabled={!hasNewOrder} onClick={() => void persistOrder(groupedQuestions)}>Lưu thứ tự</Button>
            </div>
          </div>
        </section>
      )}

      <div className="space-y-4">
        {questions.length === 0 ? (
          <div className="rounded-[2.5rem] bg-white/80 dark:bg-[#18181b]/80 backdrop-blur-2xl border border-dashed border-slate-200 dark:border-white/10 p-12 text-center flex flex-col items-center justify-center">
            <div className={`h-14 w-14 rounded-2xl flex items-center justify-center font-bold mb-4 ${
              isQuiz ? "bg-purple-500/10 text-purple-600 dark:text-purple-400" : "bg-blue-500/10 text-[#0066cc] dark:text-blue-400"
            }`}>
              {isQuiz ? <Zap className="h-7 w-7" /> : <Settings2 className="h-7 w-7" />}
            </div>
            <p className="text-base font-bold text-slate-800 dark:text-slate-200">Chưa có câu hỏi nào</p>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-sm">
              {isQuiz ? "Nhập câu hỏi trắc nghiệm và đáp án từ JSON." : "Nhập cả bộ đề cùng đáp án và lời giải từ JSON."}
            </p>
            <div className="flex items-center gap-3">
                <Button variant="brand" onClick={() => setShowAiModal(true)} className="rounded-full bg-[#0066cc] hover:bg-[#005bb5] shadow-lg shadow-blue-500/25 px-6 py-2.5 text-xs font-semibold active:scale-95 transition-all">Nhập bộ câu hỏi</Button>
            </div>
          </div>
        ) : (
          groupedQuestions.map((q, index) => (
            <div 
              key={q.id} 
              className={`flex items-start p-5 sm:p-6 transition-all duration-300 ease-spring rounded-[2.25rem] border backdrop-blur-2xl ${q.type === 'section' ? 'border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/20' : 'border-white/80 dark:border-white/10 bg-white/80 dark:bg-[#18181b]/80 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4)]'} hover:shadow-md hover:border-blue-500/30 ${isSelectionMode ? 'cursor-pointer' : 'cursor-move'} ${selectedIds.has(q.id) ? 'ring-2 ring-indigo-500' : ''}`}
              draggable={!isSelectionMode && !groupOrder && !reordering}
              onDragStart={(e) => { if (!isSelectionMode && !groupOrder && !reordering) setDraggedId(q.id); else e.preventDefault(); }}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onDrop={() => handleDrop(q.id)}
              onClick={() => isSelectionMode && toggleSelection(q.id)}
            >
              {isSelectionMode ? (
                <div className="mr-4 mt-1">
                  <input type="checkbox" checked={selectedIds.has(q.id)} onChange={() => {}} className="h-5 w-5 rounded-md border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer pointer-events-none" />
                </div>
              ) : (
                <div className="mr-4 mt-1 cursor-grab text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400">
                   <GripVertical className="h-5 w-5" />
                </div>
              )}
              
              <QuestionBodyOnScreen defer={questions.length > 24 && index >= 4} excerpt={q.content || ""}>
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  {q.type !== 'section' && (
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-blue-500/10 text-[#0066cc] dark:text-blue-300 border border-blue-500/20">
                      Câu {questionNumbers.get(q.id)}
                    </span>
                  )}
                  {q.type === 'section' && <Badge variant="default">Đoạn văn / Ghi chú</Badge>}
                  {q.type === 'essay' && <Badge variant="warning">Tự luận</Badge>}
                  {q.type === 'true_false' && <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">Đúng/Sai</span>}
                  {q.type === 'short_answer' && <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-500/10 text-purple-600 dark:text-purple-300 border border-purple-500/20">Trả lời ngắn</span>}
                  {q.points > 0 && <span className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
                    {Number(q.points).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} điểm
                  </span>}
                </div>
                
                <div className="text-base font-bold text-slate-900 dark:text-slate-100 leading-relaxed max-w-full break-words overflow-hidden"><MathText text={q.content || ""} /></div>

                {(q.imageUrl || q.image_url) && <WorkImage src={q.imageUrl || q.image_url} alt="Ảnh câu hỏi" className="mt-3 w-auto max-w-full rounded-2xl border border-slate-200 dark:border-white/10 shadow-sm sm:max-w-xs" />}

                {q.type === "mcq" && q.choices && (
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs sm:text-sm">
                    {q.choices.map((c: string, i: number) => {
                      const isCorrect = String.fromCharCode(65 + i) === (q.answerKey || q.answer_key);
                      return (
                        <div key={i} className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 ${isCorrect ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-500/30 shadow-xs' : 'bg-slate-50/80 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 text-slate-700 dark:text-slate-200'}`}>
                           <span className="font-extrabold text-slate-400 dark:text-slate-500">{String.fromCharCode(65 + i)}.</span>
                           <span className="flex-1 break-words"><MathText text={c || ""} /></span>
                           {isCorrect && <CheckCircle2 className="h-4 w-4 ml-auto text-emerald-500 shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.type === "true_false" && (q.subQuestions || q.sub_questions) && (
                  <div className="mt-4 grid grid-cols-1 gap-2">
                    {(q.subQuestions || q.sub_questions).map((sq: any, i: number) => (
                      <div key={sq.id || i} className="flex justify-between items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50/80 dark:bg-white/5 border border-slate-200/60 dark:border-white/5 text-slate-700 dark:text-slate-200">
                         <div className="flex gap-2">
                           <span className="font-extrabold text-slate-400 dark:text-slate-500">{String.fromCharCode(97 + i)}.</span>
                           <span className="text-slate-800 dark:text-slate-200"><MathText text={sq.content || ""} /></span>
                         </div>
                         <Badge variant={sq.answerKey === "true" || sq.answer_key === "true" ? "success" : "destructive"} className="shrink-0 text-xs py-0.5 rounded-full">
                           {sq.answerKey === "true" || sq.answer_key === "true" ? "Đúng" : "Sai"}
                         </Badge>
                      </div>
                    ))}
                  </div>
                )}

                {q.type === "short_answer" && (
                  <div className="mt-3 flex items-center gap-2 text-xs sm:text-sm rounded-xl px-3.5 py-2.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-500/20">
                    <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Đáp án:</span>
                    <span className="break-words">
                      <MathText text={q.answerKey || q.answer_key || "(Chưa thiết lập)"} />
                    </span>
                  </div>
                )}
                {(q.importMetadata?.explanation || q.importMetadata?.source) && (
                  <details className="mt-3 text-sm text-slate-600 dark:text-slate-300" onClick={(event) => event.stopPropagation()}>
                    <summary className="w-fit cursor-pointer font-semibold">Lời giải và nguồn</summary>
                    {q.importMetadata.explanation && <div className="mt-2"><MathText text={q.importMetadata.explanation} /></div>}
                    {q.importMetadata.source && <p className="mt-2 break-words text-xs">Nguồn · {q.importMetadata.source}</p>}
                  </details>
                )}
              </QuestionBodyOnScreen>
              
              <div className="flex flex-col gap-2 shrink-0">
                 {!isSelectionMode && (
                   <>
                     <Button variant="ghost" size="icon" disabled={reordering || groupOrder !== null} className="h-8 w-8 rounded-full text-slate-400 dark:text-slate-500 hover:text-[#0066cc] dark:hover:text-blue-400 hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all" onClick={(e) => { e.stopPropagation(); setEditingQuestion(q); setShowEditorModal(true); }}>
                        <Edit2 className="h-4 w-4" />
                     </Button>
                     <Button variant="ghost" size="icon" disabled={reordering || groupOrder !== null} className="h-8 w-8 rounded-full text-slate-400 dark:text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 active:scale-95 transition-all" onClick={(e) => { e.stopPropagation(); handleDelete(q.id); }}>
                        <Trash2 className="h-4 w-4" />
                     </Button>
                   </>
                 )}
              </div>
            </div>
          ))
        )}
      </div>

      {isQuiz ? (
        <AutoQuizImportModal
          assignmentId={assignmentId}
          isOpen={showAiModal}
          onClose={() => setShowAiModal(false)}
          onSuccess={handleAutoSave}
        />
      ) : (
        <AiGeneratorModal
          assignmentId={assignmentId}
          isOpen={showAiModal}
          isQuiz={false}
          onClose={() => setShowAiModal(false)}
          onSuccess={handleAutoSave}
        />
      )}

      <QuestionEditorModal
        assignmentId={assignmentId}
        isOpen={showEditorModal}
        onClose={() => { setShowEditorModal(false); setEditingQuestion(null); }}
        onSuccess={refreshQuestions}
        editingQuestion={editingQuestion}
        isQuiz={isQuiz}
      />
      
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}
