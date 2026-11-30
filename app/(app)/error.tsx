"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-md py-16 text-center">
      <h1 className="text-xl font-semibold">Não foi possível carregar seus dados</h1>
      <p className="mt-2 text-sm text-muted">Confira a conexão e tente de novo. Nenhum dado foi alterado.{error.digest ? ` (código ${error.digest})` : ""}</p>
      <button type="button" onClick={reset} className="mt-6 min-h-11 rounded-xl bg-pos px-4 font-semibold text-on-accent">Tentar de novo</button>
    </div>
  );
}
