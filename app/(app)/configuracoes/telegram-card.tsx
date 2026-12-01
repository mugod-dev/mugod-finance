"use client";

import { Send } from "lucide-react";
import { connectTelegram, disconnectTelegram } from "@/app/actions/telegram";
import { ActionForm } from "@/components/action-form";
import { Badge, buttonClass } from "@/components/ui";

export function TelegramCard({ configured, linked }: { configured: boolean; linked: boolean }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-muted">
        Registre gastos e receitas mandando mensagem para o seu robô no Telegram, como “gastei 50 no mercado” ou “recebi 1000 service xp”.
        Ele também responde perguntas como “quanto posso gastar hoje?”.
      </p>
      <p>
        Situação:{" "}
        {linked ? <Badge tone="pos">Conectado</Badge> : configured ? <Badge tone="warn">Não conectado</Badge> : <Badge>Robô não configurado</Badge>}
      </p>
      {!configured && (
        <p className="text-xs text-muted">
          Falta cadastrar TELEGRAM_BOT_TOKEN e SUPABASE_SECRET_KEY nas variáveis da Vercel (tipo Secret) e fazer um novo deploy. O passo a passo está no README.
        </p>
      )}
      {configured && (
        <ActionForm
          action={connectTelegram}
          submitLabel={linked ? "Conectar de novo / outro celular" : "Conectar Telegram"}
          submitVariant={linked ? "secondary" : "primary"}
          compact
          renderAfter={(state) =>
            state.ok && state.data ? (
              <div className="mt-3 rounded-xl border border-pos/40 p-3">
                <p className="font-medium">1. Toque no botão abaixo para abrir o robô @{state.data.bot}</p>
                <a href={state.data.link} target="_blank" rel="noreferrer" className={buttonClass("primary", "mt-2")}>
                  <Send className="size-4" aria-hidden /> Abrir no Telegram
                </a>
                <p className="mt-3 font-medium">2. No Telegram, toque em “Iniciar” (Start).</p>
                <p className="mt-1 text-muted">
                  Se não funcionar, mande para @{state.data.bot} a mensagem: <code className="rounded bg-surface-2 px-1">/vincular {state.data.code}</code> (vale 15 minutos).
                </p>
              </div>
            ) : null
          }
        >
          <span className="sr-only">Gera um código de conexão</span>
        </ActionForm>
      )}
      {linked && (
        <ActionForm action={disconnectTelegram} submitLabel="Desconectar Telegram" submitVariant="ghost" compact>
          <span className="sr-only">Desconectar</span>
        </ActionForm>
      )}
    </div>
  );
}
