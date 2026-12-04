import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { createCalendarEvent, deleteCalendarEvent } from "@/lib/googleCalendar";

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll() {}
      }
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const isIds = (value: unknown): value is string[] => Array.isArray(value) && value.every((id) =>
      typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id));
    if (!isIds(body?.scheduleIds) || (body.expectedScheduleIds !== undefined && !isIds(body.expectedScheduleIds))) {
      return NextResponse.json({ error: "Danh sách ca học không hợp lệ." }, { status: 400 });
    }
    const target = [...new Set<string>(body.scheduleIds)].sort();
    const db = createSupabaseAdmin();
    const [profileResult, currentResult] = await Promise.all([
      db.from("student_profiles").select("full_name, max_shifts").eq("id", user.id).single(),
      db.from("schedule_registrations").select("available_schedule_id").eq("student_id", user.id),
    ]);
    if (profileResult.error || currentResult.error) throw profileResult.error || currentResult.error;
    const profile = profileResult.data as { full_name: string | null; max_shifts: number | null };
    const current = (currentResult.data as { available_schedule_id: string }[]).map((item) => item.available_schedule_id).sort();
    if (target.length === current.length && target.every((id, index) => id === current[index])) {
      return NextResponse.json({ success: true });
    }
    const expected = body.expectedScheduleIds === undefined ? current : [...new Set<string>(body.expectedScheduleIds)].sort();
    const changedMessage = "Lịch đã thay đổi. Hãy tải lại lịch trước khi lưu.";
    const limitMessage = `Bạn chỉ được chọn tối đa ${profile.max_shifts ?? 3} ca.`;
    if (expected.length !== current.length || !expected.every((id, index) => id === current[index])) {
      return NextResponse.json({ error: changedMessage }, { status: 409 });
    }
    if (target.length > (profile.max_shifts ?? 3)) {
      return NextResponse.json({ error: limitMessage }, { status: 400 });
    }

    const additions = target.filter((id) => !current.includes(id));
    const newEvents: Record<string, string | null> = {};
    let committed = false;
    let removedEvents: string[] = [];
    try {
      if (additions.length) {
        const { data, error } = await db.from("available_schedules")
          .select("id, day_of_week, shifts(name, start_time, end_time)").in("id", additions);
        if (error) throw error;
        if (data.length !== additions.length) return NextResponse.json({ error: changedMessage }, { status: 409 });
        const slots = data as unknown as { id: string; day_of_week: number; shifts: { name: string; start_time: string; end_time: string } | null }[];
        for (const { id, day_of_week, shifts } of slots) {
          if (!shifts) return NextResponse.json({ error: changedMessage }, { status: 409 });
          newEvents[id] = await createCalendarEvent(profile.full_name || user.user_metadata?.full_name || "Học sinh",
            day_of_week, shifts.name, shifts.start_time, shifts.end_time);
        }
      }

      const { data, error } = await db.rpc("save_student_weekly_schedule", {
        target_student: user.id,
        target_slots: target,
        expected_slots: expected,
        new_events: newEvents,
      } as never);
      if (error?.code === "23505" || error?.code === "23503" || error?.code === "40001") {
        return NextResponse.json({ error: "Lịch đã thay đổi hoặc một ca đã có người đặt. Lịch cũ vẫn được giữ. Hãy tải lại để chọn ca." }, { status: 409 });
      }
      if (error?.code === "23514") return NextResponse.json({ error: limitMessage }, { status: 400 });
      if (error) throw error;
      committed = true;
      removedEvents = data as unknown as string[];
    } finally {
      if (!committed) {
        await Promise.allSettled(Object.values(newEvents).filter((id): id is string => Boolean(id)).map(async (id) => {
          try { await deleteCalendarEvent(id); }
          catch (error) { console.error("Could not clean up unsaved calendar event", error); }
        }));
      }
    }

    const cleanup = await Promise.allSettled(removedEvents.map((id) => deleteCalendarEvent(id)));
    if (cleanup.some((result) => result.status === "rejected")) {
      console.error("Failed to remove earlier Google Calendar events", cleanup);
      return NextResponse.json({ success: true, warning: "Đã lưu lịch học. Một số ca cũ chưa được gỡ khỏi Google Calendar." });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error saving student registrations:", error);
    return NextResponse.json({ error: "Không thể lưu lịch học." }, { status: 500 });
  }
}
