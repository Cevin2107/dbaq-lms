import "server-only";
import { checkAdminAuth } from "@/lib/adminAuth";
import { NextRequest, NextResponse } from "next/server";

import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getVietnamCalendarMonth,
  syncMonthlyCalendarEvent,
} from "@/lib/googleCalendar";

async function removeCore(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("student_id");
    const registrationId = searchParams.get("registration_id");

    const supabaseAdmin = createSupabaseAdmin();
    if (searchParams.has("registration_id")) {
      const scheduleId = searchParams.get("schedule_id");
      if (!registrationId || !studentId || !scheduleId) {
        return NextResponse.json(
          { error: "Thiếu thông tin lịch cần xóa." },
          { status: 400 },
        );
      }
      const { data, error } = await supabaseAdmin
        .from("schedule_registrations")
        .delete()
        .eq("id", registrationId)
        .eq("student_id", studentId)
        .eq("available_schedule_id", scheduleId)
        .select("google_calendar_event_id")
        .maybeSingle();
      if (error) throw error;
      if (!data)
        return NextResponse.json(
          { error: "Lịch học đã thay đổi. Vui lòng chọn lại." },
          { status: 409 },
        );
      const { google_calendar_event_id: eventId } = data as {
        google_calendar_event_id: string | null;
      };
      if (eventId) {
        try {
          await deleteCalendarEvent(eventId);
        } catch (error) {
          console.error(
            "Failed to remove calendar event for deleted registration",
            error,
          );
          return NextResponse.json({
            success: true,
            warning: "Đã xóa lịch học. Lịch trên Google Calendar chưa được gỡ.",
          });
        }
      }
      return NextResponse.json({ success: true });
    }

    // 1. Fetch registrations to get their google_calendar_event_id before deleting
    let selectQuery = supabaseAdmin
      .from("schedule_registrations")
      .select("id, google_calendar_event_id");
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
            console.error(
              `Failed to delete calendar event for registration ${reg.id}:`,
              calErr,
            );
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
    return NextResponse.json(
      { error: "Failed to delete registrations" },
      { status: 500 },
    );
  }
}

