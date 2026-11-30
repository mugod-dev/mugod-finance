export function SetupNeeded() {
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-semibold">Configuração necessária</h1>
      <p className="mt-3 text-muted">
        O Mugod Finance precisa de um projeto Supabase para guardar seus dados com segurança. Nenhum dado é salvo no navegador.
      </p>
      <ol className="mt-6 list-decimal space-y-3 pl-5 text-sm">
        <li>Crie um projeto em supabase.com e aplique as migrations da pasta <code>supabase/migrations</code>.</li>
        <li>
          No painel da hospedagem (ex.: Vercel → Settings → Environment Variables), cadastre <code>NEXT_PUBLIC_SUPABASE_URL</code> e{" "}
          <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> (Supabase → Project Settings → API).
        </li>
        <li>Faça um novo deploy. Nunca use a chave service role no app.</li>
      </ol>
    </main>
  );
}
