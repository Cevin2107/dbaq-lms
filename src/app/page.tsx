import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { HeaderBar } from "@/components/HeaderBar";
import { Footer } from "@/components/Footer";
import { AssignmentList } from "@/components/AssignmentList";
import { PanelLoading } from "@/components/ui/PanelLoading";
import { HomeTabs } from "@/features/home/HomeTabs";
import { fetchAssignmentsWithHistory } from "@/lib/supabaseHelpers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Gia sư Đào Bá Anh Quân",
  description: "Xem bài tập, đăng ký lịch học và đọc tài liệu học tập trực tuyến.",
  openGraph: {
    title: "Gia sư Đào Bá Anh Quân - ĐBAQ LMS",
    description: "Xem bài tập, đăng ký lịch học và đọc tài liệu học tập trực tuyến.",
    siteName: "Gia sư Đào Bá Anh Quân",
    images: [
      {
        url: "/og-image.png?v=5",
        width: 1200,
        height: 630,
        alt: "Gia sư Đào Bá Anh Quân - ĐBAQ LMS",
      },
    ],
  },
};

async function HomeAssignments({ studentId, studentName, initialNow }: {
  studentId: string;
  studentName?: string;
  initialNow: number;
}) {
  const assignments = await fetchAssignmentsWithHistory(studentId, studentName);
  return <AssignmentList assignments={assignments} initialNow={initialNow} />;
}

export default async function HomePage() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // Ignore in this server component.
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const initialNow = Date.now();
  const currentHour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", hourCycle: "h23",
  }).format(initialNow));

  const greetingKind =
    currentHour >= 12 && currentHour < 18
      ? "afternoon"
      : currentHour >= 18 || currentHour < 5
        ? "evening"
        : "morning";

  const greeting =
    greetingKind === "afternoon"
      ? "Chào buổi chiều"
      : greetingKind === "evening"
        ? "Chào buổi tối"
        : "Chào buổi sáng";

  const fullName = user.user_metadata?.full_name as string | undefined;

  return (
    <div className="min-h-screen bg-[#f5f5f7] dark:bg-[#0a0a0a] flex flex-col justify-between">
      <main className="relative pt-24 sm:pt-28 flex-1">
        <HeaderBar studentName={fullName} />
        <HomeTabs
          key={user.id}
          studentId={user.id}
          studentName={fullName}
          greeting={greeting}
          assignments={
            <Suspense fallback={<PanelLoading label="Đang tải bài tập…" />}>
              <HomeAssignments studentId={user.id} studentName={fullName} initialNow={initialNow} />
            </Suspense>
          }
        />
      </main>
      <Footer />
    </div>
  );
}
