"use client";

import { useId, useRef, useState } from "react";
import clsx from "clsx";
import { BellOff, BellRing, LoaderCircle } from "lucide-react";

import { Aviso, RegiaoDeAviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import {
  formatarDataEHora,
  textoDoPendente,
} from "@/lib/aviso-automatico/apresentacao";
import {
  alternarAviso,
  type EstadoDoAviso,
} from "@/components/aviso-automatico/alternar";
import type { AcaoDoInterruptor } from "@/lib/aviso-automatico/preferencia";

/**
 * O interruptor "Aviso automático de material novo", na tela do associado no
 * admin. A ação vem por prop (a server action na página, uma simulada na
 * prévia e nos testes). O estado só muda depois que a ação responde: se falhar,
 * o interruptor fica como estava e o erro aparece ao lado.
 */
export function InterruptorDoAviso({
  associadoId,
  ligado: ligadoInicial,
  alteradoEm: alteradoEmInicial = null,
  alteradoPor: alteradoPorInicial = null,
  pendente = null,
  ultimoAviso = null,
  acao,
  indisponivel = false,
  erroInicial,
}: {
  associadoId: string;
  ligado: boolean;
  /** ISO da última alteração; vazio enquanto ninguém mexeu (vale ligado). */
  alteradoEm?: string | null;
  /** Quem alterou, como a equipe reconhece (nome, não e-mail). */
  alteradoPor?: string | null;
  /** O lote aberto: quantos arquivos esperam e a hora prevista do aviso (ISO). */
  pendente?: { arquivos: number; avisoEm: string } | null;
  ultimoAviso?: { em: string; destino: "associado" | "equipe" } | null;
  acao: AcaoDoInterruptor;
  /** O armazenamento do aviso ainda não está ligado. */
  indisponivel?: boolean;
  erroInicial?: string;
}) {
  const rotuloId = useId();
  const ajudaId = useId();
  const [estado, setEstado] = useState<EstadoDoAviso>({
    ligado: ligadoInicial,
    salvando: false,
    erro: erroInicial,
    alteracao: { em: alteradoEmInicial, por: alteradoPorInicial },
  });
  // Pedido em andamento, para o duplo clique no mesmo instante.
  const emAndamento = useRef(false);

  // Se a página mandar outro estado (depois de recarregar), vale o da página.
  const [daPagina, setDaPagina] = useState({
    ligadoInicial,
    alteradoEmInicial,
    alteradoPorInicial,
  });
  if (
    daPagina.ligadoInicial !== ligadoInicial ||
    daPagina.alteradoEmInicial !== alteradoEmInicial ||
    daPagina.alteradoPorInicial !== alteradoPorInicial
  ) {
    setDaPagina({ ligadoInicial, alteradoEmInicial, alteradoPorInicial });
    setEstado({
      ligado: ligadoInicial,
      salvando: false,
      alteracao: { em: alteradoEmInicial, por: alteradoPorInicial },
    });
  }

  const { ligado, salvando, erro, alteracao } = estado;

  async function alternar() {
    // `aria-disabled` mantém o foco no botão, então o clique é barrado aqui.
    if (emAndamento.current || indisponivel) return;
    emAndamento.current = true;
    setEstado({ ...estado, salvando: true, erro: undefined });
    const novo = await alternarAviso(
      { ...estado, salvando: false },
      acao,
      associadoId,
    );
    emAndamento.current = false;
    setEstado(novo);
  }

  const Icone = ligado ? BellRing : BellOff;
  const mostraPendente = ligado && pendente !== null && pendente.arquivos > 0;
  const temDetalhes = mostraPendente || ultimoAviso !== null || alteracao.em;

  return (
    <Card>
      <div className="flex flex-wrap items-start gap-4">
        <span
          className={clsx(
            "flex size-12 shrink-0 items-center justify-center rounded-xl",
            ligado
              ? "bg-primary-light text-primary-strong"
              : "bg-gray-100 text-gray-600",
          )}
        >
          <Icone aria-hidden="true" className="size-6" />
        </span>

        <div className="min-w-56 flex-1">
          <h3
            id={rotuloId}
            className="font-titulo text-destaque font-semibold tracking-tight text-gray-900"
          >
            Aviso automático de material novo
          </h3>
          <p id={ajudaId} className="text-apoio mt-1 text-gray-600">
            Quando a equipe sobe arquivos novos na pasta da loja, um e-mail só
            junta tudo e sai depois de um tempo sem novidade.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={ligado}
          aria-labelledby={rotuloId}
          aria-describedby={ajudaId}
          aria-busy={salvando || undefined}
          aria-disabled={salvando || indisponivel || undefined}
          onClick={alternar}
          className="text-apoio flex min-h-11 shrink-0 items-center gap-3 rounded-full font-semibold text-gray-900 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
        >
          <span
            aria-hidden="true"
            className={clsx(
              "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors motion-reduce:transition-none",
              ligado ? "bg-primary-strong" : "bg-gray-500",
            )}
          >
            <span
              className={clsx(
                "absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none",
                ligado && "translate-x-5",
              )}
            />
          </span>
          <span className="min-w-[5.5rem] text-left">
            {salvando ? (
              <span className="inline-flex items-center gap-1.5">
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 animate-spin motion-reduce:animate-none"
                />
                Salvando
              </span>
            ) : ligado ? (
              "Ligado"
            ) : (
              "Desligado"
            )}
          </span>
        </button>
      </div>

      {indisponivel && (
        <Aviso tom="atencao" className="mt-4">
          O aviso automático está indisponível agora. Tente de novo mais tarde.
        </Aviso>
      )}

      <RegiaoDeAviso
        aviso={erro ? { tom: "erro", texto: erro } : null}
        className="mt-4"
      />

      {temDetalhes && (
        <dl className="text-apoio mt-4 space-y-1 text-gray-700">
          {mostraPendente && pendente && (
            <div>
              <dt className="sr-only">Pendente</dt>
              <dd className="font-semibold text-gray-900">
                {textoDoPendente(pendente)}
              </dd>
            </div>
          )}
          {ultimoAviso && (
            <div>
              <dt className="inline font-semibold">Último aviso: </dt>
              <dd className="inline">
                {formatarDataEHora(ultimoAviso.em)}, para{" "}
                {ultimoAviso.destino === "equipe" ? "a equipe" : "o associado"}.
              </dd>
            </div>
          )}
          {alteracao.em && (
            <div>
              <dt className="inline font-semibold">Alterado por último: </dt>
              <dd className="inline">
                {alteracao.por ? `${alteracao.por}, ` : ""}
                {formatarDataEHora(alteracao.em)}.
              </dd>
            </div>
          )}
        </dl>
      )}
    </Card>
  );
}
