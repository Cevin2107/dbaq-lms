import { createHash } from "node:crypto";
import type { calendar_v3 } from "googleapis";

const vietnamOffset = 7 * 60 * 60 * 1000;

// Setup Google auth
const getCalendarClient = async () => {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY;
  const calendarId = process.env.GOOGLE_CALENDAR_ID;

  if (!email || !privateKey || !calendarId) {
    console.warn("Google Calendar environment variables are not configured. Sync skipped.");
    return null;
  }

  try {
    const { google } = await import("googleapis");
    const auth = new google.auth.JWT({
      email: email,
      key: privateKey.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/calendar"]
    });
    return google.calendar({ version: "v3", auth });
  } catch (error) {
    console.error("Failed to initialize Google Calendar client:", error);
    return null;
  }
};

// Map day_of_week (2-8, where 2 is Monday, 8 is Sunday) to JS day (0-6, where 0 is Sunday, 1 is Monday)
const mapDayOfWeekToJsDay = (dayOfWeek: number): number => {
  return dayOfWeek === 8 ? 0 : dayOfWeek - 1;
};

/**
 * Calculates the next occurrence of a weekday at a given time in Vietnam timezone (GMT+7)
 */
export function getNextWeekdayDateTime(dayOfWeek: number, timeStr: string, now = new Date()): Date {
  const targetJsDay = mapDayOfWeekToJsDay(dayOfWeek);
  
  // Vietnam offset is GMT+7 (7 hours = 7 * 60 * 60 * 1000 ms)
  const vnTime = new Date(now.getTime() + (7 * 60 * 60 * 1000));
  
  const currentJsDay = vnTime.getUTCDay();
  let daysDiff = targetJsDay - currentJsDay;
  if (daysDiff < 0) {
    daysDiff += 7;
  } else if (daysDiff === 0) {
    // If it's today, check if the shift time has already passed
    const [hours, minutes] = timeStr.split(":").map(Number);
    const vnCurrentHours = vnTime.getUTCHours();
    const vnCurrentMinutes = vnTime.getUTCMinutes();
    if (hours < vnCurrentHours || (hours === vnCurrentHours && minutes <= vnCurrentMinutes)) {
      daysDiff += 7;
    }
  }

  // Find the target date
  const targetVnDate = new Date(vnTime);
  targetVnDate.setUTCDate(vnTime.getUTCDate() + daysDiff);
  
  const [h, m, s] = timeStr.split(":").map(Number);
  
  const year = targetVnDate.getUTCFullYear();
  const month = String(targetVnDate.getUTCMonth() + 1).padStart(2, "0");
  const date = String(targetVnDate.getUTCDate()).padStart(2, "0");
  
  // Format: "YYYY-MM-DDTHH:mm:ss" in Vietnam timezone
  const isoStr = `${year}-${month}-${date}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s || 0).padStart(2, "0")}`;
  
  // Return the Date object in UTC corresponding to that Vietnam time
  return new Date(`${isoStr}+07:00`);
}

/**
 * Calculates the first occurrence of a weekday in a specific month in Vietnam timezone (GMT+7)
 */
export function getFirstWeekdayDateTimeInMonth(
  targetYear: number,
  targetMonth: number, // 1-12
  dayOfWeek: number,
  timeStr: string
): { startDateTime: Date; endDateTime: Date; untilStr: string } {
  const targetJsDay = mapDayOfWeekToJsDay(dayOfWeek);

  // Find the first day of targetMonth that matches targetJsDay
  let firstDayDate = 1;
  for (let d = 1; d <= 7; d++) {
    // Note: Month in JS Date constructor is 0-indexed
    const checkDate = new Date(Date.UTC(targetYear, targetMonth - 1, d, 12, 0, 0));
    if (checkDate.getUTCDay() === targetJsDay) {
      firstDayDate = d;
      break;
    }
  }

  const [h, m, s] = timeStr.split(":").map(Number);
  const yearStr = String(targetYear);
  const monthStr = String(targetMonth).padStart(2, "0");
  const dateStr = String(firstDayDate).padStart(2, "0");

  const startIsoStr = `${yearStr}-${monthStr}-${dateStr}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s || 0).padStart(2, "0")}`;
  const startDateTime = new Date(`${startIsoStr}+07:00`);

  // Last day of targetMonth
  const untilStr = recurrenceDate(new Date(Date.UTC(targetYear, targetMonth, 1) - vietnamOffset - 1000));

  return { startDateTime, endDateTime: startDateTime, untilStr };
}

