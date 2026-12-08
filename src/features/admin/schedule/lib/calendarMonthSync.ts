import { getVietnamCalendarMonth, vietnamOffset, type CalendarMonth } from "@/lib/vietnamCalendar";

const completedKey = "dbaq-lms:calendar-sync:completed-month";
const snoozedKey = "dbaq-lms:calendar-sync:snoozed-date";
const memory = new Map<string, string>();

function readPreference(key: string) {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key);
  } catch (error) {
    console.warn("Calendar reminder storage is unavailable:", error);
    return memory.get(key);
  }
}

function savePreference(key: string, value: string) {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn("Could not persist calendar reminder preference:", error);
  }
}

const monthKey = ({ year, month }: CalendarMonth) => `${year}-${String(month).padStart(2, "0")}`;
const localDay = (now: Date) => new Date(now.getTime() + vietnamOffset).toISOString().slice(0, 10);

export function getCalendarReminder(now = new Date()): CalendarMonth | null {
  const month = getVietnamCalendarMonth(now);
  return readPreference(completedKey) === monthKey(month) || readPreference(snoozedKey) === localDay(now) ? null : month;
}

export function snoozeCalendarReminder(now = new Date()) {
  savePreference(snoozedKey, localDay(now));
}

export function isCalendarReminderStorageKey(key: string | null) {
  return key === null || key === completedKey || key === snoozedKey;
}

export async function syncCurrentCalendarMonth() {
  // Dismiss on confirmation even when Google Calendar returns a partial error.
  const requested = monthKey(getVietnamCalendarMonth());
  if ((readPreference(completedKey) ?? "") < requested) savePreference(completedKey, requested);
  const response = await fetch("/api/admin/schedule-registrations/apply-month", { method: "POST" }).catch((error) => {
    throw new Error("Lỗi kết nối khi đồng bộ Google Calendar.", { cause: error });
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success !== true) {
    throw new Error(typeof data?.error === "string" ? data.error : "Không thể đồng bộ lịch cho tháng này.");
  }

  const failed = Number(data.failed) || 0;
  const hasRegistrations = (Number(data.count) || 0) + (Number(data.existing) || 0) + (Number(data.outsideMonth) || 0) > 0;
  const completed = failed === 0 && hasRegistrations;
  if (completed && Number.isInteger(data.targetYear) && Number.isInteger(data.targetMonth)) {
    const synced = monthKey({ year: data.targetYear, month: data.targetMonth });
    if ((readPreference(completedKey) ?? "") < synced) savePreference(completedKey, synced);
  }

  return {
    completed,
    failed,
    message: typeof data.message === "string" ? data.message : "Đã nhận kết quả đồng bộ lịch.",
  };
}
