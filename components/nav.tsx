"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CreditCard, Home, List, Menu, Plus, TrendingUp, Wallet } from "lucide-react";
import { useQuickAdd } from "./quick-add";
import { cn } from "./ui";

import { NAV } from "./nav-items";
export { NAV };

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function Sidebar() {
  const pathname = usePathname();
  const openQuickAdd = useQuickAdd();
  return (
    <aside className="no-print sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface/60 px-3 py-5 lg:flex">
      <Link href="/" className="mb-5 flex items-center gap-2 px-2 text-lg font-semibold">
        <span className="grid size-8 place-items-center rounded-lg bg-pos font-bold text-on-accent">M</span>
        Mugod Finance
      </Link>
      <button type="button" onClick={() => openQuickAdd("expense")} className="mb-4 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-pos font-semibold text-on-accent">
        <Plus className="size-5" aria-hidden /> Adicionar
      </button>
      <nav aria-label="Principal" className="flex flex-col gap-0.5 overflow-y-auto">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? "page" : undefined}
            className={cn(
              "relative flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm transition",
              isActive(pathname, href)
                ? "bg-surface-2 font-semibold text-fg before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-pos"
                : "text-muted hover:bg-surface-2/60 hover:text-fg",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const openQuickAdd = useQuickAdd();
  const items = [
    { href: "/", label: "Painel", icon: Home },
    { href: "/extrato", label: "Extrato", icon: List },
    null,
    { href: "/cartoes", label: "Cartões", icon: CreditCard },
    { href: "/mais", label: "Mais", icon: Menu },
  ];
  return (
    <nav aria-label="Principal" className="no-print safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {items.map((item) =>
          item === null ? (
            <li key="add" className="flex items-center justify-center">
              <button type="button" onClick={() => openQuickAdd("expense")} className="-mt-5 grid size-14 place-items-center rounded-2xl bg-pos text-on-accent shadow-lg" aria-label="Adicionar lançamento">
                <Plus className="size-7" aria-hidden />
              </button>
            </li>
          ) : (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(pathname, item.href) || (item.href === "/mais" && pathname === "/mais") ? "page" : undefined}
                className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px]", isActive(pathname, item.href) ? "font-semibold text-fg" : "text-muted")}
              >
                <item.icon className="size-5" aria-hidden />
                {item.label}
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

export function QuickButtons() {
  const openQuickAdd = useQuickAdd();
  return (
    <div className="grid grid-cols-2 gap-3">
      <button type="button" onClick={() => openQuickAdd("income")} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-pos text-base font-semibold text-on-accent">
        <TrendingUp className="size-5" aria-hidden /> Recebi dinheiro
      </button>
      <button type="button" onClick={() => openQuickAdd("expense")} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-line bg-surface-2 text-base font-semibold">
        <Wallet className="size-5" aria-hidden /> Registrar gasto
      </button>
    </div>
  );
}

export function OpenQuickAdd({ tab, children, className }: { tab: "income" | "expense" | "transfer" | "savings"; children: React.ReactNode; className?: string }) {
  const openQuickAdd = useQuickAdd();
  return (
    <button type="button" onClick={() => openQuickAdd(tab)} className={className}>
      {children}
    </button>
  );
}
