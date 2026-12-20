import { Bot, CalendarDays, Clock, GraduationCap, LayoutDashboard, Settings, Users } from "lucide-react";

export const adminSections = {
  dashboard: { href: "/admin/dashboard", label: "Tổng quan", title: "Tổng quan", icon: LayoutDashboard, description: "Hoạt động giảng dạy trong tháng." },
  assignments: { href: "/admin/assignments", label: "Bài tập", title: "Bài tập", icon: GraduationCap, description: "Soạn đề, giao bài và theo dõi bài nộp." },
  stats: { href: "/admin/stats", label: "Học sinh", title: "Kết quả học sinh", icon: Users, description: "Tra cứu bài đã nộp, điểm số và đáp án theo học sinh." },
  registration: { href: "/admin/teaching-schedule", label: "Đăng ký", title: "Đăng ký lịch học", icon: Clock, description: "Lịch học lặp theo tuần của học sinh." },
  schedule: { href: "/admin/schedule", label: "Lịch dạy", title: "Lịch dạy và học phí", icon: CalendarDays, description: "Theo dõi buổi dạy thực tế và học phí." },
  zalo: { href: "/admin/zalo", label: "Zalo Bot", title: "Zalo Bot", icon: Bot, description: "Trợ lý học tập và thông báo cho học sinh." },
  settings: { href: "/admin/settings", label: "Cài đặt", title: "Cài đặt", icon: Settings, description: "Quản lý mật khẩu và thiết bị đăng nhập của tài khoản quản trị." },
} as const;

export type AdminSection = keyof typeof adminSections;
