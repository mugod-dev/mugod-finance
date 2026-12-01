"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { fromDbError, run } from "@/lib/action-core";
import { getAdminClient } from "@/lib/supabase/admin";
import { getMe, setWebhook, telegramToken } from "@/lib/telegram/api";
import type { ActionResult } from "@/lib/action-types";

/** Gera o código de vínculo, registra o webhook e devolve o link para abrir o robô. */
export async function connectTelegram(_prev: ActionResult | null, _fd: FormData): Promise<ActionResult> {
  void _fd;
  return run(async () => {
    const token = telegramToken();
    if (!token || !getAdminClient()) {
      return { ok: false, message: "Faltam as variáveis TELEGRAM_BOT_TOKEN e SUPABASE_SECRET_KEY na Vercel." };
    }
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    const proto = h.get("x-forwarded-proto") ?? "https";
    if (!host || host.startsWith("localhost")) return { ok: false, message: "Conecte pelo site publicado (o Telegram não alcança o seu computador)." };
    try {
      await setWebhook(token, `${proto}://${host}/api/telegram`);
    } catch (e) {
      console.error(e);
      return { ok: false, message: "O Telegram recusou o token. Confira TELEGRAM_BOT_TOKEN na Vercel." };
    }
    const bot = await getMe(token);
    const supabase = await createClient();
    const { data: code, error } = await supabase.rpc("telegram_new_link_code");
    if (error) return fromDbError(error);
    return {
      ok: true,
      message: "Código gerado. Vale por 15 minutos.",
      data: { code: String(code), bot: bot.username, link: `https://t.me/${bot.username}?start=${code}` },
    };
  });
}

export async function disconnectTelegram(_prev: ActionResult | null, _fd: FormData): Promise<ActionResult> {
  void _fd;
  return run(async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("telegram_unlink");
    if (error) return fromDbError(error);
    return { ok: true, message: "Telegram desconectado. O robô não aceita mais mensagens desse chat." };
  });
}
