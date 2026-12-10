import type { ComponentProps } from "react";

import type { InterruptorDoAviso } from "@/components/aviso-automatico/InterruptorDoAviso";

// Dados de exemplo do interruptor "Aviso automático de material novo" (card
// #18), só para a prévia. As datas são ISO em UTC; a tela as mostra em Brasília.

type Dados = Omit<ComponentProps<typeof InterruptorDoAviso>, "acao">;

const ASSOCIADO = "associado-de-exemplo";

export const ULTIMO_AVISO_DE_EXEMPLO = {
  em: "2026-12-08T13:00:00Z",
  destino: "equipe",
} as const;

/** Nunca mexido: vale ligado. */
export const LIGADO_DE_EXEMPLO: Dados = {
  associadoId: ASSOCIADO,
  ligado: true,
  ultimoAviso: ULTIMO_AVISO_DE_EXEMPLO,
};

export const DESLIGADO_DE_EXEMPLO: Dados = {
  associadoId: ASSOCIADO,
  ligado: false,
  alteradoEm: "2026-12-09T11:10:00Z",
  alteradoPor: "Camila Couto",
  ultimoAviso: ULTIMO_AVISO_DE_EXEMPLO,
};

export const COM_PENDENTE_DE_EXEMPLO: Dados = {
  associadoId: ASSOCIADO,
  ligado: true,
  alteradoEm: "2026-12-03T14:30:00Z",
  alteradoPor: "Camila Couto",
  pendente: { arquivos: 3, avisoEm: "2026-12-09T17:10:00Z" },
  ultimoAviso: ULTIMO_AVISO_DE_EXEMPLO,
};

export const COM_ERRO_DE_EXEMPLO: Dados = {
  associadoId: ASSOCIADO,
  ligado: true,
  erroInicial: "Não foi possível alterar o aviso. Tente de novo.",
};

export const INDISPONIVEL_DE_EXEMPLO: Dados = {
  associadoId: ASSOCIADO,
  ligado: true,
  indisponivel: true,
};
