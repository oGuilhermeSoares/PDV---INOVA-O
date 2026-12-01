import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  PaginaComAviso,
  PaginaDoAssociado,
} from "@/components/associados/Paginas";
import { cadastro } from "@/lib/cadastro/servidor";

export const metadata: Metadata = { title: "Associado" };

// Lê o cadastro a cada pedido: nunca é montada no `next build`.
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    editar?: string | string[];
    novaLoja?: string | string[];
  }>;
};

const primeiro = (valor?: string | string[]) =>
  Array.isArray(valor) ? valor[0] : valor;

export default async function Associado({ params, searchParams }: Props) {
  const { id } = await params;
  const { editar, novaLoja } = await searchParams;

  const resposta = await cadastro.obter(id);
  if (resposta.status === 404) notFound();
  if (resposta.status !== 200) {
    return (
      <PaginaComAviso
        titulo="Associado"
        voltar={{ href: "/admin/associados", rotulo: "Associados" }}
        status={resposta.status}
        erro={resposta.erro}
      />
    );
  }

  return (
    <PaginaDoAssociado
      associado={resposta.valor}
      editandoId={primeiro(editar)}
      adicionandoLoja={primeiro(novaLoja) === "1"}
    />
  );
}
