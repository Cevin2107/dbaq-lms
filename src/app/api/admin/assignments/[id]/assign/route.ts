import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
import { createServerClient } from "@supabase/ssr";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { checkAdminAuth } from "@/lib/adminAuth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const resolvedParams = await params;
  const assignmentId = resolvedParams.id;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      cookies: {
        getAll: () => [],
        setAll: () => {},
      },
    }
  );

  // Get all students
  const { data: students, error: studentsError } = await supabase
    .from("student_profiles")
    .select("id, full_name")
    .order("full_name", { ascending: true });

  if (studentsError) {
    return NextResponse.json({ error: "Lỗi lấy danh sách học sinh" }, { status: 500 });
  }

  // Get assigned students
  const { data: assigned, error: assignedError } = await supabase
    .from("assignment_assignments")
    .select("student_id")
    .eq("assignment_id", assignmentId);

  if (assignedError) {
    return NextResponse.json({ error: "Lỗi lấy danh sách giao bài" }, { status: 500 });
  }

  const assignedIds = new Set(assigned.map(a => a.student_id).filter(Boolean));
  const studentsWithAssignment = students.map(s => ({
    id: s.id,
    full_name: s.full_name,
    isAssigned: assignedIds.has(s.id),
  }));

  return NextResponse.json({ students: studentsWithAssignment, assignedIds: [...assignedIds] });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await checkAdminAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const isUuid = (value: unknown): value is string =>
    typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
  const isUuidArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(isUuid);

  if (!isUuid(id) || !isUuidArray(body?.assignedIds) ||
      (body.expectedIds !== undefined && !isUuidArray(body.expectedIds))) {
    return NextResponse.json({ error: "Danh sách giao bài không hợp lệ." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdmin();
    const { data, error } = await supabase.rpc("save_assignment_recipients", {
      target_assignment: id,
      recipient_ids: body.assignedIds,
      expected_recipient_ids: body.expectedIds ?? null,
    } as never);
    if (error?.code === "23503") {
      return NextResponse.json({ error: "Một học sinh không còn tồn tại. Hãy tải lại danh sách." }, { status: 409 });
    }
    if (error) throw error;
    if (data === "missing") return NextResponse.json({ error: "Bài tập không còn tồn tại." }, { status: 404 });
    if (data === "conflict") {
      return NextResponse.json({ error: "Danh sách giao bài đã thay đổi. Hãy tải lại trước khi lưu." }, { status: 409 });
    }
    if (data !== "saved") throw new Error("Unexpected assignment recipient save result");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Could not save assignment recipients", error);
    return NextResponse.json({ error: "Không thể lưu danh sách giao bài." }, { status: 500 });
  }
}
