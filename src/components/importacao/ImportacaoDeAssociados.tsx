"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { PassoConcluir } from "@/components/importacao/PassoConcluir";
import { PassoEnviar } from "@/components/importacao/PassoEnviar";
import { PassoRevisar } from "@/components/importacao/PassoRevisar";
import {
  cancelar,
  confirmarImportacao,
  criarTrava,
  ENVIAR,
  enviarArquivo,
  type AcoesDaImportacao,
  type EstadoDaImportacao,
} from "@/components/importacao/maquina";
import { Stepper, type Etapa } from "@/components/ui/Stepper";
import type { Previa } from "@/lib/importacao/tipos";

export type {
  AcoesDaImportacao,
  EstadoDaImportacao,
} from "@/components/importacao/maquina";

function etapas(passo: EstadoDaImportacao["passo"]): Etapa[] {
  const ordem = ["enviar", "revisar", "concluir"] as const;
  const rotulos = ["Enviar planilha", "Revisar", "Concluir"];
  return ordem.map((chave, i) => ({
    rotulo: rotulos[i],
    estado:
      chave === passo
        ? "atual"
        : ordem.indexOf(passo) > i
          ? "concluida"
          : "futura",
  }));
}

/**
 * A importação de associados em três passos: enviar a planilha, revisar a
 * prévia e concluir. O arquivo fica no navegador; a confirmação o reenvia com a
 * impressão da prévia, e o servidor refaz a análise antes de gravar. Cancelar
 * só descarta o estado: nada foi gravado até a confirmação.
 */
export function ImportacaoDeAssociados({
  acoes,
  estadoInicial = ENVIAR,
}: {
  acoes: AcoesDaImportacao;
  estadoInicial?: EstadoDaImportacao;
}) {
  const [estado, setEstado] = useState<EstadoDaImportacao>(estadoInicial);
  const [pendente, comecar] = useTransition();
  const topo = useRef<HTMLDivElement>(null);
  const primeiraVez = useRef(true);
  const [trava] = useState(criarTrava);

  // Leva o foco para o passo novo, para o leitor de tela perceber a troca.
  useEffect(() => {
    if (primeiraVez.current) {
      primeiraVez.current = false;
      return;
    }
    topo.current?.focus();
  }, [estado.passo]);

  function enviar(arquivo: File) {
    comecar(async () => {
      const proximo = await trava(() => enviarArquivo(acoes, arquivo));
      if (proximo) setEstado(proximo);
    });
  }

  function confirmar(arquivo: File, previa: Previa) {
    comecar(async () => {
      const proximo = await trava(() =>
        confirmarImportacao(acoes, arquivo, previa),
      );
      if (proximo) setEstado(proximo);
    });
  }

  return (
    <div className="space-y-8">
      <Stepper etapas={etapas(estado.passo)} rotulo="Etapas da importação" />

      <div ref={topo} tabIndex={-1} className="outline-none">
        {estado.passo === "enviar" && (
          <PassoEnviar
            pendente={pendente}
            erro={estado.erro}
            aoEnviar={enviar}
          />
        )}
        {estado.passo === "revisar" && (
          <PassoRevisar
            // Uma prévia nova (depois do 409) volta ao começo da lista.
            key={estado.previa.impressao}
            previa={estado.previa}
            nomeDoArquivo={estado.arquivo.name}
            pendente={pendente}
            aviso={estado.aviso}
            aoConfirmar={() => confirmar(estado.arquivo, estado.previa)}
            aoCancelar={() => setEstado(cancelar())}
          />
        )}
        {estado.passo === "concluir" && (
          <PassoConcluir
            resposta={estado.resposta}
            aoRecomecar={() => setEstado(ENVIAR)}
          />
        )}
      </div>
    </div>
  );
}
