"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";

export function SystemDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-[2rem] border border-white/80 bg-white p-5 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-[#1d1d1f] dark:text-slate-100 sm:p-6">
      <h2 id={titleId} className="mb-4 text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </dialog>
  );
}

type Request = { message: string; finish: (accepted: boolean) => void };
const ConfirmationContext = createContext<((request: Request) => void) | null>(null);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const pending = useRef<Request | null>(null);
  const [dialog, setDialog] = useState<Request | null>(null);
  const finish = useCallback((accepted: boolean) => {
    const request = pending.current;
    pending.current = null;
    setDialog(null);
    request?.finish(accepted);
  }, []);
  const show = useCallback((request: Request) => {
    if (pending.current) {
      request.finish(false);
      return;
    }
    pending.current = request;
    setDialog(request);
  }, []);
  return (
    <ConfirmationContext.Provider value={show}>
      {children}
      {dialog && (
        <SystemDialog title="Xác nhận thao tác" onClose={() => finish(false)}>
          <p className="whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{dialog.message}</p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" autoFocus onClick={() => finish(false)}>Hủy</Button>
            <Button type="button" variant="brand" onClick={() => finish(true)}>Xác nhận</Button>
          </div>
        </SystemDialog>
      )}
    </ConfirmationContext.Provider>
  );
}

export function useConfirmation() {
  const show = useContext(ConfirmationContext);
  if (!show) throw new Error("ConfirmationProvider is missing");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useCallback((message: string) =>
    new Promise<boolean>((resolve) => show({ message, finish: (accepted) => resolve(mounted.current && accepted) })),
  [show]);
}
