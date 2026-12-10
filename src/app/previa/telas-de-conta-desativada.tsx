import type { ReactNode } from "react";

import { ContaDesativada } from "@/components/situacao/ContaDesativada";

// A tela do card #26 na prévia: o associado suspenso.

type ItemDaPrevia = { titulo: string; grupo: "Associado"; tela: ReactNode };

export const TELAS_DE_CONTA_DESATIVADA: Record<string, ItemDaPrevia> = {
  "conta-desativada": {
    titulo: "Conta desativada (acesso suspenso)",
    grupo: "Associado",
    tela: <ContaDesativada />,
  },
};
