import { NextResponse } from "next/server";
import { fetchQuestions } from "@/lib/supabaseHelpers";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: assignmentId } = await params;

    const questions = await fetchQuestions(assignmentId);

    return NextResponse.json(
      { questions },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      }
    );
  } catch (error) {
    console.error("Error in questions API:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
