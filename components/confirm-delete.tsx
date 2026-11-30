"use client";

import { useState } from "react";
import type { Action } from "@/lib/action-types";
import { ActionForm } from "./action-form";
import { Button } from "./ui";

/** Exclusão em duas etapas: o primeiro toque só pede confirmação. */
export function ConfirmDelete({ action, id, label = "Excluir", warning, onDone, extra }: { action: Action; id: string; label?: string; warning: string; onDone?: () => void; extra?: React.ReactNode }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button variant="ghost" className="text-neg" onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  return (
    <div className="rounded-xl border border-neg/50 p-3">
      <p className="mb-2 text-sm">{warning}</p>
      <ActionForm action={action} submitLabel="Confirmar exclusão" submitVariant="danger" compact onSuccess={onDone}>
        <input type="hidden" name="id" value={id} />
        {extra}
      </ActionForm>
      <Button variant="ghost" className="mt-2" onClick={() => setAsking(false)}>
        Cancelar
      </Button>
    </div>
  );
}
