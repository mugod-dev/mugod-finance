"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Check, Loader2, Pencil } from "lucide-react";
import { updateField } from "@/app/actions/inline";
import { useOnline } from "./action-form";
import { cn } from "./ui";

type Option = { value: string; label: string };

/**
 * Valor que vira campo ao clicar. Enter ou sair do campo salva; Esc cancela.
 * Selects salvam ao escolher. Erros aparecem logo abaixo, sem perder o que foi digitado.
 */
export function InlineEdit({
  entity,
  id = "",
  field,
  value,
  display,
  type = "text",
  options,
  label,
  align = "left",
  extra,
  className,
  prefix,
}: {
  entity: string;
  id?: string;
  field: string;
  /** Valor inicial do campo de edição (ex.: "1234,56", "2026-11-30", id de categoria). */
  value: string;
  /** Como aparece quando não está editando. */
  display: ReactNode;
  type?: "text" | "money" | "date" | "number" | "select";
  options?: Option[];
  label: string;
  align?: "left" | "right";
  extra?: Record<string, string>;
  className?: string;
  prefix?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const online = useOnline();
  const skipBlur = useRef(false);

  const save = (next: string) => {
    if (next === value) {
      setEditing(false);
      setError(null);
      return;
    }
    if (!online) {
      setError("Sem internet: não foi salvo.");
      return;
    }
    start(async () => {
      const fd = new FormData();
      fd.set("entity", entity);
      fd.set("id", id);
      fd.set("field", field);
      fd.set("value", next);
      for (const [k, v] of Object.entries(extra ?? {})) fd.set(k, v);
      const result = await updateField(null, fd);
      if (result.ok) {
        setEditing(false);
        setError(null);
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      } else {
        setError(result.fieldErrors?.value ?? result.message ?? "Não foi possível salvar.");
      }
    });
  };

  if (!editing) {
    return (
      <span className={cn("inline-flex max-w-full min-w-0 flex-col", align === "right" && "items-end", className)}>
        <button
          type="button"
          onClick={() => {
            setDraft(value);
            setEditing(true);
          }}
          aria-label={`Editar ${label}`}
          className={cn(
            "group inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg border border-transparent px-1.5 text-left transition hover:border-line hover:bg-surface-2",
            align === "right" && "justify-end",
          )}
        >
          <span className="truncate">{display}</span>
          {pending ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin text-muted" aria-hidden />
          ) : saved ? (
            <Check className="size-3.5 shrink-0 text-pos" aria-hidden />
          ) : (
            <Pencil className="size-3 shrink-0 text-muted opacity-40 transition group-hover:opacity-100" aria-hidden />
          )}
        </button>
        {saved && <span className="sr-only" role="status">{label} salvo</span>}
      </span>
    );
  }

  const inputBase = "min-h-9 w-full rounded-lg border border-info bg-bg px-2 text-base text-fg outline-none disabled:opacity-60";
  return (
    <span className={cn("inline-flex w-full flex-col gap-1", align === "right" && "items-end", className)}>
      {type === "select" ? (
        <select
          autoFocus
          aria-label={label}
          value={draft}
          disabled={pending}
          onChange={(e) => {
            setDraft(e.target.value);
            skipBlur.current = true;
            save(e.target.value);
          }}
          onBlur={() => {
            if (skipBlur.current) {
              skipBlur.current = false;
              return;
            }
            setEditing(false);
          }}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
          className={inputBase}
        >
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <span className="relative w-full">
          {prefix && <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-sm text-muted">{prefix}</span>}
          <input
            autoFocus
            aria-label={label}
            type={type === "date" ? "date" : type === "number" ? "number" : "text"}
            inputMode={type === "money" ? "decimal" : type === "number" ? "numeric" : undefined}
            value={draft}
            disabled={pending}
            onChange={(e) => setDraft(e.target.value)}
            onFocus={(e) => type !== "date" && e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                skipBlur.current = true;
                save(draft);
              }
              if (e.key === "Escape") {
                skipBlur.current = true;
                setError(null);
                setEditing(false);
              }
            }}
            onBlur={() => {
              if (skipBlur.current) {
                skipBlur.current = false;
                return;
              }
              save(draft);
            }}
            className={cn(inputBase, type === "money" && "tabular", prefix && "pl-8", align === "right" && "text-right")}
          />
        </span>
      )}
      {error && (
        <span role="alert" className="text-xs text-neg">
          {error}
        </span>
      )}
    </span>
  );
}
