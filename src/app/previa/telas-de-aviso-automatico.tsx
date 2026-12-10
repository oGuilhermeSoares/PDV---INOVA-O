import type { ReactNode } from "react";

import { PageHeader } from "@/components/ui/PageHeader";

import {
  COM_ERRO_DE_EXEMPLO,
  COM_PENDENTE_DE_EXEMPLO,
  DESLIGADO_DE_EXEMPLO,
  INDISPONIVEL_DE_EXEMPLO,
  LIGADO_DE_EXEMPLO,
} from "./dados-de-aviso-automatico-de-exemplo";
import { InterruptorDaPrevia } from "./InterruptorDaPrevia";

// As telas do card #18 na prévia: o interruptor "Aviso automático de material
// novo" da tela do associado no admin, em cada estado.

type ItemDaPrevia = { titulo: string; grupo: "Equipe"; tela: ReactNode };

function pagina(descricao: string, conteudo: ReactNode) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title="Drogaria Jumalti" description={descricao} />
      <section className="mt-8" aria-label="Avisos">
        {conteudo}
      </section>
    </main>
  );
}

export const TELAS_DE_AVISO_AUTOMATICO: Record<string, ItemDaPrevia> = {
  "aviso-automatico-ligado": {
    titulo: "Aviso automático ligado (o padrão)",
    grupo: "Equipe",
    tela: pagina(
      "O aviso automático na tela do associado no admin.",
      <InterruptorDaPrevia {...LIGADO_DE_EXEMPLO} />,
    ),
  },
  "aviso-automatico-desligado": {
    titulo: "Aviso automático desligado",
    grupo: "Equipe",
    tela: pagina(
      "A equipe desligou: nenhum arquivo novo gera aviso.",
      <InterruptorDaPrevia {...DESLIGADO_DE_EXEMPLO} />,
    ),
  },
  "aviso-automatico-com-pendente": {
    titulo: "Aviso automático, com arquivos aguardando",
    grupo: "Equipe",
    tela: pagina(
      "Há um lote aberto: o aviso sai quando o tempo de silêncio acabar.",
      <InterruptorDaPrevia {...COM_PENDENTE_DE_EXEMPLO} />,
    ),
  },
  "aviso-automatico-erro": {
    titulo: "Aviso automático, erro ao alterar",
    grupo: "Equipe",
    tela: pagina(
      "Clique no interruptor para ver a falha: o estado não muda.",
      <InterruptorDaPrevia {...COM_ERRO_DE_EXEMPLO} falha />,
    ),
  },
  "aviso-automatico-indisponivel": {
    titulo: "Aviso automático, indisponível",
    grupo: "Equipe",
    tela: pagina(
      "O armazenamento do aviso ainda não está ligado.",
      <InterruptorDaPrevia {...INDISPONIVEL_DE_EXEMPLO} />,
    ),
  },
};
