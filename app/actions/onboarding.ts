"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { InputError, bool, date, fromDbError, int, money, run, str } from "@/lib/action-core";
import { addMonths } from "@/lib/finance/dates";
import { currentOpenCompetence, invoiceDates } from "@/lib/finance/cards";
import { todayISO } from "@/lib/finance/dates";
import type { ActionResult } from "@/lib/action-types";

const ACCOUNT_SLOTS = 4;
const CARD_SLOTS = 4;

export async function completeOnboarding(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const result = await run(async () => {
    const today = todayISO();
    const accounts = [];
    for (let i = 0; i < ACCOUNT_SLOTS; i++) {
      if (!bool(fd, `acc_${i}_use`)) continue;
      accounts.push({
        name: str(fd, `acc_${i}_name`, { required: true, max: 60, label: "o nome da conta" }),
        kind: fd.get(`acc_${i}_kind`) === "cash" ? "cash" : "checking",
        opening_balance_cents: money(fd, `acc_${i}_balance`, { required: true, allowZero: true, allowNegative: true, label: "o saldo atual" }),
        opening_date: date(fd, `acc_${i}_date`),
      });
    }
    if (accounts.length === 0) throw new InputError("acc_0_use", "Marque ao menos uma conta.");

    const cards = [];
    for (let i = 0; i < CARD_SLOTS; i++) {
      if (!bool(fd, `card_${i}_use`)) continue;
      const closing = int(fd, `card_${i}_closing`, 1, 31, { required: true, label: "o dia de fechamento" })!;
      const due = int(fd, `card_${i}_due`, 1, 31, { required: true, label: "o dia de vencimento" })!;
      const openComp = currentOpenCompetence(today, closing);
      const openAmount = money(fd, `card_${i}_open`, { allowZero: true }) ?? 0;
      const closedAmount = money(fd, `card_${i}_closed`, { allowZero: true }) ?? 0;
      const opening_invoices = [];
      if (closedAmount > 0) opening_invoices.push({ ...invoiceDates(addMonths(openComp, -1), closing, due), amount_cents: closedAmount });
      if (openAmount > 0) opening_invoices.push({ ...invoiceDates(openComp, closing, due), amount_cents: openAmount });
      cards.push({
        name: str(fd, `card_${i}_name`, { required: true, max: 60, label: "o nome do cartão" }),
        limit_cents: money(fd, `card_${i}_limit`, { required: true, allowZero: true, label: "o limite" }),
        personal_limit_cents: money(fd, `card_${i}_personal`, { allowZero: true }),
        closing_day: closing,
        due_day: due,
        opening_invoices,
      });
    }

    let savings = null;
    if (bool(fd, "sav_use")) {
      const cdi = str(fd, "sav_cdi");
      const cdiNumber = cdi ? Number(cdi.replace(",", ".")) : null;
      if (cdiNumber !== null && (!Number.isFinite(cdiNumber) || cdiNumber <= 0 || cdiNumber > 1000)) {
        throw new InputError("sav_cdi", "Percentual do CDI inválido (ex.: 110).");
      }
      const scenario = str(fd, "sav_rate");
      const scenarioNumber = scenario ? Number(scenario.replace(",", ".")) : null;
      if (scenarioNumber !== null && (!Number.isFinite(scenarioNumber) || scenarioNumber <= 0 || scenarioNumber > 100)) {
        throw new InputError("sav_rate", "Taxa anual inválida (ex.: 12,5).");
      }
      savings = {
        name: str(fd, "sav_name", { max: 60 }) ?? "Caixinha",
        opening_balance_cents: money(fd, "sav_balance", { required: true, allowZero: true, label: "o saldo da caixinha" }),
        opening_date: date(fd, "sav_date"),
        cdi_percent: cdiNumber,
        cdi_confirmed: bool(fd, "sav_cdi_confirmed"),
        scenario_annual_rate_bps: scenarioNumber === null ? null : Math.round(scenarioNumber * 100),
      };
    }

    const goalMin = money(fd, "goal_min", { required: true, allowZero: true, label: "a meta mínima" })!;
    const goalIdeal = money(fd, "goal_ideal", { required: true, allowZero: true, label: "a meta ideal" })!;
    if (goalIdeal < goalMin) throw new InputError("goal_ideal", "A meta ideal precisa ser maior ou igual à mínima.");
    const provision = money(fd, "provision", { required: true, allowZero: true, label: "a provisão de essenciais" })!;

    const supabase = await createClient();
    const { error } = await supabase.rpc("complete_onboarding", {
      p_accounts: accounts,
      p_cards: cards,
      p_savings: savings,
      p_goal_min_cents: goalMin,
      p_goal_ideal_cents: goalIdeal,
      p_essential_provision_cents: provision,
    });
    if (error) return fromDbError(error);
    return { ok: true };
  });
  if (result.ok) redirect("/");
  return result;
}
