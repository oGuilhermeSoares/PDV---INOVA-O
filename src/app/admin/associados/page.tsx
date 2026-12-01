import type { Metadata } from "next";

import { PaginaComAviso, PaginaDaLista } from "@/components/associados/Paginas";
import { cadastro } from "@/lib/cadastro/servidor";

export const metadata: Metadata = { title: "Associados" };

// Lê o cadastro a cada pedido: nunca é montada no `next build`.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ q?: string | string[] }> };

export default async function Associados({ searchParams }: Props) {
  const { q } = await searchParams;
  const busca = (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? "";

  const resposta = await cadastro.listar(busca);
  if (resposta.status !== 200) {
    return (
      <PaginaComAviso
        titulo="Associados"
        status={resposta.status}
        erro={resposta.erro}
      />
    );
  }
  return <PaginaDaLista associados={resposta.valor} busca={busca} />;
}
