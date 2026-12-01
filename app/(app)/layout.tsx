import { BottomNav, Sidebar } from "@/components/nav";
import { OfflineBanner } from "@/components/offline-banner";
import { QuickAddProvider } from "@/components/quick-add";
import { SetupNeeded } from "@/components/setup-needed";
import { getSnapshot } from "@/lib/data";
import { formOptions } from "@/lib/form-options";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { isDemo } from "@/lib/demo";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const demo = isDemo();
  if (!getSupabaseEnv() && !demo) return <SetupNeeded />;
  const snapshot = await getSnapshot();
  return (
    <QuickAddProvider options={formOptions(snapshot)}>
      <OfflineBanner />
      {demo && (
        <div role="status" className="no-print bg-info px-4 py-2 text-center text-sm font-medium text-black">
          Modo demonstração local: dados fictícios, nada é salvo.
        </div>
      )}
      <div className="flex min-h-dvh">
        <Sidebar />
        <main className="safe-top mx-auto w-full max-w-[1440px] min-w-0 px-4 pt-5 pb-28 lg:px-8 lg:pb-10">{children}</main>
      </div>
      <BottomNav />
    </QuickAddProvider>
  );
}
