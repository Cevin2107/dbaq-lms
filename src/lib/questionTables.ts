const mathOrCode = /\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|(?<!\\)\$\$[\s\S]*?(?<!\\)\$\$|(?<!\\)\$[^$\n]+?(?<!\\)\$|\x60[^\x60]+\x60/g;
const tableTokens = new RegExp(mathOrCode.source + /|\\[\s\S]|\|/.source, "g");

function replaceOutsideMath(value: string, replace: (plain: string) => string) {
  let result = "";
  let start = 0;
  for (const token of value.matchAll(mathOrCode)) {
    result += replace(value.slice(start, token.index)) + token[0];
    start = token.index + token[0].length;
  }
  return result + replace(value.slice(start));
}

export function splitTableCells(line: string): string[] {
  const source = line.trim();
  const cells: string[] = [];
  // Consume complete math spans, code spans and escaped characters before treating a pipe as structural.
  let start = 0;
  for (const token of source.matchAll(tableTokens)) {
    if (token[0] !== "|") continue;
    cells.push(source.slice(start, token.index));
    start = token.index + 1;
  }
  cells.push(source.slice(start));
  if (cells.length > 1 && cells[0] === "") cells.shift();
  if (cells.length > 1 && cells.at(-1) === "") cells.pop();
  return cells.map((cell) => replaceOutsideMath(cell.trim(), (plain) => plain.replace(/\\\|/g, "|").replace(/<br\s*\/?>/gi, "\n")));
}

function isCell(value: unknown): value is string | number | boolean | null {
  return value === null || ["string", "number", "boolean"].includes(typeof value);
}

function tableCell(value: string | number | boolean | null) {
  return replaceOutsideMath(String(value ?? "").replace(/\r?\n/g, "<br>"), (plain) => plain.replace(/(?<!\\)\|/g, "\\|"));
}

export function formatImportTable(value: unknown): string | null {
  const table = Array.isArray(value) ? { headers: value[0], rows: value.slice(1) } : value;
  if (!table || typeof table !== "object") return null;
  const { headers, columns, rows, caption } = table as Record<string, unknown>;
  const labels = headers ?? columns;
  if (!Array.isArray(labels) || !labels.length || !labels.every(isCell) || !Array.isArray(rows) || !rows.length) return null;

  const matrix = rows.map((row) => {
    if (Array.isArray(row)) return row;
    if (row && typeof row === "object") {
      const record = row as Record<string, unknown>;
      if (Object.keys(record).some((key) => !labels.some((label) => String(label) === key))) return null;
      return labels.map((label) => record[String(label)] ?? null);
    }
    return null;
  });
  if (matrix.some((row) => !row || row.length > labels.length || !row.every(isCell))) return null;
  const line = (row: (string | number | boolean | null)[]) => "| " + row.map(tableCell).join(" | ") + " |";
  return [
    ...(typeof caption === "string" && caption.trim() ? [caption, ""] : []),
    line(labels), line(labels.map(() => "---")),
    ...matrix.map((row) => line(labels.map((_, index) => row?.[index] ?? null))),
  ].join("\n");
}
