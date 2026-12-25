export const formats = ["b", "i", "u", "s", "f_18", "c_db342e", "c_f27806", "c_15a85f"] as const;
export type Format = typeof formats[number];
export type Run = { start: number; len: number; st: Format[] };

// Zalo offsets, selectionStart and JS string lengths all use UTF-16.
export function validStyles(text: string, runs: unknown): runs is Run[] {
  if (!Array.isArray(runs) || runs.length > text.length) return false;
  let end = 0;
  const splitsPair = (i: number) => /[\uDC00-\uDFFF]/.test(text.charAt(i));
  for (const r of runs) {
    if (!r || !Number.isInteger(r.start) || !Number.isInteger(r.len) || r.len < 1 ||
        r.start < end || r.start + r.len > text.length || splitsPair(r.start) || splitsPair(r.start + r.len) ||
        !Array.isArray(r.st) || !r.st.length || r.st.length > formats.length ||
        !r.st.every((s: Format) => formats.includes(s)) || new Set(r.st).size !== r.st.length ||
        r.st.filter((s: string) => s.startsWith("c_")).length > 1) return false;
    end = r.start + r.len;
  }
  return true;
}

export function marks(text: string, runs: Run[]) {
  const cells = Array.from({length: text.length}, (): Format[] => []);
  for (const r of runs) cells.fill(r.st, r.start, r.start + r.len);
  return cells;
}

export function compress(cells: Format[][]) {
  const runs: Run[] = [];
  cells.forEach((st, start) => {
    if (!st.length) return;
    const prev = runs[runs.length - 1];
    if (prev && prev.start + prev.len === start && prev.st.join() === st.join()) prev.len++;
    else runs.push({start, len: 1, st});
  });
  return runs;
}

export function automaticStyles(text: string): Run[] {
  const cells = marks(text, []);
  let offset = 0;
  for (const line of text.split("\n")) {
    const mark = (value: string, ...styles: Format[]) => {
      const pos = offset + line.indexOf(value);
      cells.fill(styles, pos, pos + value.length);
    };
    if (!offset && /^(🎓|📋|✅|📅|📊|📚|⏰|🗓️?|⚠️?|⌛|🔔)/u.test(line)) mark(line, "b", "f_18");
    else if (/^\d{2} · /.test(line)) mark(line.slice(0, 2), "b");
    else if (/^(🔷|👉)/u.test(line)) mark(line, "b");
    else if (/^(?:\d️⃣){2} /u.test(line)) mark(line.replace(/ \([^()]*\)$/, ""), "b");
    else if (/^(Tuần tới|Em làm tốt|Em nhớ chuẩn bị|Nếu còn bài|❗)/u.test(line)) mark(line, "i");
    else if (/^(Chào em!|Tài khoản|Em đã hoàn thành)/.test(line)) mark(line.split(/[!·]/)[0], "b");
    else if (/^\//.test(line)) mark(line.match(/^\/lenh [1-5]\b/)?.[0] ?? line.split(" ")[0], "b");
    if (/^(?:🕒 )?(?:🟠 |🟢 )?(?:Hạn|Còn hạn|Hôm nay|Ngày mai)/u.test(line)) {
      const urgent = line.includes("hôm nay") || text.startsWith("⌛") || text.includes("BÀI TẬP ĐÃ HẾT HẠN");
      // Long assignment lists stay neutral except for deadlines today.
      if (urgent) mark(line, "b", "c_db342e");
      else if (line.startsWith("🕒")) mark(line, "b", "c_f27806");
    } else if (!line.startsWith("❗") && !line.includes("://")) {
      for (const m of line.matchAll(/#\d+|TOÁN|LÝ|NGHỈ|Học phí dự kiến|\/diemdanh|Chưa nộp|Đã nộp|Điểm TB|đã nhận yêu cầu|đã gửi yêu cầu|đã liên kết|họ tên đầy đủ|số tương ứng|XÁC NHẬN|HỦY|\/start|\/help|\d+\/\d+ bài|\d+ giờ(?: \d+ phút)?|buổi (?:sáng|chiều|tối)/gu)) mark(m[0], "b");
      for (const m of line.matchAll(/\d{2}:\d{2}–\d{2}:\d{2}|\d{2}\/\d{2}\/\d{4}/g)) mark(m[0], "b");
    }
    const score = line.match(/(\d+(?:[.,]\d+)?)\/10(?=\s|$)/);
    if (score && /^(?:Điểm:|Điểm của em:|⭐ Điểm trung bình:)| · [0-9.,]+\/10$/.test(line) && !line.includes("://")) {
      const n = Number(score[1].replace(",", "."));
      mark(score[0], "b", n >= 8 ? "c_15a85f" : n >= 5 ? "c_f27806" : "c_db342e");
    }
    offset += line.length + 1;
  }
  return compress(cells);
}
