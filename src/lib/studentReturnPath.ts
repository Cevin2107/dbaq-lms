export function getStudentReturnPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return "/";
  const base = "https://student.invalid";
  const url = new URL(value, base);
  if (url.origin !== base) return "/";
  const allowed = url.pathname === "/" || url.pathname === "/register-schedule" ||
    /^\/assignments\/[a-z0-9-]+(?:\/(?:start|result))?\/?$/i.test(url.pathname);
  return allowed ? url.pathname + url.search + url.hash : "/";
}
