import { checkAdminAuth } from "@/lib/adminAuth";
import { redirect } from "next/navigation";
import { AdminSidebar } from "@/features/admin/components/AdminSidebar";
import { AdminFooter, AdminWorkspaceHeader } from "@/features/admin/components/AdminChrome";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    redirect("/admin");
  }

  return (
    <div className="admin-workspace relative isolate flex h-dvh min-h-0 overflow-hidden bg-[#f5f5f7] transition-colors duration-500 dark:bg-[#000000]">
      <div className="pointer-events-none fixed inset-0 overflow-hidden select-none">
        <div className="absolute -top-40 right-1/4 h-[550px] w-[550px] rounded-full bg-blue-500/[0.08] blur-[140px] transform-gpu dark:bg-blue-600/15" />
        <div className="absolute -bottom-40 left-1/4 h-[550px] w-[550px] rounded-full bg-indigo-500/[0.08] blur-[140px] transform-gpu dark:bg-sky-600/10" />
      </div>

      <AdminSidebar />
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden p-0 sm:p-3 lg:p-4">
        <div className="admin-content-scroll relative flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain bg-[#f5f5f7] dark:bg-[#121214] sm:rounded-[2rem] sm:border sm:border-white/80 sm:shadow-sm sm:dark:border-white/10">
          <div className="admin-content-flow flex min-h-full flex-1 flex-col justify-between pb-0">
            <div className="min-w-0 flex-1">
              <AdminWorkspaceHeader />
              {children}
            </div>
            <AdminFooter inWorkspace />
          </div>
        </div>
      </main>
    </div>
  );
}
