import { addDays, isISODate, parts, toISO, type ISODate } from "../finance/dates";
import { parseMoney } from "../finance/money";
import type { Classification } from "../finance/types";

/**
 * Entende mensagens curtas em português, por regras (sem IA externa).
 * Quando não tiver certeza, devolve "unknown" com o motivo, em vez de chutar.
 */
export interface Catalog {
  accounts: { id: string; name: string; kind: string }[];
  cards: { id: string; name: string }[];
  categories: { id: string; name: string; default_classification: Classification }[];
  sources: { id: string; name: string }[];
}

export type Intent =
  | { type: "help" }
  | { type: "undo" }
  | { type: "link"; code: string }
  | { type: "question"; text: string }
  | { type: "statement" }
  | { type: "pay_invoice"; cardId: string; amountCents: number | null; accountId: string; date: ISODate }
  | { type: "transfer"; amountCents: number; fromId: string; toId: string; date: ISODate; description: string }
  | { type: "unknown"; reason: string }
  | { type: "expense"; amountCents: number; accountId: string; categoryId: string | null; classification: Classification; date: ISODate; description: string }
  | { type: "card_purchase"; amountCents: number; installments: number; cardId: string; categoryId: string | null; classification: Classification; date: ISODate; description: string }
  | { type: "income"; amountCents: number; accountId: string; sourceId: string | null; date: ISODate; description: string }
  | { type: "deposit" | "withdraw"; amountCents: number; savingsId: string; accountId: string; date: ISODate; description: string };

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Palavras comuns -> nome da categoria padrão (só usa se a categoria existir no catálogo). */
const CATEGORY_HINTS: [RegExp, string][] = [
  [/\b(mercado|supermercado|feira|acougue|padaria|hortifruti|atacadao|assai|carrefour)\b/, "mercado"],
  [/\b(uber|99|taxi|onibus|metro|gasolina|combustivel|estacionamento|pedagio|passagem|posto|alcool|etanol|moto|carro|oficina|mecanico)\b/, "transporte"],
  [/\b(ifood|restaurante|lanche|lanchonete|pizza|hamburguer|delivery|almoco|jantar|cafe|acai|sorvete|marmita|rappi|mcdonalds|burger king|bk)\b/, "restaurantes e delivery"],
  [/\b(aluguel|condominio|iptu)\b/, "moradia"],
  [/\b(luz|energia|agua|internet|celular|telefone|gas)\b/, "contas da casa"],
  [/\b(farmacia|remedio|medico|consulta|exame|dentista|plano de saude)\b/, "saude"],
  [/\b(netflix|spotify|assinatura|prime|youtube premium|icloud|chatgpt)\b/, "assinaturas"],
  [/\b(cinema|bar|show|balada|viagem|passeio|jogo|games?)\b/, "lazer"],
  [/\b(curso|livro|faculdade|escola|mensalidade)\b/, "educacao"],
  [/\b(roupa|roupas|tenis|sapato|loja|shopping|presente|shopee|mercado livre|amazon|shein|magalu|eletronico|fone|celular novo)\b/, "compras"],
  [/\b(imposto|taxa|das|mei|darf|multa)\b/, "impostos e taxas"],
  [/\b(software|ferramenta|dominio|hospedagem|adobe|capcut|canva)\b/, "ferramentas e software"],
  [/\b(anuncio|trafego|ads)\b/, "anuncios e trafego"],
];

const MONEY_RE = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+,\d{1,2}|\d+\.\d{1,2}|\d+)(?!\s*(?:x\b|vezes|parcelas?|\/))/i;

function findName<T extends { name: string }>(text: string, items: T[]): T | null {
  const sorted = [...items].sort((a, b) => b.name.length - a.name.length);
  for (const it of sorted) {
    const n = norm(it.name);
    if (n && new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(text)) return it;
  }
  return null;
}

function stripName(text: string, name: string) {
  return text.replace(norm(name), " ");
}

