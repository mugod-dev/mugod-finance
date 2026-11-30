import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <p className="mt-2 text-muted">O endereço não existe ou o item foi removido.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-pos px-4 font-semibold text-on-accent">Voltar ao início</Link>
    </main>
  );
}
