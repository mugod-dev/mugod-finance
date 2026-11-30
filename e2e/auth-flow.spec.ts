import { expect, test, type Page } from "@playwright/test";

/**
 * Fluxo autenticado real (critério final do ROADMAP). Use SOMENTE um usuário e um projeto Supabase de TESTE.
 * Requer: .env.local com NEXT_PUBLIC_SUPABASE_URL/PUBLISHABLE_KEY do projeto de teste, E2E_EMAIL e E2E_PASSWORD.
 * O usuário de teste deve estar recém-criado (sem configuração inicial), pois o teste confere valores exatos.
 */
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(!email || !password, "Defina E2E_EMAIL e E2E_PASSWORD de um usuário de teste");
test.describe.configure({ mode: "serial" });

async function money(page: Page, label: string) {
  return (await page.getByText(label, { exact: true }).locator("xpath=following-sibling::p[1]").textContent())?.trim();
}

test("receita, despesa, compra parcelada, pagamento, aporte e persistência após recarregar", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Fluxo de escrita roda uma vez; o mobile verifica a leitura abaixo");
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email!);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/(configurar)?$/);

  if (page.url().endsWith("/configurar")) {
    // Conta de teste: valores fictícios de teste, nunca dados reais.
    for (const i of [1, 2]) await page.locator(`input[name="acc_${i}_use"]`).uncheck();
    await page.locator('input[name="acc_0_balance"]').fill("0,00");
    for (const i of [1, 2]) await page.locator(`input[name="card_${i}_use"]`).uncheck();
    await page.locator('input[name="card_0_name"]').fill("Teste");
    await page.locator('input[name="card_0_limit"]').fill("1.000,00");
    await page.locator('input[name="card_0_closing"]').fill("28");
    await page.locator('input[name="card_0_due"]').fill("7");
    await page.locator('input[name="sav_balance"]').fill("0,00");
    await page.locator('input[name="provision"]').fill("0,00");
    await page.getByRole("button", { name: "Concluir configuração" }).click();
    await page.waitForURL(/\/$/);
  }

  const add = async (tab: string) => {
    await page.getByRole("button", { name: "Adicionar lançamento" }).or(page.getByRole("button", { name: "Adicionar", exact: true })).first().click();
    await page.getByRole("dialog").getByRole("radio", { name: tab }).click();
    return page.getByRole("dialog");
  };

  let d = await add("Receita");
  await d.getByLabel("Valor", { exact: true }).fill("1.000,00");
  await d.getByRole("button", { name: "Registrar receita" }).click();
  await expect(d.getByText("Receita registrada.")).toBeVisible();
  await page.keyboard.press("Escape");

  d = await add("Gasto");
  await d.getByLabel("Valor", { exact: true }).fill("100,00");
  await d.getByRole("button", { name: "Registrar gasto" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  d = await add("Gasto");
  await d.getByLabel("Pagou com").selectOption({ label: "Cartão Teste" });
  await d.getByLabel("Valor total da compra").fill("300,00");
  await d.getByLabel("Parcelas").fill("3");
  await d.getByRole("button", { name: "Registrar compra no cartão" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  d = await add("Caixinha");
  await d.getByLabel("Valor", { exact: true }).fill("500,00");
  await d.getByRole("button", { name: "Registrar aporte" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto("/cartoes");
  await page.getByRole("link", { name: "Ver faturas e compras →" }).first().click();
  await page.getByRole("button", { name: "Pagar" }).first().click();
  await page.getByRole("dialog").getByLabel("Valor pago").fill("100,00");
  await page.getByRole("dialog").getByRole("button", { name: "Registrar pagamento" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.goto("/");
  await page.reload();
  // 1000 - 100 (despesa) - 500 (aporte) - 100 (pagamento da fatura) = 300 de saldo líquido
  expect(await money(page, "Saldo líquido")).toBe("R$ 300,00");
  expect(await money(page, "Recebido no mês")).toBe("R$ 1.000,00");
  // Patrimônio: 300 em conta + 500 na caixinha - 200 de dívida restante no cartão = 600
  expect(await money(page, "Patrimônio líquido")).toBe("R$ 600,00");
  await expect(page.getByText("Mínima R$ 500,00")).toBeVisible();
});

test("dados persistem e aparecem no celular", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile");
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email!);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/$/);
  expect(await money(page, "Saldo líquido")).toBe("R$ 300,00");
});
