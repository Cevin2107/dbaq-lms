export const vietnamOffset = 7 * 60 * 60 * 1000;

export type CalendarMonth = { year: number; month: number };

export function getVietnamCalendarMonth(date = new Date()): CalendarMonth {
  const local = new Date(date.getTime() + vietnamOffset);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1 };
}
