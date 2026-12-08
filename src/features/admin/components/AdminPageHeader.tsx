import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { adminSections, type AdminSection } from "./adminSections";
import { cn } from "@/lib/utils";

export const adminPageStyle = "admin-page mx-auto w-full min-w-0 max-w-[1440px] space-y-5 px-4 py-5 pb-20 sm:space-y-6 sm:px-6 sm:pt-7 md:px-8 lg:pb-8";

export function AdminPageHeader({ section, title, description, actions, back, onBack }: {
  section: AdminSection;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  onBack?: () => boolean;
}) {
  const { icon: Icon, title: sectionTitle, description: sectionDescription } = adminSections[section];
  const subtitle = description ?? sectionDescription;
  return (
    <header className="space-y-3 rounded-[2rem] border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80 sm:p-6">
      {back && (
        <Link href={back.href} onClick={(event) => {
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && onBack?.() === false) event.preventDefault();
        }} className="inline-flex min-h-9 items-center gap-2 rounded-full text-sm font-medium text-slate-600 hover:text-[#0066cc] dark:text-slate-400 dark:hover:text-blue-300">
          <ArrowLeft className="size-4" aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 max-w-3xl flex-[1_1_16rem] items-center gap-3 sm:gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-[1.25rem] bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300 sm:size-12">
            <Icon aria-hidden className="size-5 sm:size-6" />
          </span>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-3xl">{title ?? sectionTitle}</h1>
            {subtitle && <p className="mt-1 text-sm leading-snug text-slate-600 dark:text-slate-400">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export const adminTabNavStyle = "grid gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1 backdrop-blur-xl dark:border-white/10 dark:bg-white/5";

export function adminTabStyle(current: boolean) {
  return cn("flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-2 text-center text-xs font-semibold transition-colors sm:px-3 sm:text-sm",
    current ? "bg-white text-[#0066cc] shadow-sm dark:bg-[#2a2a2c] dark:text-blue-300" : "text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-white/10");
}
