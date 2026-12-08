import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { fetchSessionWorkDetail } from "@/lib/studentWorkDetail";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await checkAdminAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const detail = await fetchSessionWorkDetail(id);
    if (!detail) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    return NextResponse.json({ ...detail, assignmentId: undefined });
  } catch (error) {
    console.error("Error fetching session detail:", error);
    return NextResponse.json({ error: "Failed to fetch details" }, { status: 500 });
  }
}
