import { cn } from "@/lib/utils";

export function PanelLoading({
  label, appearance = "list", className, rows = 3,
}: {
  label: string;
  appearance?: "list" | "grid";
  className?: string;
  rows?: number;
}) {
  const grid = appearance === "grid";
  return (
    <div role="status" className={cn("min-w-0", className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden className={cn("grid gap-3 motion-safe:animate-pulse", grid && "sm:grid-cols-2 lg:grid-cols-3")}>
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="flex gap-4 rounded-[2rem] border border-slate-200/80 bg-white p-4 dark:border-white/10 dark:bg-[#1d1d1f] sm:p-5">
            <div className={cn("shrink-0 rounded-2xl bg-slate-200 dark:bg-white/10", grid ? "h-20 w-14" : "size-10")} />
            <div className="min-w-0 flex-1 space-y-3 pt-1">
              <div className="h-3 w-2/3 rounded-full bg-slate-200 dark:bg-white/10" />
              <div className="h-2.5 w-1/2 rounded-full bg-slate-100 dark:bg-white/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
