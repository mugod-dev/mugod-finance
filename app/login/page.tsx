import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupNeeded } from "@/components/setup-needed";
import { getSupabaseEnv, signupAllowed } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage() {
  if (!getSupabaseEnv()) return <SetupNeeded />;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect("/");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-8 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-xl bg-pos text-xl font-bold text-on-accent">M</span>
        <div>
          <h1 className="text-xl font-semibold">Mugod Finance</h1>
          <p className="text-sm text-muted">Acesso privado</p>
        </div>
      </div>
      <LoginForm allowSignup={signupAllowed()} />
    </main>
  );
}