async function saveCore(req: NextRequest) {
  try {
    const { studentId, scheduleId, move } =
      (await req.json().catch(() => null)) ?? {};
    const isId = (value: unknown): value is string =>
      typeof value === "string" &&
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
    if (
      !isId(studentId) ||
      !isId(scheduleId) ||
      (move !== undefined &&
        (!isId(move?.registrationId) || !isId(move?.fromScheduleId)))
    ) {
      return NextResponse.json(
        { error: "Thông tin ca học không hợp lệ." },
        { status: 400 },
      );
    }

    const db = createSupabaseAdmin();
    const registrations = () => db.from("schedule_registrations");
    const [profile, destination, current] = await Promise.all([
      db
        .from("student_profiles")
        .select("full_name, max_shifts")
        .eq("id", studentId)
        .maybeSingle(),
      db
        .from("available_schedules")
        .select("day_of_week, shifts(name, start_time, end_time)")
        .eq("id", scheduleId)
        .maybeSingle(),
      registrations()
        .select("id, available_schedule_id, google_calendar_event_id")
        .eq("student_id", studentId),
    ]);
    if (profile.error || destination.error || current.error) {
      throw profile.error || destination.error || current.error;
    }
    const student = profile.data as {
      full_name: string;
      max_shifts: number | null;
    } | null;
    const slot = destination.data as unknown as {
      day_of_week: number;
      shifts: { name: string; start_time: string; end_time: string } | null;
    } | null;
    if (!student || !slot?.shifts) {
      return NextResponse.json(
        { error: "Học sinh hoặc ca học không còn tồn tại." },
        { status: 404 },
      );
    }

    const existing = current.data as {
      id: string;
      available_schedule_id: string;
      google_calendar_event_id: string | null;
    }[];
    const source = existing.find((reg) => reg.id === move?.registrationId);
    const previousEventId = source?.google_calendar_event_id;
    if (move && source?.available_schedule_id !== move.fromScheduleId) {
      return NextResponse.json(
        { error: "Ca gốc đã thay đổi. Vui lòng chọn lại." },
        { status: 409 },
      );
    }
    if (source?.available_schedule_id === scheduleId)
      return NextResponse.json({ success: true });
    const maxShifts = student.max_shifts ?? 3;
    const limitMessage = `Học sinh này chỉ được chọn tối đa ${maxShifts} ca.`;
    if (!source && existing.length >= maxShifts) {
      return NextResponse.json({ error: limitMessage }, { status: 400 });
    }
    const occupied = await registrations()
      .select("id")
      .eq("available_schedule_id", scheduleId)
      .maybeSingle();
    if (occupied.error) throw occupied.error;
    const occupiedMessage = "Ca này đã có học sinh đăng ký.";
    if (occupied.data)
      return NextResponse.json({ error: occupiedMessage }, { status: 409 });

    const { name, start_time, end_time } = slot.shifts;
    const eventId = await createCalendarEvent(
      student.full_name,
      slot.day_of_week,
      name,
      start_time,
      end_time,
    );
    const changes = {
      available_schedule_id: scheduleId,
      google_calendar_event_id: eventId,
    };
    let saved = false;
    try {
      const update =
        source &&
        (registrations() as any)
          .update(changes)
          .eq("id", source.id)
          .eq("student_id", studentId)
          .eq("available_schedule_id", source.available_schedule_id);
      const { data, error } =
        update && source
          ? await (
              previousEventId
                ? update.eq("google_calendar_event_id", previousEventId)
                : update.is("google_calendar_event_id", null)
            )
              .select("id")
              .maybeSingle()
          : await (registrations() as any)
              .insert({ ...changes, student_id: studentId })
              .select("id")
              .single();
      if (error?.code === "23505")
        return NextResponse.json({ error: occupiedMessage }, { status: 409 });
      if (error?.code === "23514")
        return NextResponse.json({ error: limitMessage }, { status: 400 });
      if (error?.code === "23503" || (!error && !data)) {
        return NextResponse.json(
          { error: "Lịch đã thay đổi. Vui lòng chọn lại." },
          { status: 409 },
        );
      }
      if (error) throw error;
      saved = true;
    } finally {
      if (!saved && eventId) {
        await deleteCalendarEvent(eventId).catch((error) =>
          console.error("Calendar rollback failed", error),
        );
      }
    }

    if (previousEventId) {
      try {
        await deleteCalendarEvent(previousEventId);
      } catch (error) {
        console.error("Failed to retire previous calendar event", error);
        return NextResponse.json({
          success: true,
          warning:
            "Đã chuyển ca trên hệ thống. Lịch cũ trên Google Calendar chưa được gỡ.",
        });
      }
      if (!eventId) {
        return NextResponse.json({
          success: true,
          warning:
            "Đã chuyển ca trên hệ thống. Chưa tạo được ca mới trên Google Calendar.",
        });
      }
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error saving a calendar registration:", error);
    return NextResponse.json(
      { error: "Không thể lưu ca học." },
      { status: 500 },
    );
  }
}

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

async function syncCore() {
  try {
    const supabaseAdmin = createSupabaseAdmin();

    const now = new Date();
    const month = getVietnamCalendarMonth(now);
    const { year: targetYear, month: targetMonth } = month;

    // 2. Fetch all current schedule registrations along with student and shift details
    const { data: registrations, error: fetchErr } = await supabaseAdmin.from(
      "schedule_registrations",
    ).select(`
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
          registrationId: reg.id,
          scheduleId: sched.id,
          eventId: reg.google_calendar_event_id,
          studentName,
          dayOfWeek: sched.day_of_week,
          shiftName: shift.name,
          startTime: shift.start_time,
          endTime: shift.end_time,
          month,
          now,
        });
        if (result.status !== "linked") {
          if (result.status === "existing") existingCount++;
          else outsideMonthCount++;
          continue;
        }

        if (result.retireEventId && result.retireEventId !== result.eventId)
          await deleteCalendarEvent(result.retireEventId);
        const update = supabaseAdmin
          .from("schedule_registrations")
          .update({ google_calendar_event_id: result.eventId })
          .eq("id", reg.id)
          .eq("available_schedule_id", sched.id);
        const { data, error } = await (
          reg.google_calendar_event_id
            ? update.eq(
                "google_calendar_event_id",
                reg.google_calendar_event_id,
              )
            : update.is("google_calendar_event_id", null)
        )
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          const current = await supabaseAdmin
            .from("schedule_registrations")
            .select("available_schedule_id, google_calendar_event_id")
            .eq("id", reg.id)
            .maybeSingle();
          if (current.error) throw current.error;
          if (current.data?.google_calendar_event_id === result.eventId) {
            existingCount++;
          } else {
            if (
              !current.data ||
              current.data.available_schedule_id !== sched.id
            ) {
              await deleteCalendarEvent(result.eventId, { discard: true });
            }
            failedCount++;
          }
          continue;
        }
        successCount++;
      } catch (createErr) {
        console.error(
          `Failed to sync calendar event for reg ${reg.id}:`,
          createErr,
        );
        failedCount++;
      }
    }

    if (!failedCount && successCount + existingCount + outsideMonthCount > 0) {
      const period = targetYear + "-" + String(targetMonth).padStart(2, "0");
      const { error } = await supabaseAdmin.from("calendar_sync_months")
        .upsert({ period, synced_at: new Date().toISOString() });
      if (error) {
        console.error("Calendar completion not recorded", error);
        throw new Error("Đã xử lý lịch nhưng chưa lưu được trạng thái tháng. Vui lòng thử lại.");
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
      message:
        [
          `Tháng ${targetMonth}/${targetYear} · ${successCount} ca đồng bộ, ${existingCount} ca đã có`,
          outsideMonthCount
            ? `${outsideMonthCount} ca bắt đầu ngoài tháng`
            : "",
          failedCount ? `${failedCount} ca chưa đồng bộ` : "",
        ]
          .filter(Boolean)
          .join(" · ") + ".",
    });
  } catch (error: any) {
    console.error("Error applying schedule to current month calendar:", error);
    return NextResponse.json(
      { error: error?.message || "Lỗi khi áp dụng lịch sang Google Calendar." },
      { status: 500 },
    );
  }
}

const denied = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401 });
export async function saveRegistration(req: NextRequest) {
  return (await checkAdminAuth()) ? saveCore(req) : denied();
}
export async function removeRegistration(req: NextRequest) {
  return (await checkAdminAuth()) ? removeCore(req) : denied();
}
export async function syncMonth() {
  return (await checkAdminAuth()) ? syncCore() : denied();
}

// No request arguments: only a one-time action authorized by the private bot conversation.
export async function runApprovedCalendarAction() {
  if (
    process.env.VERCEL_ENV !== "production" ||
    process.env.ZALO_LIVE !== "true"
  )
    return;
  const db = createSupabaseAdmin();
  const { data, error } = await db.rpc("zalo_claim_calendar");
  if (error?.code === "PGRST202") return;
  if (error) throw error;
  const task = data?.[0];
  if (!task) return;
  const admin = await db
    .from("zalo_admins")
    .select("chat_id,preferences")
    .eq("id", task.admin_id)
    .eq("state", "approved")
    .maybeSingle();
  if (admin.error) throw admin.error;
  if (!admin.data || admin.data.preferences?.commands === false) {
    const cancelled = await db
      .from("zalo_actions")
      .update({ status: "cancelled" })
      .eq("id", task.id);
    if (cancelled.error) throw cancelled.error;
    return;
  }
  const { studentId, scheduleId, registrationId, fromScheduleId, period } =
    task.args;
  const url = new URL("https://internal.invalid/");
  let response: Response = denied();
  if (task.action === "dongbo") {
    const { year, month } = getVietnamCalendarMonth();
    if (period === year + "-" + String(month).padStart(2, "0"))
      response = await syncCore();
  } else if (
    task.action === "xoaca" &&
    studentId &&
    registrationId &&
    fromScheduleId
  ) {
    url.search = new URLSearchParams({
      student_id: studentId,
      registration_id: registrationId,
      schedule_id: fromScheduleId,
    }).toString();
    response = await removeCore(new NextRequest(url));
  } else if (
    task.action === "themca" ||
    (task.action === "doica" && registrationId && fromScheduleId)
  ) {
    response = await saveCore(
      new NextRequest(url, {
        method: "PATCH",
        body: JSON.stringify({
          studentId,
          scheduleId,
          move:
            task.action === "doica"
              ? { registrationId, fromScheduleId }
              : undefined,
        }),
      }),
    );
  }
  const result = await response.json();
  const text = response.ok
    ? result.warning || result.message || "Đã cập nhật lịch."
    : response.status >= 500
      ? "Không cập nhật được. Anh Quân kiểm tra trên web nhé."
      : result.error;
  const saved = await db
    .from("zalo_actions")
    .update({
      status:
        response.ok && !result.failed && !result.warning ? "done" : "failed",
      result: text,
    })
    .eq("id", task.id);
  if (saved.error) throw saved.error;
  const reply = await db
    .from("zalo_jobs")
    .insert({
      kind: "public",
      chat_id: admin.data.chat_id,
      dedup: "calendar:" + task.id,
      payload: {
        adminId: task.admin_id,
        category: "reply",
        text: task.summary + "\n" + text,
      },
    });
  if (reply.error) throw reply.error;
  return true;
}
