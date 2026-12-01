import { NextResponse, type NextRequest } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { isValidSecret, sendMessage, telegramToken } from "@/lib/telegram/api";
import { handleMessage } from "@/lib/telegram/handle";

export const dynamic = "force-dynamic";

type Update = { update_id: number; message?: { message_id: number; chat: { id: number; type: string }; text?: string } };

/** Webhook do Telegram. Só aceita chamadas com o segredo derivado do token do robô. */
export async function POST(request: NextRequest) {
  const token = telegramToken();
  const admin = getAdminClient();
  if (!token || !admin) return NextResponse.json({ ok: false }, { status: 503 });
  if (!isValidSecret(request.headers.get("x-telegram-bot-api-secret-token"), token)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let update: Update;
  try {
    update = (await request.json()) as Update;
  } catch {
    return NextResponse.json({ ok: true });
  }
  const msg = update.message;
  if (!msg || msg.chat.type !== "private") return NextResponse.json({ ok: true });
  if (!msg.text) {
    await sendMessage(token, msg.chat.id, "Por enquanto eu só entendo texto. Mande \"ajuda\" para ver exemplos.").catch(() => {});
    return NextResponse.json({ ok: true });
  }

  try {
    const reply = await handleMessage(admin, msg.chat.id, msg.message_id, msg.text.slice(0, 500));
    await sendMessage(token, msg.chat.id, reply);
  } catch (error) {
    console.error("[telegram]", error);
    await sendMessage(token, msg.chat.id, "Algo deu errado do meu lado. Tente de novo em instantes ou registre pelo app.").catch(() => {});
  }
  // Sempre 200 para o Telegram não reenviar em loop (reenvios são idempotentes de qualquer forma).
  return NextResponse.json({ ok: true });
}
