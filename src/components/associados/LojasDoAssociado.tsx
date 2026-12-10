import Link from "next/link";
import { Pencil, Store } from "lucide-react";

import { buttonStyles } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { EstadoDoFormulario } from "@/lib/cadastro/formularios";
import type { LojaCadastrada } from "@/lib/cadastro/portas";
import { formatarCnpj } from "@/lib/cnpj";

import { FormularioDeLoja } from "./FormularioDeLoja";
import { RemoverLoja } from "./RemoverLoja";

/**
 * As lojas do associado, uma por linha, com Editar e Remover. "Editar" é um
 * link (`?editar=<id>`): a loja escolhida troca a linha pelo formulário
 * (`editandoId`). Com uma loja só, não há "Remover": o associado precisa ter
 * pelo menos uma, e a página explica o que fazer.
 */
export function LojasDoAssociado({
  associadoId,
  lojas,
  editandoId,
  estadoInicial,
}: {
  associadoId: string;
  lojas: LojaCadastrada[];
  editandoId?: string;
  estadoInicial?: EstadoDoFormulario;
}) {
  return (
    <Card padding="none">
      <ul className="divide-y divide-gray-200">
        {lojas.map((loja) => (
          <li
            key={loja.id}
            id={`loja-${loja.id}`}
            className="scroll-mt-6 p-4 sm:p-6"
          >
            {loja.id === editandoId ? (
              <FormularioDeLoja
                modo="editar"
                associadoId={associadoId}
                loja={loja}
                estadoInicial={estadoInicial}
              />
            ) : (
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="bg-primary-light text-primary-strong flex size-10 shrink-0 items-center justify-center rounded-xl">
                    <Store aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-destaque font-semibold wrap-break-word text-gray-900">
                      {loja.razaoSocial}
                    </p>
                    {loja.nomeFantasia && (
                      <p className="text-corpo text-gray-600">
                        {loja.nomeFantasia}
                      </p>
                    )}
                    <p className="text-apoio mt-1 text-gray-600 tabular-nums">
                      CNPJ {formatarCnpj(loja.cnpj)}
                      {loja.cidade ? ` · ${loja.cidade}` : ""}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-start gap-2">
                  <Link
                    href={`/admin/associados/${associadoId}?editar=${loja.id}#loja-${loja.id}`}
                    aria-label={`Editar loja ${loja.razaoSocial}`}
                    className={buttonStyles({
                      variant: "secondary",
                      size: "sm",
                    })}
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    Editar
                  </Link>
                  {lojas.length > 1 && (
                    <RemoverLoja
                      associadoId={associadoId}
                      lojaId={loja.id}
                      nomeDaLoja={loja.razaoSocial}
                    />
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {lojas.length === 1 && (
        <p className="text-apoio border-t border-gray-200 px-4 py-3 text-gray-600 sm:px-6">
          O associado precisa ter pelo menos uma loja. Para tirar esta, adicione
          outra antes ou desative o associado.
        </p>
      )}
    </Card>
  );
}
