import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function AdminCardHeader({ title, description, icon, actions, badge, titleId, heading: Heading = "h2", divided = false, className }: {
  title: ReactNode;
  description?: ReactNode;
  icon: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
  titleId?: string;
  heading?: "h2" | "h3";
  divided?: boolean;
  className?: string;
}) {
  return (
    <header className={cn("flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-3",
      divided && "border-b border-slate-200 pb-4 dark:border-white/10", className)}>
      <div className="flex min-w-0 flex-[1_1_12rem] items-start gap-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-[1.25rem] bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300 [&>svg]:size-5">
          {icon}
        </span>
        <div className="min-w-0 self-center">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Heading id={titleId} className="min-w-0 break-words text-base font-bold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-lg">{title}</Heading>
            {badge}
          </div>
          {description && <div className="mt-1 text-sm leading-snug text-slate-600 dark:text-slate-400">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
