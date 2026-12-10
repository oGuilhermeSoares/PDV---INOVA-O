import { Images } from "lucide-react";

import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Table, TableCell, TableHead } from "@/components/ui/Table";
import type { ItemListaEnvio } from "@/lib/envios/ultimos-envios";

function SeloDoAviso({ aviso }: { aviso: ItemListaEnvio["aviso"] }) {
  return aviso === "avisado" ? (
    <StatusBadge grupo="resolvido">Equipe avisada</StatusBadge>
  ) : (
    <StatusBadge grupo="aguardando">Aviso pendente</StatusBadge>
  );
}

function Quando({ envio }: { envio: ItemListaEnvio }) {
  return (
    <>
      <time dateTime={envio.enviadoEm} className="tabular-nums">
        {envio.quando}
      </time>
      {envio.quandoRelativo && (
        <span className="text-apoio block text-gray-600">
          {envio.quandoRelativo}
        </span>
      )}
    </>
  );
}

/**
 * Os últimos envios de fotos e vídeos de um associado, para a tela dele no
 * admin (card #21). Só desenha: `listarUltimosEnvios` entrega os itens prontos.
 * No computador é uma tabela; no celular, uma lista de cartões.
 */
export function UltimosEnvios({
  envios,
  titulo = "Últimos envios",
  indisponivel = false,
  mostrarLoja,
}: {
  envios: ItemListaEnvio[];
  titulo?: string;
  /** Não deu para ler os envios: avisa, em vez de dizer que não há nenhum. */
  indisponivel?: boolean;
  /**
   * Força (ou esconde) a coluna Loja. Sem ela, a coluna aparece quando os
   * itens são de mais de uma loja. Quem sabe que o associado tem várias lojas
   * passa `true`, para a coluna não sumir quando só uma delas tem envios.
   */
  mostrarLoja?: boolean;
}) {
  const variasLojas =
    mostrarLoja ?? new Set(envios.map((e) => e.lojaId)).size > 1;

  return (
    <Card padding="none">
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
        <span className="bg-primary-light text-primary-strong flex size-10 shrink-0 items-center justify-center rounded-xl">
          <Images className="size-5" aria-hidden="true" />
        </span>
        <SectionTitle>{titulo}</SectionTitle>
      </div>

      {indisponivel ? (
        <div className="p-4 sm:p-6">
          <Aviso tom="erro">
            Não foi possível carregar os envios. Tente de novo em alguns
            instantes.
          </Aviso>
        </div>
      ) : envios.length === 0 ? (
        <EmptyState
          as="h3"
          title="Nenhum envio ainda"
          description="Quando o associado enviar fotos e vídeos pelo portal, eles aparecem aqui."
        />
      ) : (
        <>
          <div className="mt-4 hidden overflow-x-auto md:block">
            <Table>
              <caption className="sr-only">{titulo}</caption>
              <thead>
                <tr>
                  <TableHead>Quando</TableHead>
                  {variasLojas && <TableHead>Loja</TableHead>}
                  <TableHead>Seção</TableHead>
                  <TableHead>Arquivos</TableHead>
                  <TableHead>Aviso</TableHead>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {envios.map((envio) => (
                  <tr key={envio.id}>
                    <TableCell>
                      <Quando envio={envio} />
                    </TableCell>
                    {variasLojas && (
                      <TableCell className="text-gray-900">
                        {envio.loja}
                      </TableCell>
                    )}
                    <TableCell className="text-gray-900">
                      {envio.secao}
                    </TableCell>
                    <TableCell>
                      <span className="text-gray-900">{envio.quantidades}</span>
                      <span className="text-apoio block text-gray-600 tabular-nums">
                        {envio.tamanho}
                      </span>
                    </TableCell>
                    <TableCell>
                      <SeloDoAviso aviso={envio.aviso} />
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
            {envios.map((envio) => (
              <li key={envio.id} className="flex flex-col gap-2 px-4 py-4">
                <div className="text-corpo font-semibold text-gray-900">
                  {envio.quantidades}
                  <span className="text-apoio font-normal text-gray-600 tabular-nums">
                    {" "}
                    · {envio.tamanho}
                  </span>
                </div>
                <div className="text-apoio text-gray-600">
                  {envio.secao}
                  {variasLojas && <> · {envio.loja}</>}
                </div>
                <div className="text-apoio text-gray-600">
                  <Quando envio={envio} />
                </div>
                <div>
                  <SeloDoAviso aviso={envio.aviso} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
