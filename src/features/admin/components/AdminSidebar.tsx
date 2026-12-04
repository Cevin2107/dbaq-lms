"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Clock, GraduationCap, LayoutDashboard, LogOut, Menu, Moon, Settings, Sun, Users, X } from "lucide-react";
import { useTheme } from "@/providers/ThemeProvider";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/ui/BrandLogo";

const groups = [
  { title: "Giảng dạy", items: [
    { name: "Tổng quan", href: "/admin/dashboard", icon: LayoutDashboard },
    { name: "Bài tập", href: "/admin/assignments", icon: GraduationCap },
    { name: "Học sinh", href: "/admin/stats", icon: Users },
  ] },
  { title: "Lịch học", items: [
    { name: "Đăng ký", href: "/admin/teaching-schedule", icon: Clock },
    { name: "Lịch dạy", href: "/admin/schedule", icon: CalendarDays },
  ] },
  { title: "Hệ thống", items: [
    { name: "Cài đặt", href: "/admin/settings", icon: Settings },
  ] },
];

const mainItems = groups.slice(0, 2).flatMap((group) => group.items);
const utilityStyle = "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10";

export function AdminSidebar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const drawer = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const isCurrent = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const closeMenu = useCallback(() => {
    drawer.current?.close();
    setOpen(false);
  }, []);

  useEffect(() => {
    closeMenu();
  }, [pathname, closeMenu]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) closeMenu(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [closeMenu]);

  function renderNavigation(inDrawer: boolean) {
    return (
      <nav aria-label={inDrawer ? "Menu quản trị đầy đủ" : "Điều hướng quản trị"} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">{group.title}</p>
            <ul className="space-y-1">
              {group.items.map(({ href, name, icon: Icon }) => (
                <li key={href}>
                  <Link href={href} aria-current={isCurrent(href) ? "page" : undefined}
                    onClick={inDrawer ? closeMenu : undefined}
                    className={cn(utilityStyle, isCurrent(href) && "bg-blue-50 font-semibold text-[#0066cc] hover:bg-blue-100 dark:bg-blue-950/80 dark:text-blue-200 dark:hover:bg-blue-950")}>
                    <Icon className="size-[18px] shrink-0" aria-hidden /> {name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    );
  }

  function renderAccount() {
    return (
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 p-3 dark:border-white/10">
        <button type="button" onClick={toggleTheme} className={utilityStyle}
          aria-label={theme === "dark" ? "Bật giao diện sáng" : "Bật giao diện tối"}>
          {theme === "dark" ? <Sun className="size-[18px]" aria-hidden /> : <Moon className="size-[18px]" aria-hidden />}
        </button>
        <form action="/api/admin/logout" method="POST">
          <button type="submit" className={utilityStyle}><LogOut className="size-[18px]" aria-hidden /> Đăng xuất</button>
        </form>
      </div>
    );
  }

  return (
    <>
      <nav aria-label="Điều hướng nhanh" className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/90 backdrop-blur-xl dark:border-white/10 dark:bg-[#1d1d1f]/90 lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        <div className="mx-auto flex max-w-xl items-stretch px-1">
          {mainItems.map(({ href, name, icon: Icon }) => (
            <Link key={href} href={href} aria-current={isCurrent(href) ? "page" : undefined}
              className={cn("flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-center text-[10px] font-semibold",
                isCurrent(href) ? "text-[#0066cc] dark:text-blue-300" : "text-slate-600 dark:text-slate-400")}>
              <span className={cn("rounded-full px-2 py-0.5", isCurrent(href) && "bg-blue-50 dark:bg-blue-950")}><Icon className="size-[18px]" aria-hidden /></span>
              <span className="max-w-full truncate">{name}</span>
            </Link>
          ))}
          <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls="admin-mobile-menu"
            onClick={() => { drawer.current?.showModal(); setOpen(true); }}
            className={cn("flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold",
              isCurrent("/admin/settings") ? "text-[#0066cc] dark:text-blue-300" : "text-slate-600 dark:text-slate-400")}>
            <Menu className="size-[18px]" aria-hidden /> Thêm
          </button>
        </div>
      </nav>
      <dialog id="admin-mobile-menu" ref={drawer} aria-labelledby="admin-mobile-title" onClose={() => setOpen(false)}
        onCancel={(event) => { event.preventDefault(); closeMenu(); }}
        onClick={(event) => { if (event.target === event.currentTarget) closeMenu(); }}
        className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-l-[2rem] border-l border-white/40 bg-white/95 p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/40 dark:border-white/10 dark:bg-[#1d1d1f] dark:text-white">
        <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom,0px)]">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-white/10">
            <h2 id="admin-mobile-title" className="font-semibold">Quản trị DBAQ LMS</h2>
            <button type="button" onClick={closeMenu} aria-label="Đóng menu"
              className="flex size-11 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-white/10"><X className="size-5" /></button>
          </div>
          {renderNavigation(true)}
          {renderAccount()}
        </div>
      </dialog>
      <aside className="hidden h-dvh w-56 shrink-0 flex-col border-r border-white/40 bg-white/75 backdrop-blur-xl dark:border-white/10 dark:bg-[#161618] lg:flex xl:w-60">
        <Link href="/admin/dashboard" className="flex min-h-[4.5rem] shrink-0 items-center gap-3 border-b border-slate-200 px-4 dark:border-white/10">
          <BrandLogo size="sm" />
          <span className="text-sm font-semibold text-slate-900 dark:text-white">Quản trị DBAQ LMS</span>
        </Link>
        {renderNavigation(false)}
        {renderAccount()}
      </aside>
    </>
  );
}
