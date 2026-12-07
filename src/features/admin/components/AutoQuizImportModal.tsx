"use client";

import { AiGeneratorModal } from "./AiGeneratorModal";
import type { ComponentProps } from "react";

export { parseLatexQuizText, type ParsedQuizQuestion } from "../question-import/parseLatexQuizText";

export function AutoQuizImportModal(props: Omit<ComponentProps<typeof AiGeneratorModal>, "isQuiz">) {
  return <AiGeneratorModal {...props} isQuiz />;
}
