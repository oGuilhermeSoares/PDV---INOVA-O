import Link from "next/link";
import { ChevronRight, Plus, SearchX, Users } from "lucide-react";

import { buttonStyles } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkPendingHint } from "@/components/ui/LinkPendingHint";
import { Table, TableCell, TableHead } from "@/components/ui/Table";
import type { ResumoDoAssociado } from "@/lib/cadastro/portas";
import { formatarDataEHora } from "@/lib/tempo";

import { SeloDaPasta, SeloDaSituacao, SeloDoEmail } from "./SelosDoAssociado";

const hrefDo = (associado: ResumoDoAssociado) =>
  `/admin/associados/${associado.id}`;

const rotuloDasLojas = (lojas: number) =>
  `${lojas} ${lojas === 1 ? "loja" : "lojas"}`;

/** O último acesso, ou o traço enquanto o login do associado não existe (#16). */
function UltimoAcesso({ quando }: { quando: Date | null }) {
  if (!quando) {
    return (
      <>
        <span aria-hidden="true">—</span>
        <span className="sr-only">Ainda sem acesso registrado</span>
      </>
    );
  }
  return <>{formatarDataEHora(quando)}</>;
}

/**
 * Os associados cadastrados. A partir do `md`, uma tabela; no celular, um
 * cartão por associado, com as mesmas informações. Cada associado é um link
 * para a página dele. Sem associados, um estado vazio: com `busca`, diz o
 * filtro ativo; sem ela, convida a cadastrar o primeiro.
 */
export function ListaDeAssociados({
  associados,
  busca = "",
}: {
  associados: ResumoDoAssociado[];
  busca?: string;
}) {
  if (associados.length === 0) {
    return (
      <Card padding="none">
        {busca ? (
          <EmptyState
            icon={SearchX}
            title={`Nenhum associado encontrado para "${busca}".`}
            description="Confira o nome ou o CNPJ. A busca ignora acentos e maiúsculas."
            action={
              <Link
                href="/admin/associados"
                className={buttonStyles({ variant: "secondary" })}
              >
                Ver todos os associados
              </Link>
            }
          />
        ) : (
          <EmptyState
            icon={Users}
            title="Nenhum associado cadastrado ainda."
            description="Cadastre o primeiro associado com as lojas dele."
            action={
              <Link href="/admin/associados/novo" className={buttonStyles()}>
                <Plus aria-hidden="true" className="size-5" />
                Novo associado
              </Link>
            }
          />
        )}
      </Card>
    );
  }

  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 bg-white md:block">
        <Table>
          <thead>
            <tr>
              <TableHead>Associado</TableHead>
              <TableHead>Lojas</TableHead>
              <TableHead>Pasta</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Último acesso</TableHead>
              <TableHead>Situação</TableHead>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {associados.map((associado) => (
              <tr key={associado.id} className="hover:bg-gray-50">
                <TableCell>
                  <Link
                    href={hrefDo(associado)}
                    className="text-primary-strong inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline"
                  >
                    {associado.nome}
                    <LinkPendingHint />
                  </Link>
                </TableCell>
                <TableCell className="tabular-nums">
                  {rotuloDasLojas(associado.lojas)}
                </TableCell>
                <TableCell>
                  <SeloDaPasta pastaLigada={associado.pastaLigada} />
                </TableCell>
                <TableCell>
                  <SeloDoEmail emails={associado.emails} />
                </TableCell>
                <TableCell className="text-gray-600 tabular-nums">
                  <UltimoAcesso quando={associado.ultimoAcessoEm} />
                </TableCell>
                <TableCell>
                  <SeloDaSituacao ativo={associado.ativo} />
                </TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <ul className="space-y-3 md:hidden">
        {associados.map((associado) => (
          <li key={associado.id}>
            <Link
              href={hrefDo(associado)}
              className="hover:border-primary-strong hover:shadow-flutuante block rounded-2xl border border-gray-200 bg-white p-4 transition"
            >
              <span className="flex items-start gap-2">
                <span className="text-destaque min-w-0 flex-1 font-semibold wrap-break-word text-gray-900">
                  {associado.nome}
                </span>
                <LinkPendingHint />
                <ChevronRight
                  aria-hidden="true"
                  className="mt-1 size-4 shrink-0 text-gray-600"
                />
              </span>
              <span className="text-apoio mt-1 block text-gray-600">
                {rotuloDasLojas(associado.lojas)} · Último acesso{" "}
                <UltimoAcesso quando={associado.ultimoAcessoEm} />
              </span>
              <span className="mt-3 flex flex-wrap gap-2">
                <SeloDaSituacao ativo={associado.ativo} />
                <SeloDaPasta pastaLigada={associado.pastaLigada} />
                <SeloDoEmail emails={associado.emails} />
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <p className="text-apoio mt-4 max-w-[72ch] text-gray-600">
        O último acesso aparece depois que o login dos associados estiver
        ligado.
      </p>
    </>
  );
}
