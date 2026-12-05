"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, CalendarDays, FileText } from "lucide-react";
import dynamic from "next/dynamic";
import { ScheduleRegistrationPanel, type ScheduleDraft } from "@/features/schedule/ScheduleRegistrationPanel";
import { MotivationalQuoteCard } from "@/components/MotivationalQuoteCard";
import { LocalTabLink } from "@/components/ui/LocalTabLink";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { cn } from "@/lib/utils";
import tutorPortrait from "@/app/bg.jpg";

const DocumentsPanel = dynamic(() => import("@/features/documents/DocumentsPanel").then((module) => module.DocumentsPanel), {
  ssr: false,
  loading: () => <PanelLoading label="Đang tải tài liệu…" appearance="grid" />,
});

const tabs = [
  { id: "home", label: "Học tập", icon: BookOpen, href: "/" },
  { id: "schedule", label: "Lịch học", icon: CalendarDays, href: "/?tab=schedule" },
  { id: "documents", label: "Tài liệu", icon: FileText, href: "/?tab=documents" },
] as const;

export function HomeTabs({ assignments, studentId, studentName, greeting }: {
  assignments: ReactNode;
  studentId: string;
  studentName?: string;
  greeting: string;
}) {
  const params = useSearchParams();
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft | null>(null);
  const activeTab = tabs.find(({ id }) => id === params.get("tab"))?.id ?? "home";

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 px-4 pb-10 sm:space-y-6 sm:px-6 md:px-8">
      <nav aria-label="Khu vực học tập" className="grid w-full max-w-lg grid-cols-3 gap-1 rounded-2xl border border-white/60 bg-white/75 p-1 backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/85">
        {tabs.map(({ id, label, href, icon: Icon }) => (
          <LocalTabLink key={id} href={href} aria-current={activeTab === id ? "page" : undefined}
            className={cn("flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl px-1 text-sm font-semibold transition-colors",
              activeTab === id ? "bg-[#0066cc] text-white shadow-md shadow-blue-500/20" : "text-slate-600 hover:bg-blue-50 dark:text-slate-300 dark:hover:bg-white/10")}>
            <Icon className="size-4 shrink-0" aria-hidden />{label}
          </LocalTabLink>
        ))}
      </nav>

      <div key={activeTab} className="min-w-0 space-y-5 motion-safe:animate-fadeIn sm:space-y-6">
      {activeTab === "home" && (
        <>
          <section aria-labelledby="student-home-heading"
            className="relative isolate grid min-w-0 items-center gap-5 overflow-hidden rounded-[2rem] bg-[#071d3b] px-5 py-6 text-white shadow-[0_18px_50px_-24px_rgba(0,66,150,0.65)] ring-1 ring-white/10 sm:px-8 sm:py-8 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10 md:rounded-[2.5rem] lg:px-12 lg:py-9">
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_4%_0%,#154d8e_0%,transparent_55%),radial-gradient(ellipse_at_85%_110%,#075b9a_0%,transparent_59%)]" />
            <div aria-hidden className="pointer-events-none absolute -bottom-64 left-[20%] -z-10 size-[31rem] rounded-full border border-white/10 shadow-[0_0_0_2.5rem_rgba(148,207,255,0.045),0_0_0_5rem_rgba(148,207,255,0.035),0_0_0_7.5rem_rgba(148,207,255,0.025)]" />

            <figure className="relative isolate mx-auto aspect-[5/6] w-44 max-w-full overflow-hidden rounded-[1.5rem] bg-[#0b3655] shadow-2xl ring-1 ring-white/25 sm:w-48 md:order-2 md:mx-0 md:aspect-square md:w-60 md:rounded-[2rem] lg:w-72">
              <Image src={tutorPortrait} alt="" fill priority
                sizes="(min-width: 1024px) 288px, (min-width: 768px) 240px, (min-width: 640px) 192px, 176px"
                className="object-cover object-[center_34%] md:object-[center_35%]" />
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#06172e]/85 via-transparent to-transparent" />
              <figcaption className="absolute inset-x-3 bottom-3 text-center text-xs font-semibold leading-snug text-white md:bottom-4 md:[text-shadow:0_2px_8px_#06172e] lg:bottom-5">
                <span className="md:block md:text-[11px] md:font-medium md:tracking-wide md:text-sky-100">Gia sư</span>{" "}
                <span className="md:block md:text-sm md:font-bold lg:text-base">Đào Bá Anh Quân</span>
              </figcaption>
            </figure>

            <div className="min-w-0 text-center md:order-1 md:text-left">
              <h1 id="student-home-heading" className="min-w-0 break-words leading-[1.07] tracking-[-0.04em]">
                <span className="block text-xl font-medium text-blue-100 sm:text-2xl">{greeting},</span>
                <span className="mt-1 block text-[clamp(2rem,5vw,4rem)] font-bold text-white">{studentName || "bạn"}</span>
              </h1>
              <MotivationalQuoteCard />
            </div>
          </section>
            {assignments}
        </>
      )}
      {activeTab === "schedule" && <ScheduleRegistrationPanel studentId={studentId} draft={scheduleDraft} onDraftChange={setScheduleDraft} />}
      {activeTab === "documents" && <DocumentsPanel studentId={studentId} />}
      </div>
    </div>
  );
}
