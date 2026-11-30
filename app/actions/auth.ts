"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv, signupAllowed } from "@/lib/supabase/env";
import type { ActionResult } from "@/lib/action-types";

export async function signIn(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { ok: false, message: "Informe e-mail e senha." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, message: "E-mail ou senha incorretos." };
  redirect("/");
}

export async function signUp(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  if (!signupAllowed()) return { ok: false, message: "Cadastro público desativado." };
  const email = String(fd.get("email") ?? "").trim();
  const password = String(fd.get("password") ?? "");
  if (!email || password.length < 8) return { ok: false, message: "Informe e-mail e uma senha com ao menos 8 caracteres." };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { ok: false, message: error.message };
  if (!data.session) return { ok: true, message: "Conta criada. Confirme o e-mail para entrar." };
  redirect("/configurar");
}

export async function signOut() {
  if (!getSupabaseEnv()) redirect("/login");
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function setTheme(theme: "dark" | "light") {
  (await cookies()).set("theme", theme === "light" ? "light" : "dark", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
