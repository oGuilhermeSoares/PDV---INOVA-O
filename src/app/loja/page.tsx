import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { EstadoDaArea } from "@/components/loja/EstadoDaArea";
import { carregarParaAPagina } from "@/lib/area-do-associado/da-pagina";

export const metadata: Metadata = { title: "Sua loja" };

// Depende da sessão de cada pedido: nunca é página estática.
export const dynamic = "force-dynamic";

/** `/loja` leva à primeira loja do associado. Admin: 404 por enquanto. */
export default async function Loja() {
  const area = await carregarParaAPagina();
  switch (area.tipo) {
    case "sem-sessao":
      redirect("/entrar");
    case "ok":
      redirect(`/loja/${encodeURIComponent(area.loja.id)}`);
    case "sem-lojas":
      return <EstadoDaArea estado="sem-lojas" />;
    case "indisponivel":
      return <EstadoDaArea estado="indisponivel" />;
    default:
      notFound();
  }
}
