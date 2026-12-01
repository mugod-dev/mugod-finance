import { expect, test } from "@playwright/test";

test.skip(!!process.env.E2E_EMAIL, "Modo autenticado: veja auth-flow.spec.ts");

const PAGES: [string, string][] = [
  ["/extrato", "Extrato"],
  ["/receitas", "Receitas"],
  ["/contas", "Contas"],
  ["/cartoes", "Cartões"],
  ["/caixinha", "Caixinha"],
  ["/metas", "Metas"],
  ["/orcamento", "Orçamento"],
  ["/disciplina", "Disciplina"],
  ["/calendario", "Calendário"],
  ["/relatorios", "Relatórios"],
  ["/assistente", "Assistente"],
  ["/configuracoes", "Configurações"],
];

test("painel mostra tudo numa tela e o aviso de demonstração", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Modo demonstração local")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Painel" })).toBeVisible();
  await expect(page.getByText(/Dinheiro livre até/i)).toBeVisible();
  for (const section of ["Contas", "Cartões", "Metas e caixinha", "Receitas por fonte", "Para onde foi o dinheiro", "Próximas contas"]) {
    await expect(page.getByRole("region", { name: section, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: /Lançamentos de/ })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("campo editável vira input, salva com Enter e mostra o retorno", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Editar saldo de Conta Demo A" });
  await button.click();
  const input = page.getByRole("textbox", { name: "saldo de Conta Demo A" });
  await expect(input).toBeFocused();
  await input.fill("1.500,00");
  await input.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Modo demonstração: nada é salvo." })).toBeVisible();
  await input.press("Escape");
  await expect(page.getByRole("button", { name: "Editar saldo de Conta Demo A" })).toBeVisible();
});

for (const [path, title] of PAGES) {
  test(`${title} abre sem erro e sem rolagem lateral`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("formulário rápido abre, troca para cartão e não salva no modo demo", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Gasto", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Valor", { exact: true }).fill("300,00");
  await dialog.getByLabel("Pagou com").selectOption({ label: "Cartão Demo" });
  await expect(dialog.getByLabel("Parcelas")).toBeVisible();
  await dialog.getByLabel("Parcelas").fill("3");
  await dialog.getByRole("button", { name: "Registrar compra no cartão" }).click();
  await expect(dialog.getByText("Modo demonstração: nada é salvo.")).toBeVisible();
});

test("assistente responde com regra local", async ({ page }) => {
  await page.goto("/assistente?q=quanto%20posso%20gastar%20hoje");
  await expect(page.getByText(/Você pode gastar R\$/)).toBeVisible();
});

test("manifesto PWA e ícone próprios", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.lang).toBe("pt-BR");
  expect(manifest.display).toBe("standalone");
  const icon = await request.get("/icon");
  expect(icon.headers()["content-type"]).toContain("image/png");
});

test("páginas privadas não vão para cache compartilhado", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
});

test("fatura: total editável e compra abre para corrigir valor e parcelas", async ({ page }) => {
  await page.goto("/cartoes/00000000-0000-4000-8000-0000000000d1");
  await page.getByRole("button", { name: /Editar total da fatura/ }).first().click();
  await expect(page.getByRole("textbox", { name: /total da fatura/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Editar", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Corrigir valor, parcelas ou data")).toBeVisible();
  await expect(dialog.getByLabel("Parcelas")).toHaveValue("3");
  await expect(dialog.getByRole("button", { name: "Excluir compra" })).toBeVisible();
});
