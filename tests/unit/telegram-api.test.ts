import { describe, expect, it } from "vitest";
import { isValidSecret, webhookSecret } from "@/lib/telegram/api";

describe("proteção do webhook do Telegram", () => {
  it("segredo é derivado do token, estável e aceito pelo Telegram", () => {
    const s = webhookSecret("123:ABC");
    expect(s).toMatch(/^[0-9a-f]{48}$/);
    expect(webhookSecret("123:ABC")).toBe(s);
    expect(webhookSecret("123:ABD")).not.toBe(s);
  });
  it("recusa chamadas sem o segredo certo", () => {
    expect(isValidSecret(webhookSecret("123:ABC"), "123:ABC")).toBe(true);
    expect(isValidSecret(null, "123:ABC")).toBe(false);
    expect(isValidSecret("x", "123:ABC")).toBe(false);
    expect(isValidSecret(webhookSecret("outro"), "123:ABC")).toBe(false);
  });
});
