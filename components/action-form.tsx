"use client";

import { createContext, useActionState, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Action, ActionResult } from "@/lib/action-types";
import { buttonClass, cn, type ButtonVariant } from "./ui";

const FieldErrors = createContext<Record<string, string> | undefined>(undefined);

export function useFieldError(name: string) {
  return useContext(FieldErrors)?.[name];
}

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** Gera um id por tentativa de envio; o banco usa esse id para nunca duplicar o lançamento. */
function RequestId() {
  const [id] = useState(() => crypto.randomUUID());
  return <input type="hidden" name="client_request_id" value={id} />;
}

export function ActionForm({
  action,
  children,
  submitLabel = "Salvar",
  submitVariant = "primary",
  className,
  onSuccess,
  hideSubmit,
  renderAfter,
  compact,
}: {
  action: Action;
  children: ReactNode;
  submitLabel?: string;
  submitVariant?: ButtonVariant;
  className?: string;
  onSuccess?: (result: ActionResult) => void;
  hideSubmit?: boolean;
  renderAfter?: (state: ActionResult) => ReactNode;
  compact?: boolean;
}) {
  const online = useOnline();
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (prev, fd) => {
    const result = await action(prev, fd);
    const next = { ...result, successCount: (prev?.successCount ?? 0) + (result.ok ? 1 : 0) };
    if (result.ok) onSuccess?.(next);
    return next;
  }, null);

  return (
    <div className={className}>
      <form key={state?.successCount ?? 0} action={formAction} className={cn("flex flex-col", compact ? "gap-2" : "gap-4")} noValidate>
        <RequestId />
        <FieldErrors.Provider value={state?.ok ? undefined : state?.fieldErrors}>{children}</FieldErrors.Provider>
        {state?.needsClosedConfirm && (
          <label className="flex items-start gap-3 rounded-xl border border-warn/50 p-3 text-sm">
            <input type="checkbox" name="allow_closed" className="mt-1 size-5 accent-[var(--warn)]" />
            <span>Confirmo que quero alterar uma fatura já fechada (ela deixará de bater com o extrato do banco se estiver errado).</span>
          </label>
        )}
        {!hideSubmit && (
          <button type="submit" disabled={pending || !online} className={buttonClass(submitVariant, compact ? "" : "w-full sm:w-auto")}>
            {!online ? "Sem conexão: nada será salvo" : pending ? "Salvando…" : submitLabel}
          </button>
        )}
      </form>
      <div aria-live="polite" className="mt-2 text-sm">
        {state?.message && (
          <p className={state.ok ? "text-pos" : "text-neg"} role={state.ok ? "status" : "alert"}>
            {state.ok ? "✓ " : "✕ "}
            {state.message}
          </p>
        )}
      </div>
      {state && renderAfter?.(state)}
    </div>
  );
}

/** Botão de envio para formulários que escondem o botão padrão. */
export function InlineSubmit({ children, variant = "secondary", className }: { children: ReactNode; variant?: ButtonVariant; className?: string }) {
  const online = useOnline();
  return (
    <button type="submit" disabled={!online} className={buttonClass(variant, className)}>
      {children}
    </button>
  );
}
