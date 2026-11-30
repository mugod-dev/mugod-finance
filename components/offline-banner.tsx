"use client";

import { useOnline } from "./action-form";

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="no-print sticky top-0 z-40 bg-warn px-4 py-2 text-center text-sm font-medium text-black">
      Você está sem internet. Os dados exibidos podem estar desatualizados e nada será salvo até a conexão voltar.
    </div>
  );
}
