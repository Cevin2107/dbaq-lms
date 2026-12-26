const assert = require("node:assert/strict");
const ts = require("typescript"),
  fs = require("fs");
function load(name, imports = {}) {
  const out = {};
  const code = ts.transpileModule(fs.readFileSync(name, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("exports", "require", code)(
    out,
    (id) => imports[id] || require(id),
  );
  return out;
}
const calendar = load("src/lib/vietnamCalendar.ts");
const periods = new Map();
const registrations = [];
let allowed = false;
let now = new Date("2026-12-31T16:59:59Z");
const imports = {
  "server-only": {},
  "@/lib/adminAuth": { checkAdminAuth: async () => allowed },
  "@/lib/vietnamCalendar": { getVietnamCalendarMonth: () => calendar.getVietnamCalendarMonth(now) },
  "@/lib/supabaseAdmin": {
    createSupabaseAdmin: () => ({
      from(table) {
        if (table === "schedule_registrations") return { select: () => ({ data: registrations }) };
        assert.equal(table, "calendar_sync_months");
        return {
          upsert(row) {
            periods.set(row.period, row);
            return { error: null };
          },
          select: () => ({
            eq: (_, period) => ({ maybeSingle: () => ({ data: periods.get(period) }) }),
          }),
        };
      },
    }),
  },
};
imports["@/lib/googleCalendar"] = {
  ...imports["@/lib/vietnamCalendar"],
  syncMonthlyCalendarEvent: async () => ({ status: "existing" }),
};
imports["@/lib/calendarActions"] = load("src/lib/calendarActions.ts", imports);
const { GET, POST } = load("src/app/api/admin/schedule-registrations/apply-month/route.ts", imports);
(async () => {
  assert.equal((await GET()).status, 401);
  assert.equal((await POST()).status, 401);
  allowed = true;
  assert.equal((await (await POST()).json()).count, 0);
  assert.equal(periods.size, 0);
  registrations.push({ available_schedules: { shifts: {} } }, { available_schedules: null });
  assert.equal((await (await POST()).json()).failed, 1);
  assert.equal(periods.size, 0);
  registrations.pop();
  assert.equal((await (await POST()).json()).existing, 1);
  assert.deepEqual(await (await GET()).json(), { period: "2026-12", completed: true });
  now = new Date("2026-12-31T17:00:00Z");
  assert.deepEqual(await (await GET()).json(), { period: "2027-01", completed: false });
  console.log("PASS calendar status, partial sync, retry and month rollover");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
