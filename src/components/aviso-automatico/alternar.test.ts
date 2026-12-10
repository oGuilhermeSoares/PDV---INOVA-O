import { describe, expect, test, vi } from "vitest";

import {
  MENSAGEM_GENERICA,
  alternarAviso,
  type EstadoDoAviso,
} from "@/components/aviso-automatico/alternar";

const parado = (extra: Partial<EstadoDoAviso> = {}): EstadoDoAviso => ({
  ligado: true,
  salvando: false,
  alteracao: { em: null, por: null },
  ...extra,
});

describe("alternarAviso", () => {
  test("deu certo: troca o estado e guarda quem alterou e quando", async () => {
    const acao = vi.fn(async () => ({
      ok: true as const,
      ligado: false,
      alteradoEm: "2026-12-09T11:10:00Z",
      alteradoPor: "Camila",
    }));

    const novo = await alternarAviso(parado(), acao, "assoc-1");

    expect(acao).toHaveBeenCalledWith("assoc-1", false); // pede o contrário
    expect(novo).toEqual({
      ligado: false,
      salvando: false,
      erro: undefined,
      alteracao: { em: "2026-12-09T11:10:00Z", por: "Camila" },
    });
  });

  test("desligado pede para ligar", async () => {
    const acao = vi.fn(async () => ({
      ok: true as const,
      ligado: true,
      alteradoEm: "2026-12-09T11:10:00Z",
      alteradoPor: "Camila",
    }));
    const novo = await alternarAviso(parado({ ligado: false }), acao, "a");
    expect(acao).toHaveBeenCalledWith("a", true);
    expect(novo.ligado).toBe(true);
  });

  test("a ação recusou: volta como estava e mostra o erro dela", async () => {
    const antes = parado({
      alteracao: { em: "2026-12-01T10:00:00Z", por: "Ana" },
    });
    const novo = await alternarAviso(
      antes,
      async () => ({ ok: false, status: 401, erro: "Entre de novo." }),
      "a",
    );
    expect(novo).toEqual({ ...antes, salvando: false, erro: "Entre de novo." });
  });

  test("a ação lançou: erro genérico, sem a mensagem de quem lançou", async () => {
    const novo = await alternarAviso(
      parado(),
      async () => {
        throw new Error("senha=123");
      },
      "a",
    );
    expect(novo.erro).toBe(MENSAGEM_GENERICA);
    expect(JSON.stringify(novo)).not.toContain("senha");
    expect(novo.ligado).toBe(true);
    expect(novo.salvando).toBe(false);
  });

  test("duplo clique: enquanto salva, não chama a ação de novo", async () => {
    const acao = vi.fn();
    const estado = parado({ salvando: true });
    const novo = await alternarAviso(estado, acao, "a");
    expect(acao).not.toHaveBeenCalled();
    expect(novo).toBe(estado);
  });
});
