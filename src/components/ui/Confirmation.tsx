"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Button } from "@/components/ui/Button";

export function SystemDialog({ title, description, icon, footer, onClose, dismissOnBackdrop = false, children }: {
  title: string;
  description?: string;
  icon?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  dismissOnBackdrop?: boolean;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPressed = useRef(false);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onPointerDown={(event) => { backdropPressed.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        if (dismissOnBackdrop && backdropPressed.current && event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-[2rem] border border-white/80 bg-white text-slate-900 shadow-[0_24px_80px_rgba(15,23,42,0.25)] backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-[#1d1d1f] dark:text-slate-100 dark:backdrop:bg-black/55">
      <div className="p-5 sm:p-6">
        <header className="flex items-start gap-3">
          {icon && <div aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-blue-50 text-[#0066cc] dark:bg-blue-400/10 dark:text-blue-300 [&>svg]:size-5">{icon}</div>}
          <div className="min-w-0 self-center">
            <h2 id={titleId} className="text-lg font-bold leading-tight tracking-tight sm:text-xl">{title}</h2>
            {description && <p id={descriptionId} className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>}
          </div>
        </header>
        {children && <div className="mt-4">{children}</div>}
      </div>
      {footer && (
        <footer className="border-t border-slate-200/80 bg-slate-50/75 px-5 py-4 dark:border-white/10 dark:bg-white/5 sm:px-6">
          {footer}
        </footer>
      )}
    </dialog>
  );
}

export function DialogActions({ secondary, primary, extra }: {
  secondary: ReactNode;
  primary: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-end gap-2 [&>button]:min-h-11 [&>button]:min-w-24 [&>button]:flex-1 [&>button]:whitespace-normal sm:[&>button]:flex-none">
        {secondary}
        {primary}
      </div>
      {extra && <div className="flex justify-center sm:justify-start">{extra}</div>}
    </div>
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
        <SystemDialog title="Xác nhận thao tác" description={dialog.message} icon={<CircleHelp />}
          onClose={() => finish(false)}
          footer={<DialogActions
            secondary={<Button type="button" variant="outline" autoFocus onClick={() => finish(false)}>Hủy</Button>}
            primary={<Button type="button" variant="brand" onClick={() => finish(true)}>Xác nhận</Button>}
          />} />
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
