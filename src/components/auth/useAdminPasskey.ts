"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";

const readyForMs = 4 * 60_000;
const networkTimeoutMs = 12_000;
const lastUsedKey = "dbaq-admin-used-passkey";

function hasUsedPasskey() {
  try { return localStorage.getItem(lastUsedKey) === "1"; } catch { return false; }
}

type PreparedPasskey = {
  options: PublicKeyCredentialRequestOptionsJSON;
  expiresAt: number;
};

async function requestPasskey<T>(operation: "auth-options" | "auth-verify", init: RequestInit) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), networkTimeoutMs);
  try {
    const response = await fetch(`/api/admin/passkeys/${operation}`, {
      ...init,
      method: "POST",
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await response.json().catch((error) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
    if (!response.ok || !data) {
      throw new Error(typeof data?.error === "string" ? data.error : "Không thể kết nối để xác thực Passkey.");
    }
    return data as T;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function useAdminPasskey(warmOnPageLoad = false) {
  const prepared = useRef<PreparedPasskey | null>(null);
  const pending = useRef<Promise<PreparedPasskey> | null>(null);
  const signingIn = useRef(false);
  const [error, setError] = useState("");
  const [stage, setStage] = useState<"preparing" | "authenticating" | "verifying" | null>(null);

  const getOptions = useCallback(() => {
    if (pending.current) return pending.current;
    const expiresAt = Date.now() + readyForMs;
    const request = requestPasskey<PublicKeyCredentialRequestOptionsJSON>("auth-options", {
      headers: { "x-passkey-challenge": "scoped" },
    }).then((options) => {
      const next = { options, expiresAt };
      prepared.current = next;
      return next;
    }).finally(() => {
      pending.current = null;
    });
    pending.current = request;
    return request;
  }, []);

  const prepare = useCallback(() => {
    if (signingIn.current || !browserSupportsWebAuthn() || (prepared.current && prepared.current.expiresAt > Date.now())) return;
    // A background failure leaves the button available to try again.
    void getOptions().catch(() => undefined);
  }, [getOptions]);

  useEffect(() => {
    if (!warmOnPageLoad && !hasUsedPasskey()) return;
    prepare();
    window.addEventListener("focus", prepare);
    return () => window.removeEventListener("focus", prepare);
  }, [prepare, warmOnPageLoad]);

  async function signIn() {
    if (signingIn.current) return;
    signingIn.current = true;
    setError("");
    try {
      if (!browserSupportsWebAuthn()) throw new Error("Trình duyệt này không hỗ trợ Passkey. Bạn có thể đăng nhập bằng mật khẩu.");

      let next = prepared.current;
      if (!next || next.expiresAt <= Date.now()) {
        setStage("preparing");
        next = await getOptions();
      }

      prepared.current = null;
      setStage("authenticating");
      // When prepared, call WebAuthn in the click handler before yielding to a network request.
      const assertionResponse = await startAuthentication({ optionsJSON: next.options });
      setStage("verifying");
      const result = await requestPasskey<{ ok?: boolean }>("auth-verify", {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assertionResponse, challenge: next.options.challenge }),
      });
      if (result.ok !== true) throw new Error("Không thể xác thực Passkey.");
      try { localStorage.setItem(lastUsedKey, "1"); } catch { /* Passkey still works with storage blocked. */ }
      window.location.assign("/admin/dashboard");
    } catch (cause) {
      const name = cause instanceof Error ? cause.name : "";
      if (name === "AbortError") {
        setError("Kết nối máy chủ quá hạn. Vui lòng thử lại hoặc đăng nhập bằng mật khẩu.");
      } else if (name === "NotAllowedError") {
        setError("Đã hủy xác thực hoặc thiết bị chưa lưu Passkey cho trang web này.");
      } else if (name === "SecurityError") {
        setError("Tên miền hiện tại không khớp với Passkey đã lưu.");
      } else {
        setError(cause instanceof Error ? cause.message : "Đăng nhập bằng Passkey thất bại.");
      }
    } finally {
      signingIn.current = false;
      setStage(null);
    }
  }

  const status = stage === "preparing" ? "Đang chuẩn bị Passkey…"
    : stage === "authenticating" ? "Đang mở Passkey…"
      : stage === "verifying" ? "Đang xác thực Passkey…" : "";
  return { prepare, signIn, busy: stage !== null, status, error, clearError: () => setError("") };
}
