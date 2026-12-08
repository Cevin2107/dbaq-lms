import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const adminPageStyle = "admin-page mx-auto w-full min-w-0 max-w-[1440px] space-y-5 px-4 py-5 pb-20 sm:space-y-6 sm:px-6 sm:pt-7 md:px-8 lg:pb-8";

export function AdminPageHeader({ title, description, actions, back, onBack }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  onBack?: () => boolean;
}) {
  return (
    <header className="space-y-2 border-b border-slate-200 pb-4 dark:border-white/10 sm:pb-5">
      {back && (
        <Link href={back.href} onClick={(event) => {
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && onBack?.() === false) event.preventDefault();
        }} className="inline-flex min-h-9 items-center gap-2 rounded-full text-sm font-medium text-slate-600 hover:text-[#0066cc] dark:text-slate-400 dark:hover:text-blue-300">
          <ArrowLeft className="size-4" aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="min-w-0 max-w-3xl flex-[1_1_18rem]">
          <h1 className="break-words text-2xl font-bold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-3xl">{title}</h1>
          {description && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>}
        </div>
        {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
