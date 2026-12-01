import type { Metadata } from "next";

import { PaginaDeNovoAssociado } from "@/components/associados/Paginas";

export const metadata: Metadata = { title: "Novo associado" };

// Quem não tem sessão vê o aviso ao enviar o formulário; o card #6 também
// protege /admin no proxy.ts.
export default function NovoAssociado() {
  return <PaginaDeNovoAssociado />;
}
