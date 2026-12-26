import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { syncMonth } from "@/lib/calendarActions";

import { createSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getVietnamCalendarMonth } from "@/lib/vietnamCalendar";

export async function GET() {
  if (!(await checkAdminAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { year, month } = getVietnamCalendarMonth();
  const period = year + "-" + String(month).padStart(2, "0");
  const { data, error } = await createSupabaseAdmin().from("calendar_sync_months")
    .select("period").eq("period", period).maybeSingle();
  if (error) {
    console.error("Calendar status unavailable", error);
    return NextResponse.json({ error: "Chưa đọc được trạng thái đồng bộ." }, { status: 503 });
  }
  return NextResponse.json({ period, completed: Boolean(data) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST() {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return syncMonth();
}
