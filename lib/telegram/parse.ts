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
  [/\b(mercado|supermercado|feira|acougue|padaria|hortifruti)\b/, "mercado"],
  [/\b(uber|99|taxi|onibus|metro|gasolina|combustivel|estacionamento|pedagio|passagem)\b/, "transporte"],
  [/\b(ifood|restaurante|lanche|lanchonete|pizza|hamburguer|delivery|almoco|jantar|cafe)\b/, "restaurantes e delivery"],
  [/\b(aluguel|condominio|iptu)\b/, "moradia"],
  [/\b(luz|energia|agua|internet|celular|telefone|gas)\b/, "contas da casa"],
  [/\b(farmacia|remedio|medico|consulta|exame|dentista|plano de saude)\b/, "saude"],
  [/\b(netflix|spotify|assinatura|prime|youtube premium|icloud|chatgpt)\b/, "assinaturas"],
  [/\b(cinema|bar|show|balada|viagem|passeio|jogo|games?)\b/, "lazer"],
  [/\b(curso|livro|faculdade|escola|mensalidade)\b/, "educacao"],
  [/\b(roupa|tenis|sapato|loja|shopping|presente)\b/, "compras"],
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

export function parseMessage(raw: string, catalog: Catalog, today: ISODate): Intent {
  const original = raw.trim();
  const text = norm(original);
  if (!text) return { type: "help" };

  const link = text.match(/^\/(?:vincular|start)\s+([a-z0-9]{6,20})$/i);
  if (link) return { type: "link", code: link[1].toUpperCase() };
  if (/^\/?(start|ajuda|help|menu|comandos)$/.test(text) || /^(oi|ola|bom dia|boa tarde|boa noite)\b/.test(text)) return { type: "help" };
  if (/^\/?(desfazer|desfaz|cancelar|cancela)\b/.test(text) || /\b(apaga|apagar|desfaz|desfazer|cancela|cancelar) (o )?ultimo\b/.test(text)) return { type: "undo" };

  const isQuestion =
    original.includes("?") || /^(quanto|qual|quais|como|quando|onde|saldo|fatura|faturas|meta|metas|patrimonio|livre|dinheiro livre|resumo|caixinha$)\b/.test(text);
  if (isQuestion) return { type: "question", text: original };

  // parcelas: "3x", "em 3 vezes", "3 parcelas"
  const inst = text.match(/\b(\d{1,2})\s*(?:x\b|vezes\b|parcelas?\b)/);
  const installments = inst ? Number(inst[1]) : 1;
  const withoutInst = inst ? text.replace(inst[0], " ") : text;

  const moneyMatch = withoutInst.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ").match(MONEY_RE);
  const amountCents = moneyMatch ? parseMoney(moneyMatch[1]) : null;
  if (!amountCents || amountCents <= 0) return { type: "unknown", reason: "Não encontrei o valor. Ex.: “gastei 50 no mercado”." };

  const date = parseDate(text, today);
  const description = capitalize(original);
  const checking = catalog.accounts.filter((a) => a.kind === "checking" || a.kind === "cash");
  const savings = catalog.accounts.filter((a) => a.kind === "savings");
  const defaultAccount = checking[0] ?? catalog.accounts.find((a) => a.kind !== "savings");

  const wantsCard = /\b(cartao|credito)\b/.test(text) || installments > 1 || /\bparcel/.test(text);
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
  const byName = findName(rest, catalog.categories);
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
  "",
  "Perguntas: quanto posso gastar hoje? · qual meu dinheiro livre? · quando vence a fatura? · como está a meta?",
  "",
  "Errou? Mande: desfazer",
].join("\n");
