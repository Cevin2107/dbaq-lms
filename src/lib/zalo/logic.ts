export const adminAlerts = {
  commands: "Cho phép quản trị bằng tin nhắn riêng",
  sync: "Đầu tháng · Hỏi đồng bộ Google Calendar",
  webAttendance: "Báo khi điểm danh trên web",
  daily: "21:00 · Bài còn hạn và tình hình nộp",
  submission: "Bài vừa nộp và điểm số",
  expired: "Bài hết hạn và liên kết gia hạn",
  monthly: "23:00 ngày cuối tháng · Thống kê dạy",
  attendance: "Điểm danh · 10:00, 16:00, 21:00",
};
export const labels = {
  new: "Bài tập mới",
  daily: "Tổng hợp bài tập",
  deadline: "Nhắc hạn nộp",
  overdue: "Bài tập đã hết hạn",
  extension: "Bài tập được gia hạn",
  weekly: "Lịch tuần tới",
  changes: "Thay đổi lịch",
  lessonTomorrow: "Nhắc lịch ngày mai lúc 21:30",
  lessonToday: "Nhắc lịch theo ca hôm nay",
  results: "Điểm đã công bố",
  progress: "Tổng kết tiến độ hằng tuần",
};
export type NotificationPreferences = Partial<Record<keyof typeof labels | "empty", boolean>>;
export const reminderLabels = {
  homework: "Bài chưa nộp còn làm được",
  deadline: "Bài chưa nộp có hạn",
  week: "Các ca còn lại tuần này",
  currentWeek: "Toàn bộ lịch tuần này",
  nextWeek: "Toàn bộ lịch tuần tới",
  progress: "Tóm tắt tiến độ tuần này",
};
export type Reminder = keyof typeof reminderLabels;

export function studentSettings(settings: Settings, preferences?: NotificationPreferences): Settings {
  const result = { ...settings };
  for (const key of [...Object.keys(labels), "empty"] as (keyof NotificationPreferences)[]) {
    result[key] = settings[key] && preferences?.[key] !== false;
  }
  return result;
}

export const defaults = {
  new: true,
  daily: true,
  deadline: true,
  overdue: true,
  extension: true,
  weekly: true,
  changes: true,
  lessonTomorrow: true,
  lessonToday: true,
  results: false,
  progress: false,
  empty: false,
  dailyAt: "19:00",
  weeklyDay: 7,
  weeklyAt: "20:00",
  hours: "24",
};
export type Settings = typeof defaults;
export type Slot = { day: number; start: string; end: string; name: string };
export type Work = {
  id: string;
  title: string;
  subject: string;
  done: boolean;
  score: number | null;
  due: string | null;
  recentSubmissions?: { at: string; score: number | null }[];
};
export type Snapshot = { name: string; slots: Slot[]; work: Work[] };
export type Payload = Partial<Work> & {
  cmd?: string;
  template?: Reminder;
  adminId?: string;
  category?: string;
  verifyAdmin?: string;
  sourceJob?: string;
  styles?: import("./styles").Run[];
  text?: string;
  before?: Slot[];
  after?: Slot[];
  state?: string;
};
const scheduleChangeNote = "❗ Nếu em muốn đổi giờ học, ngày học thì nhắn trực tiếp cho anh Quân, ví dụ muốn đổi từ 08:30 thành 09:00 thì cũng nhắn anh Quân để anh biết nhé!";
const minute = 60000,
  hour = minute * 60,
  day = 24 * hour;
const vn = (time: number) => new Date(time + 7 * hour).toISOString().slice(0, 10);
const start = (date: string, time = "00:00") => Date.parse(date + "T" + time + ":00+07:00");
const weekday = (time: number) => new Date(time + 7 * hour).getUTCDay() || 7;
const dateLabel = (time: number) => vn(time).split("-").reverse().join("/");
function slotName(slot: Slot) {
  const number = /^ca\s*0?([123])$/i.exec(slot.name.trim())?.[1];
  if (number === "1") return "Ca sáng";
  if (number === "2") return "Ca chiều";
  if (number === "3") return "Ca tối";
  return slot.name;
}

