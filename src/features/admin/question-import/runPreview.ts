import type { PreparedPreview, PreviewInput, PreviewReply } from "./preparePreview";

async function prepareInChunks(input: PreviewInput, signal: AbortSignal): Promise<PreparedPreview> {
  const [{ prepareQuestions }, { getQuestionProblems }] = await Promise.all([import("./preparePreview"), import("./schema")]);
  signal.throwIfAborted();
  const questions = prepareQuestions(input);
  const problems = [];
  for (let offset = 0; offset < questions.length; offset += 4) {
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    signal.throwIfAborted();
    problems.push(...questions.slice(offset, offset + 4).map((question) => getQuestionProblems(question, input.quiz)));
  }
  return { questions, problems };
}

export function runQuestionPreview(input: PreviewInput, signal: AbortSignal): Promise<PreparedPreview> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./importPreview.worker.ts", import.meta.url));
    } catch {
      void prepareInChunks(input, signal).then(resolve, reject);
      return;
    }
    const finish = () => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      finish();
      reject(signal.reason);
    };
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event: MessageEvent<PreviewReply>) => {
      finish();
      if ("error" in event.data) reject(new Error(event.data.error));
      else resolve(event.data.preview);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish();
      void prepareInChunks(input, signal).then(resolve, reject);
    };
    worker.postMessage(input);
  });
}
