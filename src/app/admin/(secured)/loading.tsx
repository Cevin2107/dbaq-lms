"use client";

import { usePathname } from "next/navigation";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { AdminPageHeader, adminPageStyle } from "@/features/admin/components/AdminPageHeader";
import { adminSections, type AdminSection } from "@/features/admin/components/adminSections";

export default function AdminLoading() {
  const pathname = usePathname();
  const section = (Object.keys(adminSections) as AdminSection[]).find((key) => {
    const { href } = adminSections[key];
    return pathname === href || pathname.startsWith(href + "/");
  }) ?? "dashboard";
  const assignmentPage = pathname.startsWith(adminSections.assignments.href + "/");
  return (
    <div className={adminPageStyle}>
      <AdminPageHeader section={section}
        title={assignmentPage ? (pathname.endsWith("/new") ? "Tạo bài tập" : "Chi tiết bài tập") : undefined}
        back={assignmentPage ? { href: adminSections.assignments.href, label: "Bài tập" } : undefined} />
      <PanelLoading label="Đang tải trang quản trị…" />
    </div>
  );
}
