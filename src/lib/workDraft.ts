export type DraftFields = Record<string, string>;

const imageKey = "__essayImage:";

export function readDraftFields(value: unknown): DraftFields {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] =>
    entry[0] !== "__sessionMeta" && typeof entry[1] === "string"));
}

export function packWorkDraft(answers: DraftFields, essayImages: DraftFields = {}): DraftFields {
  return {
    ...answers,
    ...Object.fromEntries(Object.entries(essayImages).map(([id, value]) => [imageKey + id, value])),
  };
}

export function splitWorkDraft(value: unknown) {
  const answers: DraftFields = {};
  const essayImages: DraftFields = {};
  for (const [id, field] of Object.entries(readDraftFields(value))) {
    if (id.startsWith(imageKey)) essayImages[id.slice(imageKey.length)] = field;
    else answers[id] = field;
  }
  return { answers, essayImages };
}

export function countDraftAnswers(value: unknown) {
  const { answers, essayImages } = splitWorkDraft(value);
  return new Set([
    ...Object.keys(answers).filter((id) => answers[id].trim()),
    ...Object.keys(essayImages).filter((id) => essayImages[id].trim()),
  ]).size;
}

export function workDraftChanges(current: DraftFields, baseline: DraftFields) {
  const ids = new Set([...Object.keys(current), ...Object.keys(baseline)]);
  return Object.fromEntries([...ids].filter((id) => (current[id] ?? "") !== (baseline[id] ?? ""))
    .map((id) => [id, current[id] ?? ""]));
}
