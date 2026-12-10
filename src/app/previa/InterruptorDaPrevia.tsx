"use client";

import type { ComponentProps } from "react";

import { InterruptorDoAviso } from "@/components/aviso-automatico/InterruptorDoAviso";
import type { AcaoDoInterruptor } from "@/lib/aviso-automatico/preferencia";

/**
 * Só a prévia: a ação finge salvar em meio segundo e sempre dá certo, ou
 * sempre falha (`falha`), para ver os dois caminhos. Nada é gravado.
 */
function simular(falha: boolean): AcaoDoInterruptor {
  return (_associadoId, ligado) =>
    new Promise((resolver) => {
      setTimeout(
        () =>
          resolver(
            falha
              ? {
                  ok: false,
                  status: 500,
                  erro: "Não foi possível alterar o aviso. Tente de novo.",
                }
              : {
                  ok: true,
                  ligado,
                  alteradoEm: new Date().toISOString(),
                  alteradoPor: "Você (prévia)",
                },
          ),
        500,
      );
    });
}

export function InterruptorDaPrevia({
  falha = false,
  ...props
}: Omit<ComponentProps<typeof InterruptorDoAviso>, "acao"> & {
  falha?: boolean;
}) {
  return <InterruptorDoAviso {...props} acao={simular(falha)} />;
}
