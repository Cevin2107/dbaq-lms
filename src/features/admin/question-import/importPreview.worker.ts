import { prepareQuestions, type PreviewInput, type PreviewReply } from "./preparePreview";
import { getQuestionProblems } from "./schema";

self.onmessage = (event: MessageEvent<PreviewInput>) => {
  let reply: PreviewReply;
  try {
    const questions = prepareQuestions(event.data);
    reply = { preview: { questions, problems: questions.map((question) => getQuestionProblems(question, event.data.quiz)) } };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : "Không đọc được bộ đề." };
  }
  self.postMessage(reply);
};
