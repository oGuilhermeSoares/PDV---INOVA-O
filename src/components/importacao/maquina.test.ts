import { describe, expect, test, vi } from "vitest";

import {
  cancelar,
  confirmarImportacao,
  criarTrava,
  enviarArquivo,
  SEM_CONEXAO,
  type AcoesDaImportacao,
} from "@/components/importacao/maquina";
import {
  CONCLUSAO_DE_EXEMPLO,
  PREVIA_DE_IMPORTACAO,
} from "@/app/previa/dados-de-importacao";

const arquivo = new File(["a;b"], "associados.csv");
const previa = PREVIA_DE_IMPORTACAO;

function acoes(parcial: Partial<AcoesDaImportacao> = {}) {
  const previsualizar = vi.fn<AcoesDaImportacao["previsualizar"]>(
    parcial.previsualizar ?? (async () => ({ status: 200, previa })),
  );
  const confirmar = vi.fn<AcoesDaImportacao["confirmar"]>(
    parcial.confirmar ?? (async () => CONCLUSAO_DE_EXEMPLO),
  );
  return { previsualizar, confirmar };
}

describe("cancelar", () => {
  test("volta ao envio, sem chamar nenhuma ação", () => {
    const a = acoes();
    expect(cancelar()).toEqual({ passo: "enviar", erro: null });
    expect(a.previsualizar).not.toHaveBeenCalled();
    expect(a.confirmar).not.toHaveBeenCalled();
  });
});

describe("enviarArquivo", () => {
  test("com a prévia pronta, vai para a revisão", async () => {
    const a = acoes();
    const estado = await enviarArquivo(a, arquivo);
    expect(estado).toEqual({ passo: "revisar", arquivo, previa, aviso: null });
    expect(a.confirmar).not.toHaveBeenCalled();
  });

  test("planilha recusada: volta ao envio com o aviso do servidor", async () => {
    const estado = await enviarArquivo(
      acoes({
        previsualizar: async () => ({ status: 400, erro: "Faltam colunas." }),
      }),
      arquivo,
    );
    expect(estado).toEqual({
      passo: "enviar",
      erro: { tom: "erro", texto: "Faltam colunas.", precisaEntrar: undefined },
    });
  });

  test("sem conexão: volta ao envio com o aviso de rede", async () => {
    const estado = await enviarArquivo(
      acoes({
        previsualizar: async () => {
          throw new Error("rede");
        },
      }),
      arquivo,
    );
    expect(estado).toEqual({ passo: "enviar", erro: SEM_CONEXAO });
  });
});

describe("confirmarImportacao", () => {
  test("envia o arquivo e a impressão da prévia, e conclui", async () => {
    const a = acoes();
    const estado = await confirmarImportacao(a, arquivo, previa);
    expect(estado).toEqual({
      passo: "concluir",
      resposta: CONCLUSAO_DE_EXEMPLO,
    });
    const dados = a.confirmar.mock.calls[0][0] as FormData;
    expect(dados.get("impressao")).toBe(previa.impressao);
    expect(dados.get("arquivo")).toBeInstanceOf(File);
  });

  test("falha ao confirmar: continua na revisão, com a mesma prévia e o aviso", async () => {
    const estado = await confirmarImportacao(
      acoes({ confirmar: async () => ({ status: 500, erro: "Falhou." }) }),
      arquivo,
      previa,
    );
    expect(estado).toMatchObject({
      passo: "revisar",
      arquivo,
      previa,
      aviso: { tom: "erro", texto: "Falhou." },
    });
  });

  test("sem conexão ao confirmar: continua na revisão", async () => {
    const estado = await confirmarImportacao(
      acoes({
        confirmar: async () => {
          throw new Error("rede");
        },
      }),
      arquivo,
      previa,
    );
    expect(estado).toEqual({
      passo: "revisar",
      arquivo,
      previa,
      aviso: SEM_CONEXAO,
    });
  });

  test("depois da falha, dá para tentar de novo e concluir", async () => {
    const confirmar = vi
      .fn()
      .mockResolvedValueOnce({ status: 502, erro: "Graph fora do ar." })
      .mockResolvedValueOnce(CONCLUSAO_DE_EXEMPLO);
    const a = acoes({ confirmar });

    const falhou = await confirmarImportacao(a, arquivo, previa);
    expect(falhou.passo).toBe("revisar");
    if (falhou.passo !== "revisar") return;
    const outra = await confirmarImportacao(a, falhou.arquivo, falhou.previa);

    expect(outra.passo).toBe("concluir");
    expect(confirmar).toHaveBeenCalledTimes(2);
  });

  test("409: mostra a prévia nova, com o aviso de atenção", async () => {
    const nova = { ...previa, impressao: "outra" };
    const estado = await confirmarImportacao(
      acoes({
        confirmar: async () => ({
          status: 409,
          erro: "A planilha mudou.",
          previa: nova,
        }),
      }),
      arquivo,
      previa,
    );
    expect(estado).toMatchObject({
      passo: "revisar",
      previa: nova,
      aviso: { tom: "atencao", texto: "A planilha mudou." },
    });
  });
});

describe("criarTrava (clique duplo)", () => {
  test("dois cliques seguidos chamam a ação uma vez só", async () => {
    const a = acoes();
    const trava = criarTrava();
    const [primeiro, segundo] = await Promise.all([
      trava(() => confirmarImportacao(a, arquivo, previa)),
      trava(() => confirmarImportacao(a, arquivo, previa)),
    ]);
    expect(a.confirmar).toHaveBeenCalledTimes(1);
    expect(primeiro?.passo).toBe("concluir");
    expect(segundo).toBeNull();
  });

  test("depois que a ação termina, a trava solta, mesmo se ela falhar", async () => {
    const trava = criarTrava();
    await expect(
      trava(async () => {
        throw new Error("x");
      }),
    ).rejects.toThrow("x");
    expect(await trava(async () => "ok")).toBe("ok");
  });
});
