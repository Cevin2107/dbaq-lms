type SubQuestionIdentity = { id?: string | number | null; order?: number | null };
export type TrueFalseChoice = "true" | "false";

export function normalizeTrueFalseChoice(value: unknown): TrueFalseChoice | null {
  if (value === true || value === "true" || value === "T" || value === "Đúng" || value === "dung" || value === 1 || value === "1") return "true";
  if (value === false || value === "false" || value === "F" || value === "Sai" || value === "sai" || value === 0 || value === "0") return "false";
  return null;
}

function choiceKeys(subQuestions: readonly SubQuestionIdentity[]) {
  const ids = subQuestions.map(({ id }) => id == null ? "" : String(id));
  const reserved = new Set(ids);
  const assigned = new Set<string>();
  return ids.map((id, index) => {
    const explicit = Boolean(id) && !assigned.has(id);
    let key = id;
    if (!explicit) {
      key = `sub:${index}`;
      while (reserved.has(key)) key = "_" + key;
    }
    assigned.add(key);
    return { key, explicit };
  });
}

export function readTrueFalseChoices(answer: unknown, subQuestions: readonly SubQuestionIdentity[]) {
  let parsed: unknown = answer;
  if (typeof answer === "string") {
    try { parsed = JSON.parse(answer); }
    catch { parsed = null; }
  }
  if (Array.isArray(parsed)) return subQuestions.map((_, index) => normalizeTrueFalseChoice(parsed[index]));
  if (!parsed || typeof parsed !== "object") return subQuestions.map(() => null);

  const fields = parsed as Record<string, unknown>;
  const keys = choiceKeys(subQuestions);
  const reserved = new Set(keys.map(({ key }) => key));
  // Legacy positional objects use 0 as a key. Current writes use the statement's ID.
  const zeroBased = Object.hasOwn(fields, "0") && !reserved.has("0");
  const read = (key: string) => Object.hasOwn(fields, key) ? normalizeTrueFalseChoice(fields[key]) : null;
  const used = new Set<string>();

  return keys.map(({ key, explicit }, index) => {
    if (!zeroBased || !explicit || !/^\d+$/.test(key)) {
      const value = read(key);
      if (value !== null) return value;
    }

    const letter = String.fromCharCode(97 + index);
    const position = String(zeroBased ? index : subQuestions[index].order ?? index + 1);
    for (const fallback of [letter, letter.toUpperCase(), position]) {
      const positional = zeroBased && fallback === position && /^\d+$/.test(fallback);
      if ((!positional && reserved.has(fallback)) || used.has(fallback)) continue;
      const value = read(fallback);
      if (value !== null) {
        used.add(fallback);
        return value;
      }
    }
    return null;
  });
}

export function writeTrueFalseChoice(
  subQuestions: readonly SubQuestionIdentity[], choices: readonly (TrueFalseChoice | null)[],
  index: number, value: TrueFalseChoice,
) {
  return JSON.stringify(Object.fromEntries(choiceKeys(subQuestions).flatMap(({ key }, position) => {
    const choice = position === index ? value : choices[position];
    return choice ? [[key, choice]] : [];
  })));
}
