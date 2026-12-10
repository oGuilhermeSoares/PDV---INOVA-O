"use client";

import { useRef } from "react";

import { TelaDeEnvio } from "@/components/envio/TelaDeEnvio";
import type { FecharLote } from "@/components/envio/rodada";
import type { OpcaoDeLoja } from "@/components/loja/SeletorDeLoja";
import type { EnviarArquivo, EstadoInicialDoEnvio } from "@/lib/envio";

const PASSOS = 10;
const MS_POR_PASSO = 120;

/** A frase do erro simulado, como o envio de verdade lança. */
export const ERRO_SIMULADO = "O portal não respondeu a tempo. Tente de novo.";

/**
 * Só a prévia: finge o envio de um arquivo. A barra anda em dez passos; nada
 * sai do navegador. Com `falhar`, para no meio com o erro simulado.
 */
function simularEnvio(
  opcoes: Parameters<EnviarArquivo>[2],
  falhar = false,
): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    let passo = 0;
    const parar = () => {
      clearTimeout(relogio);
      rejeitar(new DOMException("Envio parado", "AbortError"));
    };
    const andar = () => {
      passo++;
      opcoes.aoProgredir(passo / PASSOS);
      if (falhar && passo === PASSOS / 2) {
        opcoes.sinal.removeEventListener("abort", parar);
        rejeitar(new Error(ERRO_SIMULADO));
      } else if (passo < PASSOS) {
        relogio = setTimeout(andar, MS_POR_PASSO);
      } else {
        opcoes.sinal.removeEventListener("abort", parar);
        resolver();
      }
    };
    let relogio = setTimeout(andar, MS_POR_PASSO);
    opcoes.sinal.addEventListener("abort", parar, { once: true });
  });
}

/** Só a prévia: finge o fechamento do lote (o aviso à equipe). */
const simularFechamento: FecharLote = () =>
  new Promise((resolver) => setTimeout(resolver, 300));

/**
 * A tela de envio na prévia, com o envio simulado. A fila de exemplo não tem
 * os arquivos de verdade: cada item ganha aqui um `File` vazio no lugar, para
 * o "Tentar de novo" ter o que mandar.
 *
 * `falhaNoMeio`: o nome de um arquivo que falha na primeira tentativa, no
 * meio da barra, e vai bem no "Tentar de novo".
 */
export function EnvioDaPrevia({
  lojas,
  lojaId,
  estadoInicial,
  falhaNoMeio,
}: {
  lojas: OpcaoDeLoja[];
  lojaId: string;
  estadoInicial?: EstadoInicialDoEnvio;
  falhaNoMeio?: string;
}) {
  const jaFalhou = useRef(false);
  const arquivos = new Map(
    (estadoInicial?.fila ?? []).map((item) => [
      item.id,
      new File([], item.nome),
    ]),
  );

  const enviar: EnviarArquivo = (arquivo, _destino, opcoes) => {
    const falhar = !jaFalhou.current && arquivo.name === falhaNoMeio;
    if (falhar) jaFalhou.current = true;
    return simularEnvio(opcoes, falhar);
  };

  return (
    <TelaDeEnvio
      lojas={lojas}
      lojaId={lojaId}
      enviar={enviar}
      fechar={simularFechamento}
      estadoInicial={{ ...estadoInicial, arquivos }}
    />
  );
}
