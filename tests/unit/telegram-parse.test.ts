import { describe, expect, it } from "vitest";
import { parseMessage, type Catalog } from "@/lib/telegram/parse";

const catalog: Catalog = {
  accounts: [
    { id: "inter", name: "Inter", kind: "checking" },
    { id: "nu", name: "Nubank", kind: "checking" },
    { id: "mp", name: "Mercado Pago", kind: "checking" },
    { id: "cx", name: "Caixinha", kind: "savings" },
  ],
  cards: [
    { id: "c-nu", name: "Nubank" },
    { id: "c-inter", name: "Inter" },
  ],
  categories: [
    { id: "merc", name: "Mercado", default_classification: "essential" },
    { id: "transp", name: "Transporte", default_classification: "essential" },
    { id: "rest", name: "Restaurantes e delivery", default_classification: "non_essential" },
    { id: "compras", name: "Compras", default_classification: "non_essential" },
  ],
  sources: [
    { id: "xp", name: "Service XP" },
    { id: "quest", name: "Service Quest" },
    { id: "yt", name: "YouTube Dark" },
    { id: "drop", name: "Drop" },
  ],
};
const today = "2026-11-30";
const p = (t: string) => parseMessage(t, catalog, today);

describe("robô do Telegram entende mensagens", () => {
  it("gasto simples usa a primeira conta e a categoria pela palavra", () => {
    expect(p("gastei 50 no mercado")).toMatchObject({ type: "expense", amountCents: 5000, accountId: "inter", categoryId: "merc", classification: "essential", date: today });
  });
  it("conta citada e valor com centavos", () => {
    expect(p("paguei 32,90 de uber no nubank")).toMatchObject({ type: "expense", amountCents: 3290, accountId: "nu", categoryId: "transp" });
    expect(p("gastei R$ 1.234,56 no mercado pago")).toMatchObject({ type: "expense", amountCents: 123456, accountId: "mp", categoryId: null });
  });
  it("cartão parcelado não confunde parcelas com valor", () => {
    expect(p("comprei fone 300 em 3x no cartão nubank")).toMatchObject({ type: "card_purchase", amountCents: 30000, installments: 3, cardId: "c-nu" });
    expect(p("tênis 450 em 5 vezes cartao inter")).toMatchObject({ type: "card_purchase", amountCents: 45000, installments: 5, cardId: "c-inter", categoryId: "compras" });
    expect(p("10x de 1200 no cartão")).toMatchObject({ type: "unknown" });
  });
  it("receita com fonte (nome completo ou palavra única)", () => {
    expect(p("recebi 1000 service xp no nubank")).toMatchObject({ type: "income", amountCents: 100000, accountId: "nu", sourceId: "xp" });
    expect(p("caiu 250 do youtube")).toMatchObject({ type: "income", amountCents: 25000, sourceId: "yt" });
    expect(p("recebi 80 de service")).toMatchObject({ type: "income", sourceId: null });
  });
  it("caixinha: aporte e resgate", () => {
    expect(p("guardei 200 na caixinha")).toMatchObject({ type: "deposit", amountCents: 20000, savingsId: "cx", accountId: "inter" });
    expect(p("resgatei 100 da caixinha pro nubank")).toMatchObject({ type: "withdraw", amountCents: 10000, accountId: "nu" });
  });
  it("datas e classificação", () => {
    expect(p("gastei 20 de lanche ontem impulso")).toMatchObject({ type: "expense", date: "2026-11-29", classification: "impulsive", categoryId: "rest" });
    expect(p("gastei 15 no mercado 28/11")).toMatchObject({ date: "2026-11-28", amountCents: 1500 });
    expect(p("gastei 15 no mercado 05/12")).toMatchObject({ date: "2025-12-05" });
  });
  it("perguntas, ajuda, desfazer, vínculo e mensagens sem valor", () => {
    expect(p("quanto posso gastar hoje?")).toMatchObject({ type: "question" });
    expect(p("posso comprar algo de 150?")).toMatchObject({ type: "question" });
    expect(p("saldo")).toMatchObject({ type: "question" });
    expect(p("/start")).toEqual({ type: "help" });
    expect(p("desfazer")).toEqual({ type: "undo" });
    expect(p("apaga o último")).toEqual({ type: "undo" });
    expect(p("/start A1B2C3D4E5")).toEqual({ type: "link", code: "A1B2C3D4E5" });
    expect(p("/vincular a1b2c3d4e5")).toEqual({ type: "link", code: "A1B2C3D4E5" });
    expect(p("gastei no mercado")).toMatchObject({ type: "unknown" });
  });

  it("pagar fatura não vira gasto", () => {
    expect(p("paguei a fatura do nubank")).toMatchObject({ type: "pay_invoice", cardId: "c-nu", amountCents: null, accountId: "inter" });
    expect(p("paguei 500 da fatura do nubank pelo inter")).toMatchObject({ type: "pay_invoice", cardId: "c-nu", amountCents: 50000, accountId: "inter" });
    expect(p("pagar fatura inter 1.200,50 no mercado pago")).toMatchObject({ type: "pay_invoice", cardId: "c-inter", amountCents: 120050, accountId: "mp" });
    expect(p("paguei a fatura")).toMatchObject({ type: "unknown" }); // dois cartões: pergunta qual
  });
  it("transferência entre contas", () => {
    expect(p("transferi 200 do inter pro nubank")).toMatchObject({ type: "transfer", amountCents: 20000, fromId: "inter", toId: "nu" });
    expect(p("transferi 50 pro mercado pago do nubank")).toMatchObject({ type: "transfer", fromId: "nu", toId: "mp" });
    expect(p("passei 100 pro nubank")).toMatchObject({ type: "transfer", fromId: "inter", toId: "nu" });
    expect(p("transferi 100")).toMatchObject({ type: "unknown" });
  });
  it("valores escritos de outros jeitos", () => {
    expect(p("recebi 1 mil service xp")).toMatchObject({ type: "income", amountCents: 100000 });
    expect(p("recebi 1,5 mil do drop")).toMatchObject({ type: "income", amountCents: 150000, sourceId: "drop" });
    expect(p("recebi 2k youtube")).toMatchObject({ type: "income", amountCents: 200000, sourceId: "yt" });
    expect(p("gastei 50 reais de gasolina")).toMatchObject({ type: "expense", amountCents: 5000, categoryId: "transp" });
  });
  it("débito e pix saem da conta, mesmo citando o nome do cartão", () => {
    expect(p("gastei 80 no mercado no nubank no debito")).toMatchObject({ type: "expense", accountId: "nu" });
    expect(p("paguei 30 no pix pelo inter")).toMatchObject({ type: "expense", accountId: "inter" });
    expect(p("comprei 90 no credito nubank")).toMatchObject({ type: "card_purchase", cardId: "c-nu" });
  });
  it("comandos de consulta", () => {
    expect(p("extrato")).toEqual({ type: "statement" });
    expect(p("últimos")).toEqual({ type: "statement" });
    expect(p("saldo")).toMatchObject({ type: "question" });
    expect(p("resumo")).toMatchObject({ type: "question" });
    expect(p("quanto é a fatura do nubank?")).toMatchObject({ type: "question" });
  });
  it("categoria pela primeira palavra do nome cadastrado", () => {
    expect(p("gastei 40 em restaurantes")).toMatchObject({ categoryId: "rest" });
    expect(p("gastei 40 no ifood")).toMatchObject({ categoryId: "rest" });
  });
});
