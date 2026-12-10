import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next; nos testes, vira vazio.
vi.mock("server-only", () => ({}));

import {
  confirmarImportacao,
  previsualizarImportacao,
} from "@/app/admin/importar/acoes";
import { TAMANHO_MAXIMO_DO_ARQUIVO } from "@/lib/importacao/limites";
import { CABECALHO_DO_MODELO, criarCsv } from "@/testes/importacao-em-memoria";

function formulario(arquivo?: File | string, impressao?: string): FormData {
  const dados = new FormData();
  if (arquivo !== undefined) dados.set("arquivo", arquivo);
  if (impressao !== undefined) dados.set("impressao", impressao);
  return dados;
}

const planilha = () =>
  new File(
    [criarCsv([CABECALHO_DO_MODELO, ["a", "b", "c", "d", "e", "f", "g"]])],
    "associados.csv",
  );

describe("ações da importação", () => {
  test("enquanto os cards #4, #5, #6, #8 e #10 não chegam, a prévia responde 503", async () => {
    const resposta = await previsualizarImportacao(formulario(planilha()));
    expect(resposta).toMatchObject({ status: 503 });
    expect("erro" in resposta && resposta.erro).toContain("ainda não");
  });

  test("a confirmação também responde 503, e não grava nada", async () => {
    const resposta = await confirmarImportacao(
      formulario(planilha(), "impressao"),
    );
    expect(resposta).toMatchObject({ status: 503 });
  });

  test("sem arquivo, ou com um campo que não é arquivo: 400", async () => {
    expect(await previsualizarImportacao(formulario())).toMatchObject({
      status: 400,
    });
    expect(await previsualizarImportacao(formulario("texto"))).toMatchObject({
      status: 400,
    });
    expect(
      await previsualizarImportacao(formulario(new File([], "vazio.csv"))),
    ).toMatchObject({ status: 400 });
  });

  test("arquivo acima do limite: 400, antes de ler o conteúdo", async () => {
    const grande = new File(
      [new Uint8Array(TAMANHO_MAXIMO_DO_ARQUIVO + 1)],
      "grande.csv",
    );
    const resposta = await previsualizarImportacao(formulario(grande));
    expect(resposta).toMatchObject({ status: 400 });
    expect("erro" in resposta && resposta.erro).toContain("800 KB");
  });
});
