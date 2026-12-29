import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { lerComprovante, normalizarLeitura } from "@/lib/comprovante";

const categorias = [{ id: "c1", label: "Mercado" }];
const lido = { comprovante: true, valor: 45.904, data: "2026-12-20", descricao: " Mercado Central ", forma_pagamento: "pix", categoria: "Mercado" };

const cliente = (stop_reason: string, corpo: unknown) =>
  ({ messages: { create: async () => ({ stop_reason, content: [{ type: "text", text: JSON.stringify(corpo) }] }) } }) as unknown as Anthropic;

describe("normalizarLeitura", () => {
  it("converte para os campos do formulário", () => {
    expect(normalizarLeitura(lido, "despesa", categorias)).toEqual({
      amount: 45.9, date: "2026-12-20", description: "Mercado Central", payment_method: "pix", category: "c1",
    });
  });

  it("descarta o que for inválido", () => {
    const ruim = { valor: -3, data: "2026-02-30", descricao: "  ", forma_pagamento: "cartao_credito", categoria: "Outra" };
    expect(normalizarLeitura(ruim, "receita", categorias)).toEqual({
      amount: null, date: null, description: null, payment_method: null, category: null,
    });
  });
});

describe("lerComprovante", () => {
  const entrada = { imagem: "x", tipo: "despesa" as const, categorias };

  it("devolve os dados lidos", async () => {
    await expect(lerComprovante(cliente("end_turn", lido), entrada)).resolves.toMatchObject({ amount: 45.9 });
  });

  it("recusa imagem que não é comprovante", async () => {
    await expect(lerComprovante(cliente("end_turn", { ...lido, comprovante: false }), entrada)).rejects.toThrow("não parece");
  });

  it("não usa resposta interrompida", async () => {
    await expect(lerComprovante(cliente("max_tokens", lido), entrada)).rejects.toThrow("Não foi possível");
  });
});
