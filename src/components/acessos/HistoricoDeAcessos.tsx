import { Download, Eye, History, LogIn, type LucideIcon } from "lucide-react";

import { Aviso } from "@/components/ui/Aviso";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { Table, TableCell, TableHead } from "@/components/ui/Table";
import type { ItemDoHistorico } from "@/lib/registro-de-acessos/historico";

// Cada ação tem cor e ícone próprios: o selo se lê pelo texto e pela forma,
// sem depender só da cor. Só tokens, em pares com 4,5:1 ou mais.
const SELOS: Record<
  ItemDoHistorico["acao"],
  { texto: string; className: string; Icone: LucideIcon }
> = {
  entrou: {
    texto: "Entrou",
    className: "bg-primary-light text-primary-strong",
    Icone: LogIn,
  },
  abriu: {
    texto: "Abriu",
    className: "bg-gray-100 text-gray-600",
    Icone: Eye,
  },
  baixou: {
    texto: "Baixou",
    className: "bg-accent-light text-accent-strong",
    Icone: Download,
  },
};

function Selo({ acao }: { acao: ItemDoHistorico["acao"] }) {
  const { texto, className, Icone } = SELOS[acao];
  return (
    <Badge
      className={className}
      icon={<Icone aria-hidden="true" className="size-3.5 shrink-0" />}
    >
      {texto}
    </Badge>
  );
}

function Quando({ item }: { item: ItemDoHistorico }) {
  return (
    <>
      <time dateTime={item.enviadoEm} className="tabular-nums">
        {item.quando}
      </time>
      {item.quandoRelativo && (
        <span className="text-apoio block text-gray-600">
          {item.quandoRelativo}
        </span>
      )}
    </>
  );
}

/**
 * O histórico de acessos de um associado (entradas no portal e arquivos
 * abertos ou baixados), para a tela dele no admin (card #16). Só desenha:
 * `carregarHistorico` entrega os itens prontos. No computador é uma tabela;
 * no celular, uma lista de cartões.
 */
export function HistoricoDeAcessos({
  itens,
  titulo = "Histórico de acessos",
  indisponivel = false,
}: {
  itens: ItemDoHistorico[];
  titulo?: string;
  /** Não deu para ler os acessos: avisa, em vez de dizer que não há nenhum. */
  indisponivel?: boolean;
}) {
  return (
    <Card padding="none">
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
        <span className="bg-primary-light text-primary-strong flex size-10 shrink-0 items-center justify-center rounded-xl">
          <History className="size-5" aria-hidden="true" />
        </span>
        <SectionTitle>{titulo}</SectionTitle>
      </div>

      {indisponivel ? (
        <div className="p-4 sm:p-6">
          <Aviso tom="erro">
            Não foi possível carregar os acessos. Tente de novo em alguns
            instantes.
          </Aviso>
        </div>
      ) : itens.length === 0 ? (
        <EmptyState
          as="h3"
          icon={History}
          title="Nenhum acesso ainda"
          description="Quando o associado entrar no portal ou abrir arquivos, o registro aparece aqui."
        />
      ) : (
        <>
          <div className="mt-4 hidden overflow-x-auto md:block">
            <Table>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr>
                  <TableHead>Quando</TableHead>
                  <TableHead>O que aconteceu</TableHead>
                  <TableHead>Arquivo</TableHead>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {itens.map((item) => (
                  <tr key={item.id}>
                    <TableCell>
                      <Quando item={item} />
                    </TableCell>
                    <TableCell>
                      <Selo acao={item.acao} />
                      {item.arquivo === null && (
                        <span className="text-apoio mt-1 block text-gray-600">
                          {item.descricao}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-gray-900">
                      {item.arquivo === null ? (
                        <>
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">Sem arquivo</span>
                        </>
                      ) : (
                        <span className="break-words">
                          <bdi>{item.arquivo}</bdi>
                        </span>
                      )}
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>

          <ul
            aria-label={titulo}
            className="mt-4 divide-y divide-gray-200 pb-2 md:hidden"
          >
            {itens.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 px-4 py-4">
                <div>
                  <Selo acao={item.acao} />
                </div>
                <div className="text-corpo font-semibold break-words text-gray-900">
                  {item.arquivo === null ? (
                    item.descricao
                  ) : (
                    <bdi>{item.arquivo}</bdi>
                  )}
                </div>
                <div className="text-apoio text-gray-600">
                  <Quando item={item} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
