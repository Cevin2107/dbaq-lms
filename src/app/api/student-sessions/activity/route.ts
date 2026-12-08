import { NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { SESSION_PRESENCE_TIMEOUT_MS } from "@/lib/sessionTime";

export async function PATCH(req: Request) {
  try {
    const { sessionId } = await req.json();
    if (typeof sessionId !== "string" || !sessionId) {
      return NextResponse.json({ error: "Session ID is required" }, { status: 400 });
    }

    const supabase = createSupabaseAdmin();
    const now = new Date();
    const recent = new Date(now.getTime() - SESSION_PRESENCE_TIMEOUT_MS).toISOString();
    const { data, error } = await supabase
      .from("student_sessions")
      .update({ last_activity_at: now.toISOString() })
      .eq("id", sessionId)
      .eq("status", "active")
      .gt("last_activity_at", recent)
      .lte("last_activity_at", now.toISOString())
      .select("id")
      .maybeSingle();
    if (error) throw error;

    return NextResponse.json({ success: true, active: Boolean(data) });
  } catch (error) {
    console.error("Error updating student activity:", error);
    return NextResponse.json({ error: "Failed to update activity" }, { status: 500 });
  }
}
