import { describe, expect, test } from "vitest";

import ContaDesativadaPagina, { metadata } from "@/app/conta-desativada/page";
import { ContaDesativada } from "@/components/situacao/ContaDesativada";
import { CONTATO_DA_EQUIPE } from "@/lib/situacao-do-associado/contato";
import { renderizar } from "@/testes/renderizar";

describe("ContaDesativada", () => {
  test("é neutra: manda falar com a equipe e não fala de mensalidade", () => {
    const html = renderizar(<ContaDesativada />);
    expect(html).toContain("Acesso suspenso");
    expect(html).toContain("Fale com a equipe de PDV");
    expect(html).not.toMatch(/mensalidade|CNPJ|#[0-9a-f]{6}/i);
  });

  test("mostra o contato da equipe", () => {
    expect(renderizar(<ContaDesativada />)).toContain(CONTATO_DA_EQUIPE);
  });

  test("tem um só <main> (o layout raiz não envolve a página em outro)", () => {
    expect(renderizar(<ContaDesativada />).match(/<main/g)).toHaveLength(1);
  });
});

describe("página /conta-desativada", () => {
  test("não é indexada", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  test("renderiza a tela de conta suspensa", () => {
    expect(renderizar(<ContaDesativadaPagina />)).toContain("Acesso suspenso");
  });
});
