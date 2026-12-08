"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { packWorkDraft, readDraftFields, splitWorkDraft, workDraftChanges, type DraftFields } from "@/lib/workDraft";

type PersistDraft = (sessionId: string, changes: DraftFields, keepalive: boolean) => Promise<DraftFields | void>;

export async function saveWorkDraft(sessionId: string, changes: DraftFields, keepalive = false) {
  if (!Object.keys(changes).length) return;
  const { answers, essayImages } = splitWorkDraft(changes);
  const body = JSON.stringify({ draftAnswers: answers, draftImages: essayImages });
  const response = await fetch(`/api/student-sessions/${sessionId}/draft`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: keepalive && new TextEncoder().encode(body).byteLength < 60_000,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Draft save failed (${response.status})`);
}

export async function restoreWorkDraft(sessionId: string, draftKey: string, signal: AbortSignal, legacyQuiz = false) {
  let local: DraftFields | undefined;
  let pending: DraftFields | undefined;
  let legacyImages: DraftFields = {};
  let synced = false;
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey) ?? "null");
    if (saved && (!saved.sessionId || saved.sessionId === sessionId)) {
      local = packWorkDraft(readDraftFields(saved.answers), readDraftFields(saved.essayImages));
      synced = saved.synced === true;
      if (saved.pending) pending = readDraftFields(saved.pending);
      if (saved.version !== 2) legacyImages = packWorkDraft({}, readDraftFields(saved.essayImages));
    }
  } catch (error) {
    console.warn("Unable to read local work draft:", error);
  }

  try {
    const response = await fetch(`/api/student-sessions/${sessionId}/draft`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), cache: "no-store",
    });
    if (!response.ok) throw new Error(`Draft request failed (${response.status})`);
    const data = await response.json();
    const baseline = packWorkDraft(readDraftFields(data.draftAnswers), readDraftFields(data.draftImages));
    const missingImages = Object.fromEntries(Object.entries(legacyImages).filter(([id]) => !Object.hasOwn(baseline, id)));
    const localAnswers = splitWorkDraft(local).answers;
    const legacyPending = synced ? {} : legacyQuiz
      ? Object.fromEntries(Object.entries(local ?? {}).filter(([id]) => !Object.hasOwn(baseline, id)))
      : localAnswers;
    return { baseline, current: { ...baseline, ...missingImages, ...(pending ?? legacyPending) } };
  } catch (error) {
    if (!local || signal.aborted) throw error;
    console.warn("Using local work draft:", error);
    const baseline = synced ? local : Object.fromEntries(Object.entries(local).filter(([id]) => !Object.hasOwn(pending ?? local, id)));
    return { baseline, current: { ...local, ...pending } };
  }
}

export function useDraftSync({ sessionId, draftKey, current, baseline, ready, paused, persist = saveWorkDraft }: {
  sessionId: string | null;
  draftKey: string;
  current: DraftFields;
  baseline: MutableRefObject<DraftFields>;
  ready: boolean;
  paused: boolean;
  persist?: PersistDraft;
}) {
  const queue = useRef<Promise<void>>(Promise.resolve());
  const sending = useRef<DraftFields | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const latest = useRef(current);
  latest.current = current;
  const [isOnline, setOnline] = useState(true);
  const [isSaving, setSaving] = useState(false);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const [lastCloudSave, setLastCloudSave] = useState<number | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const cacheDraft = useCallback(() => {
    const fields = latest.current;
    const pending = {
      ...workDraftChanges(fields, baseline.current),
      ...(sending.current && workDraftChanges(fields, { ...baseline.current, ...sending.current })),
    };
    if (!Object.keys(fields).length && !Object.keys(pending).length) return;
    const { answers, essayImages } = splitWorkDraft(fields);
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        version: 2, sessionId, answers, essayImages, pending, synced: !Object.keys(pending).length,
      }));
      setHasLocalDraft(true);
    } catch (error) {
      console.warn("Unable to cache work draft:", error);
      setHasLocalDraft(false);
    }
  }, [baseline, draftKey, sessionId]);

  const flush = useCallback((keepalive = false) => {
    if (!ready || !sessionId) return Promise.reject(new Error("Work session not ready"));
    const task = queue.current.then(async () => {
      const changed = workDraftChanges(latest.current, baseline.current);
      if (!Object.keys(changed).length) return;
      setSaving(true);
      sending.current = changed;
      try {
        const confirmed = await persist(sessionId, changed, keepalive);
        baseline.current = { ...baseline.current, ...changed, ...confirmed };
        sending.current = null;
        if (!pausedRef.current) cacheDraft();
        setLastCloudSave(Date.now());
        setSaveFailed(false);
      } catch (error) {
        setSaveFailed(true);
        throw error;
      } finally {
        sending.current = null;
        setSaving(false);
      }
    });
    queue.current = task.catch(() => {});
    return task;
  }, [baseline, cacheDraft, persist, ready, sessionId]);

  useEffect(() => {
    if (ready && !paused) cacheDraft();
  }, [current, cacheDraft, paused, ready]);

  useEffect(() => {
    if (!ready || paused || !isOnline) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      void flush().catch((error) => {
        console.warn("Unable to sync work draft:", error);
        if (!stopped) timer = setTimeout(attempt, 5000);
      });
    };
    timer = setTimeout(attempt, 650);
    const flushOnExit = () => {
      clearTimeout(timer);
      void flush(true).catch((error) => {
        console.warn("Unable to flush work draft on hide:", error);
        if (!stopped) timer = setTimeout(attempt, 5000);
      });
    };
    const flushOnHide = () => { if (document.hidden) flushOnExit(); };
    document.addEventListener("visibilitychange", flushOnHide);
    window.addEventListener("pagehide", flushOnExit);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", flushOnHide);
      window.removeEventListener("pagehide", flushOnExit);
    };
  }, [current, flush, isOnline, paused, ready]);

  const pendingCloud = ready && Object.keys(workDraftChanges(current, baseline.current)).length > 0;
  return { flush, lastCloudSave, isSaving, isOnline, hasLocalDraft, saveFailed, pendingCloud };
}
