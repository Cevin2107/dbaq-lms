export interface ParsedQuizQuestion {
  question: string;
  options: { A: string; B: string; C: string; D: string };
  correctAnswer: "A" | "B" | "C" | "D" | null;
  errors: string[];
}

function stripOptionPrefix(text: string, letter: string): string {
  const pattern = new RegExp(`^\\s*(?:\\*\\*)?\\s*${letter}\\s*[\\).:-]\\s*(?:\\*\\*)?\\s*`, "i");
  return text.replace(pattern, "").trim();
}

function stripQuestionPrefix(text: string): string {
  return text
    .replace(/^\s*(?:\*\*)?\s*(?:Câu|Question|Q|Bài)\s*\d+[\s.:)\-]*\s*(?:\*\*)?/i, "")
    .trim();
}

export function parseLatexQuizText(text: string): ParsedQuizQuestion[] {
  // Split on "Câu X", "Bài X", "Question X"
  const blocks = text.split(/(?=(?:^|\n)\s*(?:\*\*)?(?:Câu|Question|Q|Bài)\s*\d+)/i).filter(Boolean);
  const questions: ParsedQuizQuestion[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    let stem = "";
    const options: { A: string; B: string; C: string; D: string } = { A: "", B: "", C: "", D: "" };
    let foundOptions = false;
    let detectedAnswer: "A" | "B" | "C" | "D" | null = null;

    for (const line of lines) {
      const cleanLine = line.replace(/^\s*\*\*\s*/, "").replace(/\s*\*\*\s*$/, "").trim();

      // Check if line indicates correct answer, e.g., "Đáp án: A" or "Chọn A"
      const ansMatch = cleanLine.match(/^(?:Đáp án|Chọn|Key|Answer)\s*[:.-]?\s*([A-D])\b/i);
      if (ansMatch) {
        detectedAnswer = ansMatch[1].toUpperCase() as "A" | "B" | "C" | "D";
        continue;
      }

      // Check for Option A, B, C, D
      // Also handles when multiple options are on the same line: "A. x    B. y    C. z    D. w"
      const multiOptMatch = cleanLine.match(/A[\).:-]\s*(.*?)\s+B[\).:-]\s*(.*?)\s+C[\).:-]\s*(.*?)\s+D[\).:-]\s*(.*)$/i);
      if (multiOptMatch) {
        foundOptions = true;
        options.A = multiOptMatch[1].trim();
        options.B = multiOptMatch[2].trim();
        options.C = multiOptMatch[3].trim();
        options.D = multiOptMatch[4].trim();
        continue;
      }

      const optionMatch = cleanLine.match(/^(?:\*\*)?\s*([ABCD])\s*[\).:-]\s*(?:\*\*)?\s*(.*)$/i);
      if (optionMatch) {
        foundOptions = true;
        const key = optionMatch[1].toUpperCase() as "A" | "B" | "C" | "D";
        options[key] = stripOptionPrefix(optionMatch[2] || "", key);
      } else if (!foundOptions) {
        stem += (stem ? "\n" : "") + line;
      }
    }

    stem = stripQuestionPrefix(stem);

    if (stem || options.A || options.B || options.C || options.D) {
      const errors: string[] = [];
      if (!stem) errors.push("Thiếu nội dung câu hỏi");
      if (!options.A) errors.push("Thiếu lựa chọn A");
      if (!options.B) errors.push("Thiếu lựa chọn B");
      if (!options.C) errors.push("Thiếu lựa chọn C");
      if (!options.D) errors.push("Thiếu lựa chọn D");

      questions.push({
        question: stem,
        options,
        correctAnswer: detectedAnswer,
        errors,
      });
    }
  }

  return questions;
}
