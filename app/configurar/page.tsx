import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SetupNeeded } from "@/components/setup-needed";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/finance/dates";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Configuração inicial" };

export default async function ConfigurarPage() {
  if (!getSupabaseEnv()) return <SetupNeeded />;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: settings } = await supabase.from("settings").select("onboarded_at").maybeSingle();
  if (settings?.onboarded_at) redirect("/");
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Configuração inicial</h1>
      <p className="mt-2 text-sm text-muted">
        Informe os valores reais de hoje, conferindo no app de cada banco. Nada é preenchido por suposição; campos vazios não viram zero escondido.
      </p>
      <OnboardingForm today={todayISO()} />
    </main>
  );
}
