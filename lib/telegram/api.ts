import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

export function telegramToken(): string | null {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
}

/** Segredo do webhook derivado do token: só quem tem o token consegue chamar /api/telegram. */
export function webhookSecret(token: string): string {
  return createHash("sha256").update(`mugod-telegram-webhook:${token}`).digest("hex").slice(0, 48);
}

export function isValidSecret(received: string | null, token: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(webhookSecret(token));
  return a.length === b.length && timingSafeEqual(a, b);
}

async function call<T>(token: string, method: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const json = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result;
}

export function sendMessage(token: string, chatId: number, text: string) {
  return call(token, "sendMessage", { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true });
}

export function setWebhook(token: string, url: string) {
  return call<boolean>(token, "setWebhook", {
    url,
    secret_token: webhookSecret(token),
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });
}

export function getMe(token: string) {
  return call<{ username: string; first_name: string }>(token, "getMe", {});
}
