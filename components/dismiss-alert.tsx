"use client";

import { X } from "lucide-react";
import { useTransition } from "react";
import { dismissAlert } from "@/app/actions/settings";

export function DismissAlert({ alertKey }: { alertKey: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-label="Marcar alerta como lido"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const fd = new FormData();
          fd.set("key", alertKey);
          await dismissAlert(null, fd);
        })
      }
      className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2"
    >
      <X className="size-4" aria-hidden />
    </button>
  );
}
