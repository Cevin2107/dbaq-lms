import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { fetchSubmissionWorkDetail } from "@/lib/studentWorkDetail";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await checkAdminAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const detail = await fetchSubmissionWorkDetail(id);
    if (!detail) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    return NextResponse.json(detail);
  } catch (error) {
    console.error("Error fetching submission detail:", error);
    return NextResponse.json({ error: "Failed to fetch details" }, { status: 500 });
  }
}