function findSource(text: string, sources: Catalog["sources"]) {
  const full = findName(text, sources);
  if (full) return full;
  // primeira palavra distintiva (ex.: "youtube" para "YouTube Dark"), se for única
  const firstWords = sources.map((s) => ({ s, w: norm(s.name).split(" ")[0] })).filter((x) => x.w.length >= 4);
  const hits = firstWords.filter((x) => new RegExp(`\\b${x.w}\\b`).test(text));
  const unique = hits.filter((h) => firstWords.filter((x) => x.w === h.w).length === 1);
  return unique.length === 1 ? unique[0].s : null;
}

function parseDate(text: string, today: ISODate): ISODate {
  if (/\banteontem\b/.test(text)) return addDays(today, -2);
  if (/\bontem\b/.test(text)) return addDays(today, -1);
  const m = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (m) {
    const { y } = parts(today);
    const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : y;
    const iso = toISO(year, Number(m[2]), Number(m[1]));
    if (isISODate(iso)) return iso > today && !m[3] ? toISO(year - 1, Number(m[2]), Number(m[1])) : iso;
  }
  return today;
}

function capitalize(s: string) {
  const t = s.trim().slice(0, 200);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Valor em centavos: "50", "32,90", "R$ 1.234,56", "1 mil", "1,5 mil", "2k". Ignora datas como 28/11. */
export function extractAmount(text: string): number | null {
  const clean = text.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ");
  const thousand = clean.match(/(\d+(?:[.,]\d{1,3})?)\s*(mil|k)\b/);
  if (thousand) {
    const base = parseMoney(thousand[1].replace(".", ","));
    return base && base > 0 ? base * 1000 : null;
  }
  const m = clean.match(MONEY_RE);
  const cents = m ? parseMoney(m[1]) : null;
  return cents && cents > 0 ? cents : null;
}

/** Contas na ordem em que aparecem no texto (para "do inter pro nubank"). */
function accountsInOrder(text: string, accounts: Catalog["accounts"]) {
  const found: { a: Catalog["accounts"][number]; at: number }[] = [];
  const sorted = [...accounts].sort((x, y) => y.name.length - x.name.length);
  let rest = text;
  for (const a of sorted) {
    const n = norm(a.name);
    const re = new RegExp(`(^|[^a-z0-9])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`);
    const m = re.exec(rest);
    if (m) {
      found.push({ a, at: m.index });
      rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
    }
  }
  return found.sort((x, y) => x.at - y.at).map((f) => f.a);
}

export function parseMessage(raw: string, catalog: Catalog, today: ISODate): Intent {
  const original = raw.trim();
  const text = norm(original);
  if (!text) return { type: "help" };

  const link = text.match(/^\/(?:vincular|start)\s+([a-z0-9]{6,20})$/i);
  if (link) return { type: "link", code: link[1].toUpperCase() };
  if (/^\/?(start|ajuda|help|menu|comandos)$/.test(text) || /^(oi|ola|bom dia|boa tarde|boa noite)\b/.test(text)) return { type: "help" };
  if (/^\/?(desfazer|desfaz|cancelar|cancela)\b/.test(text) || /\b(apaga|apagar|desfaz|desfazer|cancela|cancelar) (o )?ultimo\b/.test(text)) return { type: "undo" };

  if (/^\/?(extrato|ultimos|ultimos lancamentos|lancamentos|historico)$/.test(text)) return { type: "statement" };

  const isPayInvoice = /\b(paguei|pagar|pago|paga|pagamento|quitei)\b/.test(text) && /\bfatura\b/.test(text);
  const isQuestion =
    !isPayInvoice &&
    (original.includes("?") || /^(quanto|qual|quais|como|quando|onde|saldo|saldos|fatura|faturas|meta|metas|patrimonio|livre|dinheiro livre|resumo|caixinha$)\b/.test(text));
  if (isQuestion) return { type: "question", text: original };

  const date0 = parseDate(text, today);
  const liquid = catalog.accounts.filter((a) => a.kind === "checking" || a.kind === "cash");
  const defaultAcc = liquid[0] ?? catalog.accounts.find((a) => a.kind !== "savings");

  if (isPayInvoice) {
    let rest = text;
    const card = findName(text, catalog.cards) ?? (catalog.cards.length === 1 ? catalog.cards[0] : null);
    if (!card) {
      return { type: "unknown", reason: catalog.cards.length ? `De qual cartão? ${catalog.cards.map((c) => c.name).join(", ")}.` : "Você não tem cartão cadastrado." };
    }
    rest = stripName(rest, card.name);
    const from = findName(rest, liquid) ?? defaultAcc;
    if (!from) return { type: "unknown", reason: "Cadastre uma conta no app primeiro." };
    return { type: "pay_invoice", cardId: card.id, amountCents: extractAmount(rest), accountId: from.id, date: date0 };
  }

  if (/\b(transferi|transferir|transferencia|transfere|passei|mandei pra|mandei para|movi)\b/.test(text)) {
    const amount = extractAmount(text);
    if (!amount) return { type: "unknown", reason: "Não encontrei o valor da transferência." };
    const accs = accountsInOrder(text, catalog.accounts);
    let fromId: string | undefined;
    let toId: string | undefined;
    if (accs.length >= 2) {
      [fromId, toId] = [accs[0].id, accs[1].id];
      // "pro nubank do inter" -> destino vem antes
      const toFirst = new RegExp(`\\b(pro|pra|para|p/)\\s+(o |a )?${norm(accs[0].name)}`).test(text);
      if (toFirst) [fromId, toId] = [accs[1].id, accs[0].id];
    } else if (accs.length === 1) {
      const isTo = new RegExp(`\\b(pro|pra|para|p/|no|na)\\s+(o |a )?${norm(accs[0].name)}`).test(text);
      if (isTo) {
        toId = accs[0].id;
        fromId = (liquid.find((a) => a.id !== toId) ?? defaultAcc)?.id;
      } else {
        fromId = accs[0].id;
      }
    }
    if (!fromId || !toId || fromId === toId) {
      return { type: "unknown", reason: "Diga de qual conta para qual. Ex.: “transferi 200 do inter pro nubank”." };
    }
    return { type: "transfer", amountCents: amount, fromId, toId, date: date0, description: capitalize(original) };
  }

  // parcelas: "3x", "em 3 vezes", "3 parcelas"
  const inst = text.match(/\b(\d{1,2})\s*(?:x\b|vezes\b|parcelas?\b)/);
  const installments = inst ? Number(inst[1]) : 1;
  const withoutInst = inst ? text.replace(inst[0], " ") : text;

  const amountCents = extractAmount(withoutInst);
  if (!amountCents) return { type: "unknown", reason: "Não encontrei o valor. Ex.: “gastei 50 no mercado”." };

  const date = parseDate(text, today);
  const description = capitalize(original);
  const checking = catalog.accounts.filter((a) => a.kind === "checking" || a.kind === "cash");
  const savings = catalog.accounts.filter((a) => a.kind === "savings");
  const defaultAccount = checking[0] ?? catalog.accounts.find((a) => a.kind !== "savings");

  const forcesAccount = /\b(debito|pix|dinheiro|boleto|especie)\b/.test(text) && !/\bcredito\b/.test(text);
  const wantsCard = !forcesAccount && (/\b(cartao|credito)\b/.test(text) || installments > 1 || /\bparcel/.test(text));
  const card = wantsCard ? (findName(text, catalog.cards) ?? (catalog.cards.length === 1 ? catalog.cards[0] : null)) : null;
  const account = findName(text, checking);

  // Caixinha: aporte e resgate
  const isWithdraw = /\b(resgatei|resgate|resgatar|tirei da caixinha|saquei da caixinha)\b/.test(text);
  const isDeposit = !isWithdraw && /\b(guardei|guardar|aportei|aporte|aportar|poupei|investi|depositei na caixinha|coloquei na caixinha)\b/.test(text);
  if (isDeposit || isWithdraw) {
    const sav = findName(text, savings) ?? savings[0];
    if (!sav) return { type: "unknown", reason: "Você não tem caixinha cadastrada no app." };
    const acc = account ?? defaultAccount;
    if (!acc) return { type: "unknown", reason: "Não encontrei a conta de origem." };
    return { type: isDeposit ? "deposit" : "withdraw", amountCents, savingsId: sav.id, accountId: acc.id, date, description };
  }

  // Receita
  if (/\b(recebi|receb|ganhei|entrou|entraram|caiu|faturei|vendi|pix recebido|receita)\b/.test(text)) {
    const acc = account ?? defaultAccount;
    if (!acc) return { type: "unknown", reason: "Cadastre uma conta no app primeiro." };
    let rest = text;
    if (account) rest = stripName(rest, account.name);
    const source = findSource(rest, catalog.sources);
    return { type: "income", amountCents, accountId: acc.id, sourceId: source?.id ?? null, date, description };
  }

  // Gasto (conta ou cartão)
  let rest = text;
  if (card) rest = stripName(rest, card.name);
  if (account) rest = stripName(rest, account.name);
  const byName =
    findName(rest, catalog.categories) ??
    (() => {
      const firsts = catalog.categories.map((c) => ({ c, w: norm(c.name).split(" ")[0] })).filter((x) => x.w.length >= 4);
      const hits = firsts.filter((x) => new RegExp(`\\b${x.w}\\b`).test(rest) && firsts.filter((y) => y.w === x.w).length === 1);
      return hits.length === 1 ? hits[0].c : null;
    })();
  const hint = CATEGORY_HINTS.find(([re]) => re.test(rest));
  const category = byName ?? (hint ? catalog.categories.find((c) => norm(c.name) === hint[1]) : undefined) ?? null;
  let classification: Classification = category?.default_classification ?? "non_essential";
  if (/\b(impulso|impulsiv[ao]|besteira)\b/.test(text)) classification = "impulsive";
  else if (/\bessencial\b/.test(text)) classification = "essential";
  else if (/\bnao essencial\b/.test(text)) classification = "non_essential";

  if (wantsCard) {
    if (!card) {
      return {
        type: "unknown",
        reason: catalog.cards.length ? `Qual cartão? Diga o nome: ${catalog.cards.map((c) => c.name).join(", ")}.` : "Você não tem cartão cadastrado no app.",
      };
    }
    if (amountCents < installments) return { type: "unknown", reason: "Valor pequeno demais para tantas parcelas." };
    return { type: "card_purchase", amountCents, installments, cardId: card.id, categoryId: category?.id ?? null, classification, date, description };
  }

  const acc = account ?? defaultAccount;
  if (!acc) return { type: "unknown", reason: "Cadastre uma conta no app primeiro." };
  return { type: "expense", amountCents, accountId: acc.id, categoryId: category?.id ?? null, classification, date, description };
}

export const HELP_TEXT = [
  "Oi! Eu registro seus gastos e receitas no Mugod Finance. Exemplos:",
  "",
  "• gastei 50 no mercado",
  "• paguei 32,90 de uber no inter",
  "• comprei fone 300 em 3x no cartão nubank",
  "• recebi 1000 service xp no nubank",
  "• guardei 200 na caixinha",
  "• resgatei 100 da caixinha",
  "• gastei 20 de lanche ontem (impulso)",
  "• paguei a fatura do nubank (ou: paguei 500 da fatura do nubank)",
  "• transferi 200 do inter pro nubank",
  "",
  "Consultas: saldo · extrato · resumo · fatura · quanto posso gastar hoje? · como está a meta?",
  "",
  "Errou? Mande: desfazer",
].join("\n");
