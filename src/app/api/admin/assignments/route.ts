import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createAssignment } from "@/lib/supabaseHelpers";

export async function POST(req: NextRequest) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    if (body.assignedIds !== undefined) {
      if (!Array.isArray(body.assignedIds) || !body.assignedIds.every((id: unknown) =>
        typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))) {
        return NextResponse.json({ error: "Danh sách học sinh không hợp lệ." }, { status: 400 });
      }
      body.assignedIds = [...new Set(body.assignedIds)];
    }
    const assignment = await createAssignment(body);
    return NextResponse.json(assignment);
  } catch (error) {
    console.error("Error creating assignment:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to create assignment";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
