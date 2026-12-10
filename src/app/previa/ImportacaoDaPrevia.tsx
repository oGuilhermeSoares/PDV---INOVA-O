"use client";

import {
  ImportacaoDeAssociados,
  type AcoesDaImportacao,
  type EstadoDaImportacao,
} from "@/components/importacao/ImportacaoDeAssociados";
import { PaginaDeImportacao } from "@/components/importacao/PaginaDeImportacao";
import type { AvisoDaTela } from "@/components/importacao/tipos";
import type { Previa } from "@/lib/importacao/tipos";

import {
  CONCLUSAO_DE_EXEMPLO,
  PREVIA_DE_IMPORTACAO,
  PREVIA_SEM_ERROS,
  PREVIA_SO_COM_ERROS,
} from "./dados-de-importacao";

export type MomentoDaImportacao =
  | "enviar"
  | "recusada"
  | "revisar"
  | "revisar-sem-erros"
  | "revisar-so-erros"
  | "mudou"
  | "concluir";

const ATRASO_MS = 700;

const esperar = () =>
  new Promise((resolver) => setTimeout(resolver, ATRASO_MS));

/** Só a prévia: finge a leitura e a gravação. Nada sai do navegador. */
const ACOES_DE_MENTIRA: AcoesDaImportacao = {
  async previsualizar() {
    await esperar();
    return { status: 200, previa: PREVIA_DE_IMPORTACAO };
  },
  async confirmar() {
    await esperar();
    return CONCLUSAO_DE_EXEMPLO;
  },
};

function estadoDoMomento(momento: MomentoDaImportacao): EstadoDaImportacao {
  // A prévia não tem o arquivo de verdade: um `File` vazio no lugar.
  const arquivo = new File([], "associados.xlsx");
  const revisar = (
    previa: Previa,
    aviso: AvisoDaTela | null = null,
  ): EstadoDaImportacao => ({ passo: "revisar", arquivo, previa, aviso });

  switch (momento) {
    case "enviar":
      return { passo: "enviar", erro: null };
    case "recusada":
      return {
        passo: "enviar",
        erro: {
          tom: "erro",
          texto:
            "Faltam colunas na linha 1: Razão social, Pasta no SharePoint. Use o modelo para conferir os nomes.",
        },
      };
    case "revisar":
      return revisar(PREVIA_DE_IMPORTACAO);
    case "revisar-sem-erros":
      return revisar(PREVIA_SEM_ERROS);
    case "revisar-so-erros":
      return revisar(PREVIA_SO_COM_ERROS);
    case "mudou":
      return revisar(PREVIA_DE_IMPORTACAO, {
        tom: "atencao",
        texto:
          "A planilha ou o cadastro mudou desde a prévia. Revise a prévia de novo antes de confirmar.",
      });
    case "concluir":
      return { passo: "concluir", resposta: CONCLUSAO_DE_EXEMPLO };
  }
}

/** A tela de importação na prévia, com a leitura e a gravação simuladas. */
export function ImportacaoDaPrevia({
  momento,
}: {
  momento: MomentoDaImportacao;
}) {
  return (
    <PaginaDeImportacao>
      <ImportacaoDeAssociados
        acoes={ACOES_DE_MENTIRA}
        estadoInicial={estadoDoMomento(momento)}
      />
    </PaginaDeImportacao>
  );
}
