"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LogOut, ShieldCheck, User } from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { LocalTabLink } from "@/components/ui/LocalTabLink";
import { ThemeToggle } from "@/components/ThemeToggle";

export function HeaderBar({ studentName }: { studentName?: string }) {
  const router = useRouter();
  const HomeLink = usePathname() === "/" ? LocalTabLink : Link;
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setError("");
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabaseClient");
      const { error } = await createSupabaseBrowserClient().auth.signOut();
      if (error) throw error;
      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Student sign-out failed", error);
      setError("Không thể đăng xuất. Hãy thử lại.");
      setLoggingOut(false);
    }
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 px-4 pt-3 sm:px-6 md:px-8">
      <header className="pointer-events-auto mx-auto flex min-h-14 max-w-[1440px] items-center justify-between gap-3 rounded-2xl border border-white/60 bg-white/85 px-3 py-1 shadow-glass backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/90 sm:px-5">
        <HomeLink href="/" className="flex min-w-0 items-center gap-2.5 font-semibold text-slate-950 hover:text-[#0066cc] dark:text-white">
          <BrandLogo size="sm" />
          <span className="truncate text-sm">DBAQ LMS</span>
        </HomeLink>
        <div className="flex shrink-0 items-center gap-1.5">
          <ThemeToggle />
          <details className="relative">
            <summary aria-label="Mở menu tài khoản" className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full px-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/10 [&::-webkit-details-marker]:hidden">
              <User className="size-4" aria-hidden />
              <span className="hidden max-w-32 truncate sm:block">{studentName || "Tài khoản"}</span>
              <ChevronDown className="size-3.5" aria-hidden />
            </summary>
            <div className="absolute right-0 top-[calc(100%+0.5rem)] w-52 space-y-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#1d1d1f]">
              {studentName && <p className="break-words px-2 py-1 text-xs text-slate-600 dark:text-slate-400">{studentName}</p>}
              <Link href="/admin" className="flex min-h-10 items-center gap-2 rounded-xl px-2 text-sm hover:bg-slate-100 dark:hover:bg-white/10">
                <ShieldCheck className="size-4" aria-hidden /> Khu quản trị
              </Link>
              <button type="button" disabled={loggingOut} onClick={logout} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-sm text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950">
                <LogOut className="size-4" aria-hidden /> {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
              </button>
              {error && <p role="alert" className="px-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>}
            </div>
          </details>
        </div>
      </header>
    </div>
  );
}
