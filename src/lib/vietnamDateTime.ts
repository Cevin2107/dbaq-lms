const localDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const vietnamOffsetMs = 7 * 60 * 60 * 1000;

export function vietnamDateTimeToISO(value?: string | null): string | null {
  if (!value) return null;
  return new Date(localDateTime.test(value) ? value + "+07:00" : value).toISOString();
}

export function vietnamDateTimeFieldValue(value?: string | null): string {
  if (!value) return "";
  if (localDateTime.test(value)) return value.slice(0, 16);
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp + vietnamOffsetMs).toISOString().slice(0, 16) : "";
}
