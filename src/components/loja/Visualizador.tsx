// Sem "use client": só a GradeDeFotos (que já é cliente) usa este componente,
// e as funções nas props não atravessam a fronteira do servidor.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ImageIcon,
  Play,
  X,
} from "lucide-react";

import { buttonStyles } from "@/components/ui/Button";
import { urlDoArquivo } from "@/lib/acesso-a-arquivos/urls";
import {
  indiceVizinho,
  modoDeExibicao,
  passoDaTecla,
  passoDoArraste,
  posicao,
  type ArquivoDaLoja,
} from "@/lib/loja";

const botaoRedondo =
  "flex size-12 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/16";

/**
 * As fotos e os vídeos de uma seção em tela cheia, um de cada vez. Abre por
 * cima da página (`<dialog>` nativo: prende o foco, fecha com Esc e devolve o
 * foco à miniatura). Troca com as setas da tela, as do teclado ou arrastando
 * o dedo para o lado. O nome e a posição ("3 de 16") são anunciados a cada
 * troca.
 */
export function Visualizador({
  arquivos,
  indice,
  aoMudar,
  aberto,
  aoFechar,
}: {
  arquivos: ArquivoDaLoja[];
  indice: number;
  aoMudar: (indice: number) => void;
  aberto: boolean;
  aoFechar: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const inicioDoToque = useRef<{ x: number; y: number } | null>(null);
  // Os arquivos que o navegador não conseguiu mostrar (formato ou rede).
  const [falhas, setFalhas] = useState<ReadonlySet<string>>(new Set());
  const idDoNome = useId();
  const total = arquivos.length;
  const atual = arquivos[indice];

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);

  if (!atual) return null;

  const modo = modoDeExibicao(atual.nome);
  const falhou = falhas.has(atual.id);
  const marcarFalha = () => setFalhas((antes) => new Set(antes).add(atual.id));
  const ir = (passo: 1 | -1) => aoMudar(indiceVizinho(indice, total, passo));

  function aoTeclar(evento: KeyboardEvent<HTMLDialogElement>) {
    // No vídeo, as setas avançam e voltam o próprio vídeo.
    if (evento.target instanceof HTMLVideoElement) return;
    const passo = passoDaTecla(evento.key);
    if (passo) ir(passo);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={idDoNome}
      data-tela-cheia=""
      onClose={aoFechar}
      onKeyDown={aoTeclar}
      onTouchStart={(evento) => {
        // Dois dedos (zoom) e toque num botão ou link não são um arraste.
        const toque = evento.touches[0];
        const emControle =
          evento.target instanceof Element &&
          evento.target.closest("button, a") !== null;
        inicioDoToque.current =
          evento.touches.length === 1 && toque && !emControle
            ? { x: toque.clientX, y: toque.clientY }
            : null;
      }}
      onTouchEnd={(evento) => {
        const inicio = inicioDoToque.current;
        const fim = evento.changedTouches[0];
        inicioDoToque.current = null;
        if (!inicio || !fim || evento.touches.length > 0) return;
        if (evento.target instanceof HTMLVideoElement) return;
        const passo = passoDoArraste(
          fim.clientX - inicio.x,
          fim.clientY - inicio.y,
        );
        if (passo) ir(passo);
      }}
      className="superficie-escura bg-petroleo-950 backdrop:bg-petroleo-950 m-0 h-dvh max-h-none w-full max-w-none p-0 text-white open:flex open:flex-col"
    >
      <div className="flex items-start gap-3 px-4 pt-3 sm:px-6 sm:pt-4">
        <div aria-live="polite" className="min-w-0 flex-1 py-1.5">
          <p id={idDoNome} className="text-corpo font-semibold wrap-anywhere">
            {atual.nome}
          </p>
          <p className="text-apoio text-white/72">{posicao(indice, total)}</p>
        </div>
        <button
          type="button"
          aria-label="Fechar"
          onClick={aoFechar}
          className={botaoRedondo}
        >
          <X aria-hidden="true" className="size-6" />
        </button>
      </div>

      {/* touch-pan-y: o dedo na horizontal troca de foto; na vertical, rola. */}
      <div className="relative flex min-h-0 flex-1 touch-pan-y items-center justify-center px-4 pt-2 pb-20 sm:px-20 sm:pb-8">
        {!aberto ? null : !atual.url ? (
          <div className="flex flex-col items-center gap-3 text-center text-white/72">
            {modo === "video" ? (
              <Play aria-hidden="true" className="size-12" />
            ) : (
              <ImageIcon aria-hidden="true" className="size-12" />
            )}
            <p className="text-corpo max-w-xs">
              Este arquivo ainda não está disponível.
            </p>
          </div>
        ) : falhou || modo === "pdf" || modo === "baixar" ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-4 text-center text-white/72"
          >
            <ImageIcon aria-hidden="true" className="size-12" />
            <p className="text-corpo max-w-xs">
              Não foi possível mostrar este arquivo aqui.
            </p>
            <a
              href={urlDoArquivo(atual.id, "baixar")}
              className={buttonStyles({ variant: "secondary", size: "sm" })}
            >
              <Download aria-hidden="true" className="size-4" />
              Baixar
            </a>
          </div>
        ) : modo === "video" ? (
          <video
            key={atual.id}
            src={urlDoArquivo(atual.id, "ver")}
            controls
            playsInline
            preload="metadata"
            onError={marcarFalha}
            className="max-h-full max-w-full rounded-lg"
          />
        ) : (
          // As fotos vêm de uma rota protegida (card #12). O otimizador de
          // imagens do Next guardaria cópias de arquivos privados. HEIC e HEIF
          // o navegador não abre: vão pela miniatura grande, que é JPEG.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={atual.id}
            src={
              modo === "foto-convertida"
                ? urlDoArquivo(atual.id, "miniatura", "grande")
                : urlDoArquivo(atual.id, "ver")
            }
            alt={atual.nome}
            onError={marcarFalha}
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        )}

        {total > 1 && (
          <>
            <button
              type="button"
              aria-label="Foto anterior"
              onClick={() => ir(-1)}
              className={`${botaoRedondo} absolute bottom-4 left-4 bg-white/8 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2`}
            >
              <ChevronLeft aria-hidden="true" className="size-6" />
            </button>
            <button
              type="button"
              aria-label="Próxima foto"
              onClick={() => ir(1)}
              className={`${botaoRedondo} absolute right-4 bottom-4 bg-white/8 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2`}
            >
              <ChevronRight aria-hidden="true" className="size-6" />
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