type CalendarMonth = { year: number; month: number };

export function getVietnamCalendarMonth(date = new Date()): CalendarMonth {
  const local = new Date(date.getTime() + vietnamOffset);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1 };
}

function recurrenceDate(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function endOnStartDate(start: Date, time: string) {
  const end = new Date(start.getTime() + vietnamOffset);
  const [hour, minute, second = 0] = time.split(":").map(Number);
  end.setUTCHours(hour, minute, second, 0);
  if (end.getTime() - vietnamOffset < start.getTime()) end.setUTCDate(end.getUTCDate() + 1);
  return new Date(end.getTime() - vietnamOffset);
}

function makeCalendarEvent(
  studentName: string, shiftName: string, startTime: string, endTime: string, start: Date, until: string,
): calendar_v3.Schema$Event {
  return {
    summary: `${studentName} - ${shiftName}`,
    description: `Lịch dạy học được tự động đồng bộ từ website.\nHọc sinh: ${studentName}\nCa học: ${shiftName} (${startTime.substring(0, 5)} - ${endTime.substring(0, 5)})`,
    start: { dateTime: start.toISOString(), timeZone: "Asia/Ho_Chi_Minh" },
    end: { dateTime: endOnStartDate(start, endTime).toISOString(), timeZone: "Asia/Ho_Chi_Minh" },
    recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${until}`],
  };
}

function calendarStatus(error: unknown) {
  const response = error as { response?: { status?: number }; status?: number; code?: number | string };
  return Number(response?.response?.status ?? response?.status ?? response?.code);
}

async function getCalendarEvent(calendar: calendar_v3.Calendar, calendarId: string, eventId: string) {
  try {
    const { data } = await calendar.events.get({ calendarId, eventId });
    return data.status === "cancelled" ? null : data;
  } catch (error) {
    if ([404, 410].includes(calendarStatus(error))) return null;
    throw error;
  }
}

function compareMonths(first: CalendarMonth, second: CalendarMonth) {
  return (first.year - second.year) * 12 + first.month - second.month;
}

export async function syncMonthlyCalendarEvent({
  registrationId, scheduleId, eventId, studentName, shiftName, dayOfWeek, startTime, endTime, month, now,
}: {
  registrationId: string; scheduleId: string; eventId: string | null;
  studentName: string; shiftName: string; dayOfWeek: number; startTime: string; endTime: string; month: CalendarMonth; now: Date;
}): Promise<{ status: "existing" | "outside-month" } | {
  status: "linked"; eventId: string; retireEventId?: string;
}> {
  const calendar = await getCalendarClient();
  if (!calendar) throw new Error("Google Calendar is not configured");
  const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
  const linked = eventId ? await getCalendarEvent(calendar, calendarId, eventId) : null;
  const linkedStart = linked?.start?.dateTime ? new Date(linked.start.dateTime) : null;
  const linkedMonth = linkedStart && Number.isFinite(linkedStart.getTime())
    ? compareMonths(getVietnamCalendarMonth(linkedStart), month) : null;
  if (linkedMonth !== null && linkedMonth > 0) return { status: "outside-month" };

  const first = getFirstWeekdayDateTimeInMonth(month.year, month.month, dayOfWeek, startTime);
  if (linkedMonth === 0 && linkedStart && linked?.end?.dateTime &&
      linked.recurrence?.some((rule) => rule.startsWith("RRULE:") && rule.slice(6).split(";").includes("FREQ=WEEKLY"))) {
    const delta = linkedStart.getTime() - first.startDateTime.getTime();
    if (delta % (7 * 24 * 60 * 60 * 1000) === 0 &&
        new Date(linked.end.dateTime).getTime() === endOnStartDate(linkedStart, endTime).getTime()) {
      return { status: "existing" };
    }
  }

  // Keep the previous occurrences when the linked series belongs to a different slot in this month.
  const start = linkedMonth === 0 ? getNextWeekdayDateTime(dayOfWeek, startTime, now) : first.startDateTime;
  if (compareMonths(getVietnamCalendarMonth(start), month) !== 0) return { status: "outside-month" };
  const event = makeCalendarEvent(studentName, shiftName, startTime, endTime, start, first.untilStr);
  const key = [
    registrationId, scheduleId, month.year, month.month, dayOfWeek, startTime, endTime,
    linkedMonth === 0 ? linked?.id ?? "" : "",
  ].join(":");
  for (let attempt = 0; attempt < 5; attempt++) {
    const stableId = createHash("sha256").update(`dbaq-month:${key}:${attempt}`).digest("hex");
    try {
      const response = await calendar.events.insert({ calendarId, requestBody: { ...event, id: stableId } });
      if (!response.data.id) throw new Error("Google Calendar did not return an event ID");
      return { status: "linked", eventId: response.data.id, retireEventId: linked?.id && linkedMonth === 0 ? linked.id : undefined };
    } catch (error) {
      if (calendarStatus(error) !== 409) throw error;
      // A retry or a parallel sync may have created this series before the database linked it.
      if (await getCalendarEvent(calendar, calendarId, stableId)) {
        return { status: "linked", eventId: stableId, retireEventId: linked?.id && linkedMonth === 0 ? linked.id : undefined };
      }
    }
  }
  throw new Error("Unable to recover a deleted monthly calendar event");
}

/**
 * Creates a weekly recurring Google Calendar event
 * Returns the event ID or null if failed
 */
export async function createCalendarEvent(
  studentName: string,
  dayOfWeek: number,
  shiftName: string,
  startTimeStr: string,
  endTimeStr: string,
  targetMonthYear?: { year: number; month: number }
): Promise<string | null> {
  const calendar = await getCalendarClient();
  if (!calendar) return null;

  try {
    const next = targetMonthYear ? null : getNextWeekdayDateTime(dayOfWeek, startTimeStr);
    const { year, month } = targetMonthYear ?? getVietnamCalendarMonth(next ?? undefined);
    const first = getFirstWeekdayDateTimeInMonth(year, month, dayOfWeek, startTimeStr);
    const event = makeCalendarEvent(studentName, shiftName, startTimeStr, endTimeStr, next ?? first.startDateTime, first.untilStr);

    const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
    const res = await calendar.events.insert({
      calendarId,
      requestBody: event,
    });

    return res.data.id || null;
  } catch (error) {
    console.error("Error creating Google Calendar event:", error);
    return null;
  }
}

/**
 * Deletes a Google Calendar event
 * If the event has past occurrences, it updates the recurrence rule to stop at the current time to preserve history.
 * If the event hasn't started yet, it deletes the event entirely.
 */
export async function deleteCalendarEvent(eventId: string, options: { discard?: boolean } = {}): Promise<void> {
  const calendar = await getCalendarClient();
  if (!calendar) return;

  try {
    const calendarId = process.env.GOOGLE_CALENDAR_ID || "primary";
    if (options.discard) {
      await calendar.events.delete({ calendarId, eventId });
      return;
    }

    const event = await getCalendarEvent(calendar, calendarId, eventId);
    if (!event) return;
    const start = event.start?.dateTime || event.start?.date;
    const now = new Date();
    if (!start || new Date(start) > now) {
      await calendar.events.delete({ calendarId, eventId });
      return;
    }

    const cutoff = recurrenceDate(now);
    const recurrence = event.recurrence?.map((rule) => {
      if (!rule.startsWith("RRULE:")) return rule;
      const until = /(?:^|;)UNTIL=(\d{8}T\d{6}Z)(?=;|$)/.exec(rule);
      if (until) return until[1] > cutoff ? rule.replace(until[1], cutoff) : rule;
      if (/(?:^|;)(?:COUNT|UNTIL)=/.test(rule.slice(6))) return rule;
      return rule + `;UNTIL=${cutoff}`;
    });
    if (recurrence?.some((rule, index) => rule !== event.recurrence?.[index])) {
      await calendar.events.patch({ calendarId, eventId, requestBody: { recurrence } });
    }
  } catch (error) {
    if ([404, 410].includes(calendarStatus(error))) return;
    console.error(`Error deleting Google Calendar event ${eventId}:`, error);
    throw error;
  }
}
