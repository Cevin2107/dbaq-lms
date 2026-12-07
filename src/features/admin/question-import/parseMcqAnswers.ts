export function parseMcqAnswers(rawText: string): Array<"A" | "B" | "C" | "D"> {
  const lines = rawText.split("\n");
  const results: Array<"A" | "B" | "C" | "D"> = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || /^[\s|:-]+$/.test(trimmed)) continue;

    const cleanLine = trimmed.replace(/^\|/, "").replace(/\|$/, "");
    const parts = cleanLine.split("|").map((p) => p.trim()).filter(Boolean);

    // Skip table header row
    if (
      parts.length >= 2 &&
      /^(câu|stt|stt câu|index)$/i.test(parts[0]) &&
      /^(đáp án|hướng dẫn|answer)$/i.test(parts[1])
    ) {
      continue;
    }

    // 1. Table format e.g. "| 1 | A |" or "| 11 | B |"
    if (parts.length >= 2) {
      const col2 = parts[1].toUpperCase();
      const match = col2.match(/\b([A-D])\b/);
      if (match) {
        results.push(match[1] as "A" | "B" | "C" | "D");
        continue;
      }
    }

    // 2. List format e.g. "Câu 1: A", "1. A", "11 - B", "1) C"
    const listMatch = trimmed.match(/(?:câu\s*\d+|\d+)[\s.:)\-\|]+([a-d])\b/i);
    if (listMatch) {
      results.push(listMatch[1].toUpperCase() as "A" | "B" | "C" | "D");
      continue;
    }

    // 3. Inline format e.g. "1A 2B 3C" or "1.A 2.B"
    const matches = Array.from(trimmed.matchAll(/(?:\b\d+[\s.:)\-]*|\b)([a-d])\b/gi));
    if (matches.length > 0) {
      for (const m of matches) {
        if (m[1]) results.push(m[1].toUpperCase() as "A" | "B" | "C" | "D");
      }
    }
  }

  return results;
}
