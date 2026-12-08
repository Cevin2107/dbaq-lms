import type { Metadata } from "next";
import { SharedWorkTracking } from "@/features/admin/components/SharedWorkTracking";

export const metadata: Metadata = {
  title: "Theo dõi bài làm | ĐBAQ LMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function TrackingPage() {
  return <SharedWorkTracking />;
}
