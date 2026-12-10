import type { Metadata } from "next";

import { ContaDesativada } from "@/components/situacao/ContaDesativada";

export const metadata: Metadata = {
  title: "Acesso suspenso",
  robots: { index: false, follow: false },
};

/** Para onde as rotas de arquivo mandam o associado suspenso (card #26). */
export default function ContaDesativadaPagina() {
  return <ContaDesativada />;
}
