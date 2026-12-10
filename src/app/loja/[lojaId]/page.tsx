import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { EstadoDaArea } from "@/components/loja/EstadoDaArea";
import { TelaDaLoja } from "@/components/loja/TelaDaLoja";
import { carregarParaAPagina } from "@/lib/area-do-associado/da-pagina";

export const metadata: Metadata = { title: "Sua loja" };

// Depende da sessão de cada pedido: nunca é página estática.
export const dynamic = "force-dynamic";

/**
 * A loja do associado. O `lojaId` da URL é só um pedido: a página mostra a loja
 * se ela estiver entre as do associado da sessão; senão, 404 (igual a uma loja
 * que não existe).
 */
export default async function LojaDoAssociadoPagina({
  params,
}: {
  params: Promise<{ lojaId: string }>;
}) {
  const { lojaId } = await params;
  const area = await carregarParaAPagina(lojaId);
  switch (area.tipo) {
    case "sem-sessao":
      redirect("/entrar");
    case "ok":
      return (
        <TelaDaLoja
          // Só id e nome vão para a tela: nunca a pasta do SharePoint.
          loja={{ id: area.loja.id, nome: area.loja.nome }}
          lojas={area.lojas.map(({ id, nome }) => ({
            id,
            nome,
            href: `/loja/${encodeURIComponent(id)}`,
          }))}
          secoes={area.secoes}
          erro={area.erro}
        />
      );
    case "sem-lojas":
      return <EstadoDaArea estado="sem-lojas" />;
    case "indisponivel":
      return <EstadoDaArea estado="indisponivel" />;
    default:
      notFound();
  }
}
