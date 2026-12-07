import { createHmac, timingSafeEqual } from "node:crypto";

export const quizSessionProofCookie = "dbaq_quiz_session";

export function createQuizSessionProof(sessionId: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Missing server key");
  return createHmac("sha256", key).update(`quiz-feedback:${sessionId}`).digest("base64url");
}

export function verifyQuizSessionProof(sessionId: string, proof?: string) {
  if (!proof) return false;
  const received = Buffer.from(proof);
  const expected = Buffer.from(createQuizSessionProof(sessionId));
  return received.length === expected.length && timingSafeEqual(received, expected);
}
