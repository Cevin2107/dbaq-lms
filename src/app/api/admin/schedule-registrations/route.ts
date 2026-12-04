import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { createCalendarEvent, deleteCalendarEvent } from "@/lib/googleCalendar";

export async function GET(req: NextRequest) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabaseAdmin = createSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from("schedule_registrations")
      .select(`
        id,
        created_at,
        student_id,
        student_profiles (
          full_name
        ),
        available_schedules (
          id,
          day_of_week,
          shifts (
            id,
            name,
            start_time,
            end_time
          )
        )
      `)
      .order("created_at", { ascending: false });

    if (error) throw error;

    // Format the response to group by student
    const grouped: Record<string, any> = {};
    
    data.forEach((reg: any) => {
      const studentId = reg.student_id;
      if (!grouped[studentId]) {
        grouped[studentId] = {
          student_id: studentId,
          full_name: reg.student_profiles?.full_name || "Unknown Student",
          registrations: []
        };
      }
      grouped[studentId].registrations.push({
        registration_id: reg.id,
        available_schedule_id: reg.available_schedules?.id,
        day_of_week: reg.available_schedules?.day_of_week,
        shift: reg.available_schedules?.shifts
      });
    });

    return NextResponse.json(Object.values(grouped));
  } catch (error) {
    console.error("Error fetching schedule registrations:", error);
    return NextResponse.json({ error: "Failed to fetch registrations" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("student_id");
    const registrationId = searchParams.get("registration_id");

    const supabaseAdmin = createSupabaseAdmin();
    if (searchParams.has("registration_id")) {
      const scheduleId = searchParams.get("schedule_id");
      if (!registrationId || !studentId || !scheduleId) {
        return NextResponse.json({ error: "Thiếu thông tin lịch cần xóa." }, { status: 400 });
      }
      const { data, error } = await supabaseAdmin.from("schedule_registrations").delete()
        .eq("id", registrationId).eq("student_id", studentId).eq("available_schedule_id", scheduleId)
        .select("google_calendar_event_id").maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Lịch học đã thay đổi. Vui lòng chọn lại." }, { status: 409 });
      const { google_calendar_event_id: eventId } = data as { google_calendar_event_id: string | null };
      if (eventId) {
        try {
          await deleteCalendarEvent(eventId);
        } catch (error) {
          console.error("Failed to remove calendar event for deleted registration", error);
          return NextResponse.json({ success: true, warning: "Đã xóa lịch học. Lịch trên Google Calendar chưa được gỡ." });
        }
      }
      return NextResponse.json({ success: true });
    }
    
    // 1. Fetch registrations to get their google_calendar_event_id before deleting
    let selectQuery = supabaseAdmin.from("schedule_registrations").select("id, google_calendar_event_id");
    if (studentId) {
      selectQuery = selectQuery.eq("student_id", studentId);
    }
    const { data: regsToDelete, error: fetchErr } = await selectQuery;
    if (fetchErr) throw fetchErr;

    // 2. Delete events from Google Calendar
    if (regsToDelete && regsToDelete.length > 0) {
      for (const reg of regsToDelete as any[]) {
        if (reg.google_calendar_event_id) {
          try {
            await deleteCalendarEvent(reg.google_calendar_event_id);
          } catch (calErr) {
            console.error(`Failed to delete calendar event for registration ${reg.id}:`, calErr);
          }
        }
      }
    }

    // 3. Delete from Supabase
    let query = supabaseAdmin.from("schedule_registrations").delete();
    
    if (studentId) {
      query = query.eq("student_id", studentId);
    } else {
      // Must have some condition to delete all, or not eq at all works for Supabase.
      // To delete all, we can just filter by id is not null.
      query = query.not("id", "is", null);
    }

    const { error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting schedule registrations:", error);
    return NextResponse.json({ error: "Failed to delete registrations" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await checkAdminAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { studentId, scheduleId, move } = (await req.json().catch(() => null)) ?? {};
    const isId = (value: unknown): value is string =>
      typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
    if (!isId(studentId) || !isId(scheduleId) ||
        (move !== undefined && (!isId(move?.registrationId) || !isId(move?.fromScheduleId)))) {
      return NextResponse.json({ error: "Thông tin ca học không hợp lệ." }, { status: 400 });
    }

    const db = createSupabaseAdmin();
    const registrations = () => db.from("schedule_registrations");
    const [profile, destination, current] = await Promise.all([
      db.from("student_profiles").select("full_name, max_shifts").eq("id", studentId).maybeSingle(),
      db.from("available_schedules").select("day_of_week, shifts(name, start_time, end_time)")
        .eq("id", scheduleId).maybeSingle(),
      registrations().select("id, available_schedule_id, google_calendar_event_id").eq("student_id", studentId),
    ]);
    if (profile.error || destination.error || current.error) {
      throw profile.error || destination.error || current.error;
    }
    const student = profile.data as { full_name: string; max_shifts: number | null } | null;
    const slot = destination.data as unknown as {
      day_of_week: number;
      shifts: { name: string; start_time: string; end_time: string } | null;
    } | null;
    if (!student || !slot?.shifts) {
      return NextResponse.json({ error: "Học sinh hoặc ca học không còn tồn tại." }, { status: 404 });
    }

    const existing = current.data as {
      id: string; available_schedule_id: string; google_calendar_event_id: string | null;
    }[];
    const source = existing.find((reg) => reg.id === move?.registrationId);
    const previousEventId = source?.google_calendar_event_id;
    if (move && source?.available_schedule_id !== move.fromScheduleId) {
      return NextResponse.json({ error: "Ca gốc đã thay đổi. Vui lòng chọn lại." }, { status: 409 });
    }
    if (source?.available_schedule_id === scheduleId) return NextResponse.json({ success: true });
    const maxShifts = student.max_shifts ?? 3;
    const limitMessage = `Học sinh này chỉ được chọn tối đa ${maxShifts} ca.`;
    if (!source && existing.length >= maxShifts) {
      return NextResponse.json({ error: limitMessage }, { status: 400 });
    }
    const occupied = await registrations().select("id").eq("available_schedule_id", scheduleId).maybeSingle();
    if (occupied.error) throw occupied.error;
    const occupiedMessage = "Ca này đã có học sinh đăng ký.";
    if (occupied.data) return NextResponse.json({ error: occupiedMessage }, { status: 409 });

    const { name, start_time, end_time } = slot.shifts;
    const eventId = await createCalendarEvent(student.full_name, slot.day_of_week, name, start_time, end_time);
    const changes = { available_schedule_id: scheduleId, google_calendar_event_id: eventId };
    let saved = false;
    try {
      const update = source && (registrations() as any).update(changes).eq("id", source.id)
        .eq("student_id", studentId).eq("available_schedule_id", source.available_schedule_id);
      const { data, error } = update && source
        ? await (previousEventId
            ? update.eq("google_calendar_event_id", previousEventId)
            : update.is("google_calendar_event_id", null)).select("id").maybeSingle()
        : await (registrations() as any).insert({ ...changes, student_id: studentId }).select("id").single();
      if (error?.code === "23505") return NextResponse.json({ error: occupiedMessage }, { status: 409 });
      if (error?.code === "23514") return NextResponse.json({ error: limitMessage }, { status: 400 });
      if (error?.code === "23503" || (!error && !data)) {
        return NextResponse.json({ error: "Lịch đã thay đổi. Vui lòng chọn lại." }, { status: 409 });
      }
      if (error) throw error;
      saved = true;
    } finally {
      if (!saved && eventId) {
        await deleteCalendarEvent(eventId).catch((error) => console.error("Calendar rollback failed", error));
      }
    }

    if (previousEventId) {
      try {
        await deleteCalendarEvent(previousEventId);
      } catch (error) {
        console.error("Failed to retire previous calendar event", error);
        return NextResponse.json({ success: true, warning: "Đã chuyển ca trên hệ thống. Lịch cũ trên Google Calendar chưa được gỡ." });
      }
      if (!eventId) {
        return NextResponse.json({ success: true, warning: "Đã chuyển ca trên hệ thống. Chưa tạo được ca mới trên Google Calendar." });
      }
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error saving a calendar registration:", error);
    return NextResponse.json({ error: "Không thể lưu ca học." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { student_id, scheduleIds } = body as { student_id: string, scheduleIds: string[] };

    if (!student_id || !Array.isArray(scheduleIds)) {
      return NextResponse.json({ error: "Invalid payload format" }, { status: 400 });
    }

    const uniqueScheduleIds = Array.from(new Set((scheduleIds || []).filter(Boolean)));

    const supabaseAdmin = createSupabaseAdmin();
    
    // 1. Check max_shifts and get full_name for the student
    const { data: profile } = await supabaseAdmin
      .from("student_profiles")
      .select("full_name, max_shifts")
      .eq("id", student_id)
      .single();
    
    const anyProfile = profile as any;
    const maxShifts = typeof anyProfile?.max_shifts === "number" ? anyProfile.max_shifts : 3;
    const studentName = anyProfile?.full_name || "Học sinh";

    if (uniqueScheduleIds.length > maxShifts) {
      return NextResponse.json({ error: `Học sinh này chỉ được chọn tối đa ${maxShifts} ca.` }, { status: 400 });
    }

    // 2. Find current registrations for this student
    const { data: currentRegsData, error: currentErr } = await supabaseAdmin
      .from("schedule_registrations")
      .select("id, available_schedule_id, google_calendar_event_id")
      .eq("student_id", student_id);

    if (currentErr) throw currentErr;
    const currentRegs = (currentRegsData || []) as any[];

    const currentMap = new Set(currentRegs.map(r => r.available_schedule_id));
    const newMap = new Set(uniqueScheduleIds);

    const toDeleteRegs = currentRegs.filter(r => !newMap.has(r.available_schedule_id));
    const toDeleteIds = toDeleteRegs.map(r => r.id);

    const toInsertIds = uniqueScheduleIds.filter(id => !currentMap.has(id));

    // 3. Perform deletions first (including Google Calendar cleanup)
    if (toDeleteIds.length > 0) {
      for (const reg of toDeleteRegs) {
        if (reg.google_calendar_event_id) {
          try {
            await deleteCalendarEvent(reg.google_calendar_event_id);
          } catch (calErr) {
            console.error(`Failed to delete calendar event for registration ${reg.id}:`, calErr);
          }
        }
      }

      const { error: delErr } = await supabaseAdmin
        .from("schedule_registrations")
        .delete()
        .in("id", toDeleteIds);
      if (delErr) throw delErr;
    }

    // 4. Perform insertions (including Google Calendar creation)
    if (toInsertIds.length > 0) {
      const { data: schedDetails, error: schedErr } = await supabaseAdmin
        .from("available_schedules")
        .select(`
          id,
          day_of_week,
          shifts (
            name,
            start_time,
            end_time
          )
        `)
        .in("id", toInsertIds);

      if (schedErr) throw schedErr;
      if (!schedDetails || schedDetails.length !== toInsertIds.length) {
        return NextResponse.json({ error: "Một số ca bạn chọn không còn tồn tại trên hệ thống. Vui lòng tải lại trang." }, { status: 400 });
      }

      const toInsert = [];
      for (const sched of (schedDetails || []) as any[]) {
        const shift = sched.shifts;
        let eventId: string | null = null;
        if (shift) {
          eventId = await createCalendarEvent(
            studentName,
            sched.day_of_week,
            shift.name,
            shift.start_time,
            shift.end_time
          );
        }
        toInsert.push({
          available_schedule_id: sched.id,
          student_id: student_id,
          google_calendar_event_id: eventId
        });
      }

      const { error: insErr } = await (supabaseAdmin.from("schedule_registrations") as any).insert(toInsert);
        
      if (insErr) {
        // Cleanup created events on database error
        for (const item of toInsert) {
          if (item.google_calendar_event_id) {
            try {
              await deleteCalendarEvent(item.google_calendar_event_id);
            } catch (cleanupErr) {
              console.error("Failed to cleanup created event after insertion failure:", cleanupErr);
            }
          }
        }

        if (insErr.code === '23505') {
          return NextResponse.json({ error: "Một trong các ca bạn chọn đã bị học sinh khác đăng ký." }, { status: 409 });
        }
        if (insErr.code === '23503') {
          return NextResponse.json({ error: "Ca học không tồn tại hoặc đã bị gỡ." }, { status: 400 });
        }
        if (insErr.code === "23514") {
          return NextResponse.json({ error: "Học sinh đã đạt giới hạn số ca. Vui lòng tải lại lịch." }, { status: 400 });
        }
        throw insErr;
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error proxy saving student registrations:", error);
    return NextResponse.json({ error: "Failed to save registrations" }, { status: 500 });
  }
}
