import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { deleteCalendarEvent, getVietnamCalendarMonth, syncMonthlyCalendarEvent } from "@/lib/googleCalendar";

type ScheduleRegistration = {
  id: string;
  google_calendar_event_id: string | null;
  student_profiles: { full_name: string } | null;
  available_schedules: {
    id: string;
    day_of_week: number;
    shifts: { name: string; start_time: string; end_time: string } | null;
  } | null;
};

export async function POST() {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabaseAdmin = createSupabaseAdmin();

    const now = new Date();
    const month = getVietnamCalendarMonth(now);
    const { year: targetYear, month: targetMonth } = month;

    // 2. Fetch all current schedule registrations along with student and shift details
    const { data: registrations, error: fetchErr } = await supabaseAdmin
      .from("schedule_registrations")
      .select(`
        id,
        google_calendar_event_id,
        student_profiles (
          full_name
        ),
        available_schedules (
          id,
          day_of_week,
          shifts (
            name,
            start_time,
            end_time
          )
        )
      `);

    if (fetchErr) throw fetchErr;
    if (!registrations || registrations.length === 0) {
      return NextResponse.json({
        success: true,
        message: "Không có ca học sinh nào đang được đăng ký.",
        count: 0,
        targetMonth,
        targetYear,
      });
    }

    let successCount = 0;
    let existingCount = 0;
    let outsideMonthCount = 0;
    let failedCount = 0;

    for (const reg of registrations as unknown as ScheduleRegistration[]) {
      const studentName = reg.student_profiles?.full_name || "Học sinh";
      const sched = reg.available_schedules;
      const shift = sched?.shifts;

      if (!sched || !shift) {
        failedCount++;
        continue;
      }

      try {
        const result = await syncMonthlyCalendarEvent({
          registrationId: reg.id, scheduleId: sched.id, eventId: reg.google_calendar_event_id,
          studentName, dayOfWeek: sched.day_of_week, shiftName: shift.name,
          startTime: shift.start_time, endTime: shift.end_time, month, now,
        });
        if (result.status !== "linked") {
          if (result.status === "existing") existingCount++;
          else outsideMonthCount++;
          continue;
        }

        if (result.retireEventId && result.retireEventId !== result.eventId) await deleteCalendarEvent(result.retireEventId);
        const update = supabaseAdmin.from("schedule_registrations")
          .update({ google_calendar_event_id: result.eventId })
          .eq("id", reg.id)
          .eq("available_schedule_id", sched.id);
        const { data, error } = await (reg.google_calendar_event_id
          ? update.eq("google_calendar_event_id", reg.google_calendar_event_id)
          : update.is("google_calendar_event_id", null)).select("id").maybeSingle();
        if (error) throw error;
        if (!data) {
          const current = await supabaseAdmin.from("schedule_registrations")
            .select("available_schedule_id, google_calendar_event_id").eq("id", reg.id).maybeSingle();
          if (current.error) throw current.error;
          if (current.data?.google_calendar_event_id === result.eventId) {
            existingCount++;
          } else {
            if (!current.data || current.data.available_schedule_id !== sched.id) {
              await deleteCalendarEvent(result.eventId, { discard: true });
            }
            failedCount++;
          }
          continue;
        }
        successCount++;
      } catch (createErr) {
        console.error(`Failed to sync calendar event for reg ${reg.id}:`, createErr);
        failedCount++;
      }
    }

    return NextResponse.json({
      success: true,
      count: successCount,
      existing: existingCount,
      outsideMonth: outsideMonthCount,
      failed: failedCount,
      targetMonth,
      targetYear,
      message: [
        `Tháng ${targetMonth}/${targetYear} · ${successCount} ca đồng bộ, ${existingCount} ca đã có`,
        outsideMonthCount ? `${outsideMonthCount} ca bắt đầu ngoài tháng` : "",
        failedCount ? `${failedCount} ca chưa đồng bộ` : "",
      ].filter(Boolean).join(" · ") + ".",
    });
  } catch (error: any) {
    console.error("Error applying schedule to current month calendar:", error);
    return NextResponse.json(
      { error: error?.message || "Lỗi khi áp dụng lịch sang Google Calendar." },
      { status: 500 }
    );
  }
}

