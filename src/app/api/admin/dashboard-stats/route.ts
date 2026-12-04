import { NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { createSupabaseAdmin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function GET() {
  const isAuth = await checkAdminAuth();
  if (!isAuth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createSupabaseAdmin();

    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const endDate = `${year}-${String(month).padStart(2, "0")}-${lastDay}`;

    // Calculate current week Monday and Sunday to ensure weekly schedule days across month boundaries are loaded
    const currentDay = now.getUTCDay();
    const currentMondayDiff = currentDay === 0 ? -6 : 1 - currentDay;
    const mondayDate = new Date(now);
    mondayDate.setUTCDate(now.getUTCDate() + currentMondayDiff);
    const sundayDate = new Date(mondayDate);
    sundayDate.setUTCDate(mondayDate.getUTCDate() + 6);

    const formatIso = (d: Date) => {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, "0");
      const day = String(d.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };

    const mondayStr = formatIso(mondayDate);
    const sundayStr = formatIso(sundayDate);

    const queryStartDate = mondayStr < startDate ? mondayStr : startDate;
    const queryEndDate = sundayStr > endDate ? sundayStr : endDate;

    // Execute ALL database & Auth queries in a SINGLE parallel Promise.all for maximum speed
    const [
      usersRes,
      profilesRes,
      sessionsRes,
      scheduleStudentsRes,
      registrationsRes,
      assignmentsCountRes,
      visibleAssignmentsCountRes,
      recentAssignmentsRes,
    ] = await Promise.all([
      supabase.auth.admin.listUsers().catch(err => ({ data: { users: [] }, error: err })),
      supabase.from("student_profiles").select("id, full_name, created_at"),
      supabase
        .from("teaching_sessions")
        .select("id, teaching_date, subject, student_id, students(name)")
        .gte("teaching_date", queryStartDate)
        .lte("teaching_date", queryEndDate),
      supabase.from("students").select("id, name, color"),
      supabase
        .from("schedule_registrations")
        .select(`
          id,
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
        .order("created_at", { ascending: false }),
      supabase
        .from("assignments")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("assignments")
        .select("id", { count: "exact", head: true })
        .eq("is_hidden", false),
      supabase
        .from("assignments")
        .select("id, title, subject, grade, is_hidden, created_at, duration_minutes, total_score")
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    const usersData = usersRes.data;
    const profiles = profilesRes.data || [];
    const sessionsData = sessionsRes.data || [];
    const scheduleStudents = scheduleStudentsRes.data || [];
    const registrationsData = registrationsRes.data || [];
    const assignmentsData = recentAssignmentsRes.data || [];

    const assignmentQueryError =
      assignmentsCountRes.error ||
      visibleAssignmentsCountRes.error ||
      recentAssignmentsRes.error;
    if (assignmentQueryError) {
      throw assignmentQueryError;
    }

    // Build unique system students map by normalized full_name / email
    const registeredStudentsMap = new Map<string, {
      id: string;
      full_name: string;
      email?: string;
      created_at: string;
    }>();

    (usersData?.users || []).forEach((u) => {
      const fullName = (u.user_metadata?.full_name as string | undefined)?.trim() || u.email || "Học sinh";
      const key = fullName.toLowerCase();
      if (!registeredStudentsMap.has(key)) {
        registeredStudentsMap.set(key, {
          id: u.id,
          full_name: fullName,
          email: u.email,
          created_at: u.created_at,
        });
      }
    });

    (profiles as any[]).forEach((p: any) => {
      if (p.full_name) {
        const fullName = p.full_name.trim();
        const key = fullName.toLowerCase();
        if (!registeredStudentsMap.has(key)) {
          registeredStudentsMap.set(key, {
            id: p.id,
            full_name: fullName,
            created_at: p.created_at || new Date().toISOString(),
          });
        }
      }
    });

    const registeredStudents = Array.from(registeredStudentsMap.values()).sort((a, b) =>
      a.full_name.localeCompare(b.full_name, "vi")
    );

    // Count monthly sessions (strictly within current month) per student
    const monthlySessionsInMonth = sessionsData.filter((sess: any) =>
      sess.teaching_date >= startDate && sess.teaching_date <= endDate
    );

    const sessionsPerStudent: Record<string, { count: number; subjects: Record<string, number> }> = {};

    monthlySessionsInMonth.forEach((sess: any) => {
      const studentName = sess.students?.name?.trim() || "";
      if (!studentName) return;
      const key = studentName.toLowerCase();
      if (!sessionsPerStudent[key]) {
        sessionsPerStudent[key] = { count: 0, subjects: {} };
      }
      sessionsPerStudent[key].count += 1;
      const subj = sess.subject || "Khác";
      sessionsPerStudent[key].subjects[subj] = (sessionsPerStudent[key].subjects[subj] || 0) + 1;
    });

    // Group weekly registered shifts by day of week (2..8) and by student
    const weeklyShiftsByDay: Record<number, Array<{
      registrationId: string;
      studentId: string;
      studentName: string;
      shiftName: string;
      startTime: string;
      endTime: string;
    }>> = { 2: [], 3: [], 4: [], 5: [], 6: [], 7: [], 8: [] };

    const studentWeeklyRegistrations: Record<string, Array<{
      dayOfWeek: number;
      shiftName: string;
      startTime: string;
      endTime: string;
    }>> = {};

    registrationsData.forEach((reg: any) => {
      const studentName = reg.student_profiles?.full_name?.trim() || "Học sinh";
      const studentId = reg.student_id;
      const dayOfWeek = reg.available_schedules?.day_of_week;
      const shift = reg.available_schedules?.shifts;

      if (dayOfWeek && shift) {
        const shiftItem = {
          registrationId: reg.id,
          studentId,
          studentName,
          shiftName: shift.name,
          startTime: shift.start_time,
          endTime: shift.end_time,
        };

        if (weeklyShiftsByDay[dayOfWeek]) {
          weeklyShiftsByDay[dayOfWeek].push(shiftItem);
        }

        const studentKey = studentName.toLowerCase();
        if (!studentWeeklyRegistrations[studentKey]) {
          studentWeeklyRegistrations[studentKey] = [];
        }
        studentWeeklyRegistrations[studentKey].push({
          dayOfWeek,
          shiftName: shift.name,
          startTime: shift.start_time,
          endTime: shift.end_time,
        });
      }
    });

    const totalAssignments = assignmentsCountRes.count ?? 0;
    const visibleAssignments = visibleAssignmentsCountRes.count ?? 0;

    // Combine student items for dashboard UI
    const studentsOverview = registeredStudents.map((st) => {
      const key = st.full_name.toLowerCase();
      const sessionInfo = sessionsPerStudent[key] || { count: 0, subjects: {} };
      const weeklyRegs = (studentWeeklyRegistrations[key] || []).sort((a, b) => {
        if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
        return a.startTime.localeCompare(b.startTime);
      });

      return {
        id: st.id,
        fullName: st.full_name,
        email: st.email,
        createdAt: st.created_at,
        monthlySessionCount: sessionInfo.count,
        sessionSubjects: sessionInfo.subjects,
        registeredWeeklyShifts: weeklyRegs,
      };
    });

    return NextResponse.json(
      {
        summary: {
          totalSystemStudents: registeredStudents.length,
          totalMonthlySessions: monthlySessionsInMonth.length,
          totalWeeklyShifts: registrationsData.length,
          totalAssignments,
          visibleAssignments,
          currentMonth: month,
          currentYear: year,
        },
        students: studentsOverview,
        weeklyShiftsByDay,
        scheduleStudents: scheduleStudents.map((s: any) => ({ id: s.id, name: s.name, color: s.color })),
        monthlySessions: sessionsData.map((s: any) => ({
          id: s.id,
          teaching_date: s.teaching_date,
          subject: s.subject,
          student_id: s.student_id,
          studentName: s.students?.name,
        })),
        recentAssignments: assignmentsData,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
          "Pragma": "no-cache",
        },
      }
    );
  } catch (error) {
    console.error("Dashboard Stats API Error:", error);
    return NextResponse.json({ error: (error as Error).message || "Lỗi tải thống kê" }, { status: 500 });
  }
}
