import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { syncMonth } from "@/lib/calendarActions";

export async function POST() {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return syncMonth();
}
