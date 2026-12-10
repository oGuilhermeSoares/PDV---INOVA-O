import type { ReactNode } from "react";

import { HistoricoDeAcessos } from "@/components/acessos/HistoricoDeAcessos";
import { UltimoAcesso } from "@/components/acessos/UltimoAcesso";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Table, TableCell, TableHead } from "@/components/ui/Table";

import {
  HISTORICO_DE_EXEMPLO,
  ULTIMOS_ACESSOS_DE_EXEMPLO,
} from "./dados-de-acessos-de-exemplo";

// As telas do card #16 na prévia: o histórico de acessos da tela do associado
// no admin (em cada estado) e a coluna "Último acesso" da lista de associados.

type ItemDaPrevia = { titulo: string; grupo: "Equipe"; tela: ReactNode };

function pagina(titulo: string, descricao: string, conteudo: ReactNode) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title={titulo} description={descricao} />
      <div className="mt-8">{conteudo}</div>
    </main>
  );
}

const HISTORICO = "O histórico da tela do associado no admin.";

export const TELAS_DE_ACESSOS: Record<string, ItemDaPrevia> = {
  "historico-de-acessos": {
    titulo: "Histórico de acessos (entrou, abriu, baixou)",
    grupo: "Equipe",
    tela: pagina(
      "Histórico de acessos",
      HISTORICO,
      <HistoricoDeAcessos itens={HISTORICO_DE_EXEMPLO} />,
    ),
  },
  "historico-de-acessos-vazio": {
    titulo: "Histórico de acessos, nenhum ainda",
    grupo: "Equipe",
    tela: pagina(
      "Histórico de acessos",
      HISTORICO,
      <HistoricoDeAcessos itens={[]} />,
    ),
  },
  "historico-de-acessos-indisponivel": {
    titulo: "Histórico de acessos, indisponível",
    grupo: "Equipe",
    tela: pagina(
      "Histórico de acessos",
      HISTORICO,
      <HistoricoDeAcessos itens={[]} indisponivel />,
    ),
  },
  "ultimo-acesso": {
    titulo:
      "Último acesso na lista (há 2 horas, ontem, mais de 30 dias, nunca)",
    grupo: "Equipe",
    tela: pagina(
      "Último acesso",
      "A coluna da lista de associados no admin. O último acesso é o mais recente entre entrar no portal e abrir ou baixar um arquivo.",
      <Card padding="none">
        <div className="overflow-x-auto">
          <Table>
            <caption className="sr-only">Associados e último acesso</caption>
            <thead>
              <tr>
                <TableHead>Associado</TableHead>
                <TableHead>Último acesso</TableHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {ULTIMOS_ACESSOS_DE_EXEMPLO.map(({ nome, valor }) => (
                <tr key={nome}>
                  <TableCell className="text-gray-900">{nome}</TableCell>
                  <TableCell>
                    <UltimoAcesso valor={valor} />
                  </TableCell>
                </tr>
              ))}
              <tr>
                <TableCell className="text-gray-900">
                  Leitura indisponível
                </TableCell>
                <TableCell>
                  <UltimoAcesso valor={undefined} />
                </TableCell>
              </tr>
            </tbody>
          </Table>
        </div>
      </Card>,
    ),
  },
};
