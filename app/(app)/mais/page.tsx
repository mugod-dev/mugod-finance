import type { Metadata } from "next";
import Link from "next/link";
import { NAV } from "@/components/nav-items";
import { PageHeader } from "@/components/ui";
import { signOut } from "@/app/actions/auth";

export const metadata: Metadata = { title: "Mais" };

export default function MaisPage() {
  return (
    <div>
      <PageHeader title="Mais" />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {NAV.filter((n) => !["/", "/extrato", "/cartoes"].includes(n.href)).map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex min-h-20 flex-col items-start justify-center gap-2 rounded-2xl border border-line bg-surface p-4">
              <Icon className="size-5 text-muted" aria-hidden />
              <span className="font-medium">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <form action={signOut} className="mt-6">
        <button type="submit" className="min-h-11 text-sm text-neg underline">Sair</button>
      </form>
    </div>
  );
}
