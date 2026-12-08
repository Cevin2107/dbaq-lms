import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { packWorkDraft, splitWorkDraft } from "@/lib/workDraft";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// PATCH: Lưu draft answers
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { draftAnswers, draftImages = {}, reset } = body;

    if (!draftAnswers || typeof draftAnswers !== "object" || Array.isArray(draftAnswers) ||
        Object.values(draftAnswers).some((value) => typeof value !== "string") ||
        !draftImages || typeof draftImages !== "object" || Array.isArray(draftImages) ||
        Object.values(draftImages).some((value) => typeof value !== "string" || (value && !/^https?:\/\/\S+$/i.test(value)))) {
      return NextResponse.json({ error: "Invalid draft answers" }, { status: 400 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    const { data, error } = await supabase.rpc("merge_student_draft", {
      p_session_id: id,
      p_answers: packWorkDraft(draftAnswers, draftImages),
      p_reset: reset === true,
    });

    if (error) {
      console.error("Error saving draft:", error);
      return NextResponse.json({ error: "Failed to save draft" }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: "Phiên làm bài đã đóng hoặc không còn tồn tại." }, { status: 409 });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error in draft PATCH:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

// GET: Lấy draft answers
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const supabase = createClient(url, serviceKey);

    const { data, error } = await supabase
      .from("student_sessions")
      .select("draft_answers")
      .eq("id", id)
      .single();

    if (error) {
      console.error("Error loading draft:", error);
      return NextResponse.json({ error: "Failed to load draft" }, { status: 500 });
    }

    const { answers, essayImages } = splitWorkDraft(data?.draft_answers);
    return NextResponse.json({ draftAnswers: answers, draftImages: essayImages });
  } catch (err) {
    console.error("Error in draft GET:", err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
