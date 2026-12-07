"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminPageHeader, adminPageStyle } from "./AdminPageHeader";
import { OverviewTab } from "./OverviewTab";
import { QuestionBuilderTab } from "./QuestionBuilderTab";
import { StudentSessionsTab } from "./StudentSessionsTab";
import { AssignTab } from "./AssignTab";
import { MathText } from "@/components/MathText";
import { LocalTabLink } from "@/components/ui/LocalTabLink";
import { cn } from "@/lib/utils";
import type { Assignment } from "@/lib/types";
import { ArrowRight, ClipboardCheck, FileText, Settings2, Users } from "lucide-react";

const tabs = [
  { id: "overview", label: "Cài đặt bài", icon: Settings2 },
  { id: "questions", label: "Soạn câu hỏi", icon: FileText },
  { id: "assign", label: "Giao bài", icon: Users },
  { id: "students", label: "Bài nộp & chấm điểm", icon: ClipboardCheck },
] as const;

interface AssignmentDetailTabsProps {
  assignmentId: string;
  initialAssignment: Assignment;
  initialQuestions: any[];
}

export function AssignmentDetailTabs({ assignmentId, initialAssignment, initialQuestions }: AssignmentDetailTabsProps) {
  const params = useSearchParams();
  const active = tabs.find((tab) => tab.id === params.get("tab")) ?? tabs[0];
  const [assignmentDraft, setAssignmentDraft] = useState(false);
  const isQuiz = initialAssignment?.type === "QUIZ";
  const hidden = Boolean(initialAssignment.isHidden);
  const allowLeave = () => !assignmentDraft || window.confirm("Bỏ thay đổi danh sách giao bài chưa lưu?");

  return (
    <div className={adminPageStyle}>
      <AdminPageHeader title={<MathText text={initialAssignment?.title || "Chi tiết bài tập"} />}
        description={<>{isQuiz ? "Quiz" : "Bài tập"} · <span className={hidden ? "" : "text-emerald-700 dark:text-emerald-300"}>{hidden ? "Đang ẩn" : "Đang hiển thị"}</span></>}
        back={{ href: "/admin/assignments", label: "Kho bài tập" }} onBack={allowLeave} />
      <nav aria-label="Quy trình bài tập" className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1 backdrop-blur-xl dark:border-white/10 dark:bg-white/5 lg:grid-cols-4">
        {tabs.map((tab) => {
          const current = active.id === tab.id;
          const Icon = tab.icon;
          return (
            <LocalTabLink key={tab.id} href={`?tab=${tab.id}`}
              aria-current={current ? "page" : undefined}
              canLeave={allowLeave}
              className={cn("flex min-h-11 items-center gap-2 rounded-xl px-2 text-left text-xs font-semibold transition-colors sm:px-3 sm:text-sm",
                current ? "bg-white text-[#0066cc] shadow-sm dark:bg-[#2a2a2c] dark:text-blue-300" : "text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10")}>
              <Icon className="size-4 shrink-0" aria-hidden /> {tab.label}
            </LocalTabLink>
          );
        })}
      </nav>
      <div key={active.id} className="min-w-0 space-y-5 motion-safe:animate-fadeIn">
        {active.id === "overview" && <OverviewTab assignmentId={assignmentId} initialData={initialAssignment} initialQuestions={initialQuestions} />}
        {active.id === "questions" && (
          <>
            <QuestionBuilderTab assignmentId={assignmentId} initialQuestions={initialQuestions} isQuiz={isQuiz} />
            <div className="flex justify-end">
              <LocalTabLink href="?tab=assign" className="inline-flex min-h-11 items-center rounded-full bg-[#0066cc] px-4 text-sm font-semibold text-white hover:bg-[#005bb5]">
                Tiếp tục giao bài <ArrowRight className="ml-2 size-4" aria-hidden />
              </LocalTabLink>
            </div>
          </>
        )}
        {active.id === "assign" && <AssignTab key={assignmentId} assignmentId={assignmentId} hidden={hidden} onDirtyChange={setAssignmentDraft} />}
        {active.id === "students" && <StudentSessionsTab assignmentId={assignmentId} />}
      </div>
    </div>
  );
}
