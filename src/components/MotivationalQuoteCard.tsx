"use client";

import { useEffect, useState } from "react";
import { Quote as QuoteIcon } from "lucide-react";
import { MOTIVATIONAL_QUOTES } from "@/data/quotes";
import { cn } from "@/lib/utils";

export function MotivationalQuoteCard({ className }: { className?: string }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length));
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
    const timer = window.setInterval(() => setIndex((previous) => (previous + 1) % MOTIVATIONAL_QUOTES.length), 9000);
    return () => window.clearInterval(timer);
  }, []);

  const quote = MOTIVATIONAL_QUOTES[index];
  return (
    <figure className={cn("relative mx-auto mt-5 flex max-w-xl items-start gap-3 rounded-[1.25rem] border border-white/15 bg-white/[0.08] px-4 py-3.5 text-left backdrop-blur-xl md:mx-0 sm:px-5 sm:py-4", className)}>
      <QuoteIcon className="mt-0.5 size-5 shrink-0 text-sky-300" aria-hidden />
      <div key={quote.id} className="min-w-0 motion-safe:animate-fade-in">
        <blockquote className="text-sm font-medium italic leading-relaxed text-blue-50 sm:text-base">“{quote.text}”</blockquote>
        {quote.author && <figcaption className="mt-1.5 text-xs font-semibold text-sky-200">— {quote.author}</figcaption>}
      </div>
    </figure>
  );
}