const slotText = (s: Slot) =>
  (s.day === 8 ? "Chủ nhật" : "Thứ " + s.day) + " · " + s.start + "–" + s.end + " · " + slotName(s);
export function weekSchedule(slots: Slot[], date: number, nextWeek: boolean) {
  const monday = start(vn(date)) + (1 - weekday(date) + (nextWeek ? 7 : 0)) * day;
  const heading = nextWeek ? "LỊCH HỌC TUẦN TỚI" : "LỊCH HỌC HIỆN TẠI CỦA EM";
  const rows = [...slots].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
    .map((slot) => dateLabel(monday + (slot.day - 2) * day) + " · " + slotText(slot));
  return [
    "📅 " + heading,
    dateLabel(monday) + " – " + dateLabel(monday + 6 * day),
    "",
    ...(rows.length ? [...rows, "", scheduleChangeNote] : ["Mình chưa thấy em có ca học nào trong khoảng thời gian trên.", "Em đăng ký lịch ở đây nhé", "https://dbaq-lms.vercel.app/register-schedule"]),
  ].join("\n");
}
const clock = (time: number) => new Date(time + 7 * hour).toISOString().slice(11, 16);
const help =
  "Chào em! Mình là trợ lý ĐBAQ LMS. Em nhắn một trong các lệnh dưới đây để mình hỗ trợ nhé!\n/baitap · Bài chưa làm\n/lichhoc · Lịch học\n/diem · Kết quả\n/thongke · Tiến độ\n/profile · Tài khoản";

function timeRemaining(ms: number) {
  const minutes = Math.max(1, Math.ceil(ms / minute));
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours ? hours + " giờ" : "", remainder ? remainder + " phút" : ""].filter(Boolean).join(" ");
}

export function extensionMessage(work: Work, now: number) {
  const due = work.due ? Date.parse(work.due) : 0;
  if (work.done || !Number.isFinite(due) || due <= now) return;
  const root = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "https://dbaq-lms.vercel.app";
  return [
    "🗓️ BÀI TẬP ĐƯỢC GIA HẠN",
    "",
    "🔷 " + work.title,
    "🕒 Hạn mới: " + clock(due) + " " + dateLabel(due),
    "",
    "Em ơi, bài này còn " + timeRemaining(due - now) + " để làm bài. Em sắp xếp thời gian làm từng phần để ôn lại bài nhé!",
    "",
    "👉 Mở bài tập",
    root + "/assignments/" + work.id + "/start",
  ].join("\n");
}

