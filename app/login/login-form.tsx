"use client";

import { useState } from "react";
import { signIn, signUp } from "@/app/actions/auth";
import { ActionForm } from "@/components/action-form";
import { TextField } from "@/components/fields";

export function LoginForm({ allowSignup }: { allowSignup: boolean }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <ActionForm key={mode} action={mode === "in" ? signIn : signUp} submitLabel={mode === "in" ? "Entrar" : "Criar conta"}>
        <TextField name="email" label="E-mail" type="email" autoComplete="email" inputMode="email" required />
        <TextField name="password" label="Senha" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={mode === "up" ? 8 : undefined} />
      </ActionForm>
      {allowSignup ? (
        <button type="button" className="mt-4 min-h-11 text-sm text-info underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Criar conta (somente ambiente de desenvolvimento)" : "Já tenho conta"}
        </button>
      ) : (
        <p className="mt-4 text-xs text-muted">Cadastro público desativado. O acesso é criado pelo administrador no painel do Supabase.</p>
      )}
    </div>
  );
}
