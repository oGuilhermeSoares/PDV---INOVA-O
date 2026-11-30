import { describe, expect, test, vi } from "vitest";

import { manterTelaAcesa } from "@/components/envio/telaAcesa";

const esperar = () => new Promise((r) => setTimeout(r, 0));

/** Um `navigator.wakeLock` e um `document` falsos, para o Node. */
function ambiente({ nega = false } = {}) {
  const sentinelas: { released: boolean; release: () => Promise<void> }[] = [];
  const request = vi.fn(async (tipo?: string) => {
    expect(tipo).toBe("screen");
    if (nega) throw new DOMException("sem bateria", "NotAllowedError");
    const sentinela = {
      released: false,
      release: vi.fn(async () => {
        sentinela.released = true;
      }),
    };
    sentinelas.push(sentinela);
    return sentinela as unknown as WakeLockSentinel;
  });
  const ouvintes = new Set<() => void>();
  const documento = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: vi.fn((_: string, f: () => void) => ouvintes.add(f)),
    removeEventListener: vi.fn((_: string, f: () => void) =>
      ouvintes.delete(f),
    ),
  };
  const mudarVisibilidade = (estado: DocumentVisibilityState) => {
    documento.visibilityState = estado;
    // O navegador solta o pedido quando a aba some.
    if (estado === "hidden") sentinelas.forEach((s) => (s.released = true));
    ouvintes.forEach((f) => f());
  };
  return {
    navegador: { wakeLock: { request } },
    documento: documento as unknown as Document,
    request,
    sentinelas,
    ouvintes,
    mudarVisibilidade,
  };
}

describe("manterTelaAcesa", () => {
  test("pede a tela acesa e libera ao terminar", async () => {
    const a = ambiente();
    const liberar = manterTelaAcesa(a.navegador, a.documento);
    await esperar();
    expect(a.request).toHaveBeenCalledTimes(1);
    expect(a.sentinelas[0].released).toBe(false);

    liberar();
    expect(a.sentinelas[0].release).toHaveBeenCalledTimes(1);
    expect(a.ouvintes.size).toBe(0);
  });

  test("pede de novo quando a aba volta a ficar visível", async () => {
    const a = ambiente();
    const liberar = manterTelaAcesa(a.navegador, a.documento);
    await esperar();
    a.mudarVisibilidade("hidden");
    await esperar();
    expect(a.request).toHaveBeenCalledTimes(1);
    a.mudarVisibilidade("visible");
    await esperar();
    expect(a.request).toHaveBeenCalledTimes(2);
    liberar();
    expect(a.sentinelas[1].release).toHaveBeenCalledTimes(1);
  });

  test("liberado antes de o pedido voltar: devolve na hora", async () => {
    const a = ambiente();
    const liberar = manterTelaAcesa(a.navegador, a.documento);
    liberar();
    await esperar();
    expect(a.sentinelas[0].release).toHaveBeenCalledTimes(1);
  });

  test("pedido negado não quebra nada", async () => {
    const a = ambiente({ nega: true });
    const liberar = manterTelaAcesa(a.navegador, a.documento);
    await esperar();
    expect(a.request).toHaveBeenCalledTimes(1);
    expect(() => liberar()).not.toThrow();
  });

  test("sem suporte, não faz nada", () => {
    const a = ambiente();
    const liberar = manterTelaAcesa({}, a.documento);
    expect(a.documento.addEventListener).not.toHaveBeenCalled();
    expect(() => liberar()).not.toThrow();
  });

  test("pedidos simultâneos geram uma sentinela só (sem vazar uma presa)", async () => {
    const a = ambiente();
    const sentinelas: { released: boolean; release: () => Promise<void> }[] =
      [];
    let resolver!: () => void;
    const request = vi.fn(
      () =>
        new Promise<WakeLockSentinel>((resolve) => {
          resolver = () => {
            const s = {
              released: false,
              release: vi.fn(async () => {
                s.released = true;
              }),
            };
            sentinelas.push(s);
            resolve(s as unknown as WakeLockSentinel);
          };
        }),
    );
    const liberar = manterTelaAcesa({ wakeLock: { request } }, a.documento);

    // Enquanto o primeiro pedido não volta, a aba pisca visível duas vezes.
    a.mudarVisibilidade("visible");
    a.mudarVisibilidade("visible");
    await esperar();
    expect(request).toHaveBeenCalledTimes(1);

    resolver();
    await esperar();
    expect(sentinelas).toHaveLength(1);

    liberar();
    expect(sentinelas[0].release).toHaveBeenCalledTimes(1);
  });
});
