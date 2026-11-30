/** Variáveis públicas do Supabase (URL e chave publicável). A service role NUNCA entra no app. */
export function getSupabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || url.includes("SEU-PROJETO")) return null;
  return { url, key };
}

export function signupAllowed(): boolean {
  return process.env.NEXT_PUBLIC_ALLOW_SIGNUP === "true";
}
