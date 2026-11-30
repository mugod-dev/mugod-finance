import { defineConfig, devices } from "@playwright/test";

/**
 * Sem E2E_EMAIL: roda contra o modo demonstração local (dados fictícios, nada salvo).
 * Com E2E_EMAIL/E2E_PASSWORD e as variáveis do Supabase de TESTE em .env.local: roda o fluxo autenticado real.
 */
const authenticated = !!process.env.E2E_EMAIL;
const port = Number(process.env.E2E_PORT ?? 3200);

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`, locale: "pt-BR", timezoneId: "America/Sao_Paulo", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npx next dev -p ${port}`,
        port,
        reuseExistingServer: false,
        timeout: 120_000,
        env: authenticated ? {} : { MUGOD_DEMO: "1" },
      },
});
