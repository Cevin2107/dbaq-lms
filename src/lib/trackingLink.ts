import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export const trackingLinkDays = 7;
const ttl = trackingLinkDays * 24 * 60 * 60 * 1000;

export type TrackingTarget = {
  type: "assignment" | "session" | "submission";
  id: string;
};

type TrackingLink = TrackingTarget & { expiresAt: number };

export function isTrackingTarget(value: unknown): value is TrackingTarget {
  if (!value || typeof value !== "object") return false;
  const { type, id } = value as Partial<TrackingTarget>;
  return (type === "assignment" || type === "session" || type === "submission") &&
    typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}

function trackingKey() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Missing server key for tracking links");
  return createHmac("sha256", secret).update("dbaq-tracking-link:v1").digest();
}

export function createTrackingLink(target: TrackingTarget, expiresAt = Date.now() + ttl) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", trackingKey(), nonce);
  const payload = JSON.stringify({ type: target.type, id: target.id, expiresAt });
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function readTrackingLink(token: string | null): TrackingLink | null {
  if (!token || !/^[A-Za-z0-9_-]{40,300}$/.test(token)) return null;
  const key = trackingKey();
  try {
    const data = Buffer.from(token, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    const decoded = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
    const payload: unknown = JSON.parse(decoded.toString("utf8"));
    if (!isTrackingTarget(payload)) return null;
    const { expiresAt } = payload as TrackingLink;
    return Number.isSafeInteger(expiresAt) && expiresAt > Date.now() ? { ...payload, expiresAt } : null;
  } catch {
    return null;
  }
}

export function trackingRowKey(target: TrackingTarget) {
  return createHmac("sha256", trackingKey()).update(`row:${target.type}:${target.id}`).digest("base64url");
}
