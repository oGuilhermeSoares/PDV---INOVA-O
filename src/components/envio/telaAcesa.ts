import { useEffect } from "react";

type Navegador = { wakeLock?: Pick<WakeLock, "request"> };
type Documento = Pick<
  Document,
  "visibilityState" | "addEventListener" | "removeEventListener"
>;

/**
 * Pede ao navegador para não apagar a tela (Screen Wake Lock), e devolve a
 * função que libera. É melhor esforço: sem suporte ou com o pedido negado
 * (bateria fraca, aba escondida), segue sem. O navegador solta o pedido
 * quando a aba some; ao voltar a ficar visível, ele é feito de novo.
 */
export function manterTelaAcesa(
  navegador: Navegador,
  documento: Documento,
): () => void {
  const wakeLock = navegador.wakeLock;
  if (!wakeLock || typeof wakeLock.request !== "function") return () => {};

  let ativo = true;
  let sentinela: WakeLockSentinel | null = null;

  function soltar(alvo: WakeLockSentinel) {
    if (alvo.released) return;
    alvo.release().catch(() => {});
  }

  // O pedido em andamento: dois pedidos ao mesmo tempo (a aba piscando visível)
  // geravam duas sentinelas, e a primeira ficava presa depois de liberar.
  let emAndamento: Promise<void> | null = null;

  function pedir(): Promise<void> {
    if (!ativo || documento.visibilityState !== "visible") {
      return Promise.resolve();
    }
    if (sentinela && !sentinela.released) return Promise.resolve();
    if (emAndamento) return emAndamento;
    emAndamento = (async () => {
      try {
        const nova = await wakeLock!.request("screen");
        // Liberado enquanto o pedido ia: devolve na hora.
        if (!ativo) soltar(nova);
        else sentinela = nova;
      } catch {
        // Sem permissão ou sem bateria: a tela pode apagar, o envio segue.
      } finally {
        emAndamento = null;
      }
    })();
    return emAndamento;
  }

  function aoMudarVisibilidade() {
    if (documento.visibilityState === "visible") void pedir();
  }

  documento.addEventListener("visibilitychange", aoMudarVisibilidade);
  void pedir();

  return () => {
    ativo = false;
    documento.removeEventListener("visibilitychange", aoMudarVisibilidade);
    if (sentinela) soltar(sentinela);
    sentinela = null;
  };
}

/** Mantém a tela acesa enquanto `ativa`. */
export function useTelaAcesa(ativa: boolean) {
  useEffect(() => {
    if (!ativa) return;
    return manterTelaAcesa(navigator, document);
  }, [ativa]);
}