export function weeklyProgress(student: Snapshot, now: number, end?: number) {
  const monday = start(vn(now)) + (1 - weekday(now)) * day;
  const from = end === undefined ? monday : end - 7 * day;
  const until = end ?? monday + 7 * day;
  const completed = student.work.flatMap((work) => {
    const latest = work.recentSubmissions?.filter(({ at }) => {
      const time = Date.parse(at);
      return time >= from && time < until && time <= now;
    }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    return latest ? [latest] : [];
  });
  const scores = completed.flatMap(({ score }) => typeof score === "number" ? [score] : []);
  const average = scores.length ? scores.reduce((total, score) => total + score, 0) / scores.length : null;
  return [
    "📊 TỔNG KẾT TIẾN ĐỘ TUẦN",
    dateLabel(from) + " – " + dateLabel(until - day),
    "",
    "Chào " + student.name + "! Tuần này em đã làm " + completed.length + " bài tập.",
    average === null ? "Tuần này mình chưa có điểm đã công bố để tính trung bình."
      : "⭐ Điểm trung bình: " + average.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + "/10 (" + scores.length + " bài có điểm)",
    "",
    average === null ? "Tuần tới mình cùng giữ nhịp luyện tập nhé!"
      : average >= 8 ? "Em làm tốt lắm! Tuần tới mình phát huy nhé."
      : average >= 5 ? "Tuần tới mình luyện thêm phần còn vướng để nắm bài chắc hơn nhé!"
      : "Tuần tới mình cố gắng thêm nhé. Em có thể xem lại bài đã làm và hỏi anh Quân phần chưa hiểu.",
  ].join("\n");
}

export function plan(s: Snapshot, cfg: Settings, now: number) {
  const jobs: { kind: string; key: string; expires: string; text: string }[] = [];
  const add = (kind: keyof typeof labels, key: string, end: number, text: string) => {
    if (cfg[kind] && now < end)
      jobs.push({ kind, key: kind + ":" + key, expires: new Date(end).toISOString(), text });
  };
  const today = vn(now),
    midnight = start(today),
    wd = weekday(now);
  const open = s.work.filter((w) => !w.done && (!w.due || Date.parse(w.due) > now));
  const workLine = (w: Work, highlighted = false) => {
    const link = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") + "/assignments/" + w.id + "/start";
    const due = w.due ? Date.parse(w.due) : 0;
    const tag = !due
      ? "Chưa đặt hạn"
      : (vn(due) === today ? "Hạn hôm nay" : "Còn hạn") +
        " · " +
        clock(due) +
        " " +
        dateLabel(due);
    if (highlighted) {
      return ["🔷 " + w.title, "📘 Môn: " + w.subject, "🕒 " + tag, "", "👉 Mở bài tập", link].join("\n");
    }
    return w.title + " (" + w.subject + ")\n" + tag + "\n" + link;
  };
  const list = (items: Work[], heading: string, maxPerGroup = 10) => {
    if (!items.length) return heading + "\nEm không còn bài nào cần làm lúc này nhé!";
    const dated = items.filter((w) => w.due).sort((a, b) => Date.parse(a.due!) - Date.parse(b.due!));
    const undated = items.filter((w) => !w.due);
    const digits = ["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];
    const footer = "Em xem thêm tại https://dbaq-lms.vercel.app/";
    let text = heading;
    let shown = 0;
    for (const [label, group] of [["🔷 CÓ HẠN NỘP", dated], ["🔷 KHÔNG CÓ HẠN NỘP", undated]] as const) {
      for (const [index, work] of group.slice(0, maxPerGroup).entries()) {
        const number = String(shown + 1).padStart(2, "0").split("").map((digit) => digits[Number(digit)]).join("");
        const entry = (index === 0 ? "\n\n" + label : "") + "\n\n" + number + " " + workLine(work);
        if (text.length + entry.length + footer.length + 2 > 2000) break;
        text += entry;
        shown++;
      }
    }
    return shown < items.length ? text + "\n\n" + footer : text;
  };
  const daily = start(today, cfg.dailyAt);
  const summary = list(open, "📚 BÀI TẬP CỦA EM\nChào " + s.name + "! Em còn " + open.length + " bài có thể làm.");
  if (now >= daily && (open.length || cfg.empty))
    add("daily", today, Math.min(daily + 3 * hour, midnight + day), summary);
  for (const work of s.work) {
    if (work.done || !work.due) continue;
    const due = Date.parse(work.due);
    if (!Number.isFinite(due) || due > now) continue;
    add("overdue", work.id + ":" + due, due + 6 * hour, [
      "⌛ BÀI TẬP ĐÃ HẾT HẠN",
      "",
      "🔷 " + work.title,
      "🕒 Hạn nộp: " + clock(due) + " " + dateLabel(due),
      "",
      "Em ơi, bài này đã qua hạn nộp và mình chưa thấy bài của em. Bài nộp muộn có thể áp dụng hình phạt theo quy định của anh Quân. Nếu em chưa kịp làm hoặc cần thêm thời gian, em cứ nhắn anh Quân để xin gia hạn nhé.",
    ].join("\n"));
  }
  for (const w of open) {
    add("new", w.id, now + day, "📚 BÀI TẬP MỚI\nEm ơi, mình gửi em một bài mới để luyện thêm. Khi có thời gian, em mở bài ra làm nhé!\n\n" + workLine(w, true));
    if (!w.due) continue;
    const due = Date.parse(w.due);
    for (const h of cfg.hours
      .split(",")
      .map(Number)
      .sort((a, b) => a - b)) {
      const at = due - h * hour;
      if (now < at) continue;
      add("deadline", w.id + ":" + due + ":" + h, Math.min(due, at + hour), "⏰ NHẮC HẠN NỘP\n\n" +
          "Em ơi, bài này còn " + timeRemaining(due - now) +
          " trước hạn nộp. Em dành chút thời gian làm bài để ôn lại kiến thức trước buổi học nhé!\n\n" +
          workLine(w, true));
      break;
    }
  }
  const scores = s.work.filter((w) => w.score != null);
  const scoreLine = (w: Work) => w.title + " · " + w.score + "/10";
  for (const w of scores) add("results", w.id, now + day, "📊 ĐIỂM ĐÃ CÔNG BỐ\nEm ơi, bài này đã có điểm rồi. Em có thể xem lại bài để biết phần nào mình đã làm tốt và phần nào cần luyện thêm nhé!\n\n🔷 " + w.title + "\nĐiểm của em: " + w.score + "/10");
  const slots = s.slots
    .map((slot) => {
      let at = start(today, slot.start) + (slot.day - 1 - wd) * day;
      if (at <= now) at += 7 * day;
      return { at, slot };
    })
    .sort((a, b) => a.at - b.at);
  const tomorrow = midnight + day;
  if (cfg.lessonToday) {
    for (const [period, time] of [["sáng", "07:30"], ["chiều", "11:30"], ["tối", "18:30"]]) {
      const at = start(today, time);
      if (now < at || now >= at + hour) continue;
      const upcoming = s.slots.filter((slot) => slot.day === wd + 1 &&
        slotName(slot).trim().toLowerCase() === "ca " + period && start(today, slot.start) > now);
      if (!upcoming.length) continue;
      add("lessonToday", today + ":" + time, Math.min(at + hour, ...upcoming.map(slot => start(today, slot.start))), [
        "⏰ LỊCH HỌC HÔM NAY",
        "",
        "Em ơi, buổi " + period + " hôm nay em có lịch học với anh Quân nhé!",
        "",
        "Em nhớ chuẩn bị sách vở và xem lại bài cũ một chút nhé. Hẹn gặp em đúng giờ!",
      ].join("\n"));
    }
  }
  if (cfg.lessonTomorrow && now >= start(today, "21:30")) {
    const tomorrowSlots = s.slots.filter((slot) => slot.day === weekday(tomorrow) + 1)
      .sort((a, b) => a.start.localeCompare(b.start));
    if (tomorrowSlots.length) {
      const slotsByName = [...new Set(tomorrowSlots.map((slot) => slotName(slot).toLocaleLowerCase("vi-VN")))];
      add("lessonTomorrow", vn(tomorrow), tomorrow, [
        "📅 LỊCH HỌC NGÀY MAI",
        "",
        "Em ơi, ngày mai em có lịch học với anh Quân vào " + slotsByName.join(", ") + " đấy!",
        "",
        ...tomorrowSlots.map((slot) => "🔷 " + dateLabel(tomorrow) + " · " + slotText(slot)),
        "",
        "Nếu còn bài chưa làm, em dành chút thời gian hoàn thành và xem lại kiến thức trước buổi học nhé!",
        "",
        scheduleChangeNote,
      ].join("\n"));
    }
  }
  let weekAt = start(today, cfg.weeklyAt) - ((wd - cfg.weeklyDay + 7) % 7) * day;
  if (weekAt > now) weekAt -= 7 * day;
  const monday = start(vn(weekAt)) + (8 - cfg.weeklyDay) * day;
  if (now >= weekAt && now < weekAt + 6 * hour && s.slots.length)
    add(
      "weekly",
      vn(monday),
      weekAt + 6 * hour,
      "📅 " +
        dateLabel(monday) +
        " – " +
        dateLabel(monday + 6 * day) +
        " · " +
        s.slots.length +
        " buổi\n" +
        s.slots.map((x) => dateLabel(monday + (x.day - 2) * day) + " · " + slotText(x)).join("\n") +
        "\n\n" + scheduleChangeNote,
    );
  if (now < weekAt + 6 * hour && s.work.some((work) => Array.isArray(work.recentSubmissions)))
    add("progress", vn(monday), weekAt + 6 * hour, weeklyProgress(s, now, monday));
  const commands: Record<string, string> = {
    baitap: summary,
    lichhoc:
      "📅 LỊCH HỌC 7 NGÀY TỚI\n\n" +
      (slots.map((x) => dateLabel(x.at) + " · " + slotText(x.slot)).join("\n") || "Mình chưa thấy em có ca học nào.\nEm có thể đăng ký lịch học ở đây nhé\nhttps://dbaq-lms.vercel.app/register-schedule"),
    diem: "📊 ĐIỂM ĐÃ CÔNG BỐ\n\n" + (scores.map(scoreLine).join("\n") || "Mình chưa thấy điểm nào được công bố cho em."),
    thongke: "Em đã hoàn thành " + s.work.filter((w) => w.done).length + "/" + s.work.length + " bài được giao.",
    profile: "Tài khoản đã liên kết · " + s.name,
  };
  const remainingWeek = slots.filter(({ at }) => at < midnight + (8 - wd) * day);
  const datedWork = open.filter((w) => w.due);
  const reminders: Record<Reminder, string | null> = {
    homework: open.length ? summary : null,
    currentWeek: weekSchedule(s.slots, now, false),
    nextWeek: weekSchedule(s.slots, now, true),
    progress: s.work.some((work) => Array.isArray(work.recentSubmissions)) ? weeklyProgress(s, now) : null,
    week: remainingWeek.length
      ? "📅 CÁC CA CÒN LẠI TUẦN NÀY\n\n" +
        remainingWeek.map(({ at, slot }) => dateLabel(at) + " · " + slotText(slot)).join("\n") +
        "\n\n" + scheduleChangeNote
      : null,
    deadline: datedWork.length
      ? list(datedWork, "⏰ NHẮC HẠN NỘP\nEm ơi, mình nhắc em " + datedWork.length + " bài chưa nộp còn hạn. Em xem hạn ở từng bài để ưu tiên bài gần đến hạn trước nhé!", datedWork.length)
      : null,
  };
  return {
    jobs,
    reminders,
    reply: (cmd: string) => {
      const key = cmd
        .normalize("NFD")
        .replace(/[\u0300-\u036f\s/]/g, "")
        .replace(/đ/g, "d");
      return Object.hasOwn(commands, key) ? commands[key] : help;
    },
  };
}
export function changes(before: Slot[], after: Slot[]) {
  const key = (slot: Slot) => JSON.stringify([slot.day, slot.start, slot.end, slot.name]);
  const old = new Set(before.map(key));
  const current = new Set(after.map(key));
  const removed = before.filter((slot) => !current.has(key(slot))).map(slotText);
  const added = after.filter((slot) => !old.has(key(slot))).map(slotText);
  if (!removed.length && !added.length) return null;
  return [
    "📅 LỊCH HỌC THAY ĐỔI",
    "Em ơi, lịch học của em vừa có thay đổi. Em xem lại các ca bên dưới để sắp xếp thời gian nhé!",
    ...(removed.length ? ["", "🔷 CA ĐÃ BỎ", ...removed] : []),
    ...(added.length ? ["", "🔷 CA ĐÃ THÊM", ...added] : []),
    "",
    scheduleChangeNote,
  ].join("\n");
}
export function limitText(text: string) {
  if (text.length <= 2000) return text;
  return (
    text
      .slice(0, 1940)
      .replace(/\n[^\n]*$/, "")
      .replace(/[\uD800-\uDBFF]$/, "") + "\n… Xem thêm trên ĐBAQ LMS."
  );
}
