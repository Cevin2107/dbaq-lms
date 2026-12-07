import { startTransition, useEffect, useRef, useState, type ReactNode } from "react";

export function QuestionBodyOnScreen({ children, defer, excerpt }: { children: ReactNode; defer: boolean; excerpt: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!defer || seen || !container.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    let reveal: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      clearTimeout(reveal);
      if (!entries.at(-1)?.isIntersecting) return;
      // Passing cards during a fast scroll do not need to render their formulas.
      reveal = setTimeout(() => {
        observer.disconnect();
        startTransition(() => setSeen(true));
      }, 90);
    }, { rootMargin: "250px" });
    observer.observe(container.current);
    return () => {
      clearTimeout(reveal);
      observer.disconnect();
    };
  }, [defer, seen]);

  return <div ref={container} className="min-w-0 flex-1 pr-4">
    {!defer || seen ? children : <div className="min-h-40 break-words pt-1 text-sm text-slate-500 dark:text-slate-300">
      {excerpt.length > 160 ? `${excerpt.slice(0, 157)}…` : excerpt}
    </div>}
  </div>;
}
