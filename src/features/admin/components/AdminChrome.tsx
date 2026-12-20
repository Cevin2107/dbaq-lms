"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUp, ChevronRight } from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Footer } from "@/components/Footer";
import { ThemeToggle } from "@/components/ThemeToggle";

const dashboard = "/admin/dashboard";
const sections = [
  { href: "/admin/assignments", title: "Bài tập" },
  { href: "/admin/stats", title: "Kết quả học sinh" },
  { href: "/admin/teaching-schedule", title: "Đăng ký lịch học" },
  { href: "/admin/schedule", title: "Lịch dạy và học phí" },
  { href: "/admin/zalo", title: "Zalo Bot" },
  { href: "/admin/settings", title: "Cài đặt" },
];
const gutters = "mx-auto w-full max-w-[1440px] px-4 sm:px-6 md:px-8";
const headerStyle = "relative z-20 border-b border-slate-200/80 bg-white/75 backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/80";
const linkStyle = "rounded-full font-medium text-[#0066cc] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0066cc] dark:text-blue-300";

export function AdminSignInHeader() {
  return (
    <header className={headerStyle}>
      <div className={gutters + " flex min-h-16 items-center justify-between gap-3"}>
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo size="sm" />
          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">Quản trị DBAQ LMS</span>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}

export function AdminWorkspaceHeader() {
  const pathname = usePathname();
  const section = sections.find(({ href }) => pathname === href || pathname.startsWith(href + "/"));
  if (!section) return null;
  const child = pathname === "/admin/assignments/new" ? "Tạo bài tập" : "Chi tiết bài tập";

  return (
    <header className={headerStyle}>
      <nav aria-label="Vị trí trong khu quản trị" className={gutters + " flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm"}>
        <Link href={dashboard} className={linkStyle}>Tổng quan</Link>
        <ChevronRight className="size-3.5 shrink-0 text-slate-400" aria-hidden />
        {pathname === section.href ? (
          <span aria-current="page" className="font-semibold text-slate-900 dark:text-white">{section.title}</span>
        ) : (
          <>
            <Link href={section.href} className={linkStyle}>{section.title}</Link>
            <ChevronRight className="size-3.5 shrink-0 text-slate-400" aria-hidden />
            <span aria-current="page" className="font-semibold text-slate-900 dark:text-white">{child}</span>
          </>
        )}
      </nav>
    </header>
  );
}

export function AdminFooter({ inWorkspace = false }: { inWorkspace?: boolean }) {
  const pathname = usePathname();
  if (inWorkspace && pathname === dashboard) {
    return <Footer variant="admin" className="mt-8 rounded-b-[1.5rem] sm:rounded-b-[2rem] lg:rounded-b-[2.5rem]" />;
  }
  const year = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric" }).format();

  return (
    <footer className="admin-shell-footer border-t border-slate-200 bg-white/60 text-xs text-slate-600 dark:border-white/10 dark:bg-[#1d1d1f]/60 dark:text-slate-400">
      <div className={gutters + " flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-0 py-2"}>
        <span>© {year} DBAQ LMS</span>
        {inWorkspace && (
          <button type="button" className={linkStyle + " inline-flex min-h-10 items-center gap-1.5 px-1"}
            onClick={(event) => {
              const scrollArea = event.currentTarget.closest(".admin-content-scroll");
              scrollArea?.scrollTo({ top: 0 });
              scrollArea?.querySelector<HTMLElement>("header nav a")?.focus({ preventScroll: true });
            }}>
            <ArrowUp className="size-3.5" aria-hidden /> Về đầu trang
          </button>
        )}
      </div>
    </footer>
  );
}
