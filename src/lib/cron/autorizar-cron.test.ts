import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { segredoConfere, tokenDoCabecalho } from "@/lib/cron/autorizar-cron";

const pedido = (autorizacao?: string) =>
  new Request("http://localhost/api/cron/qualquer", {
    headers: autorizacao === undefined ? {} : { authorization: autorizacao },
  });

describe("tokenDoCabecalho", () => {
  test("lê o token do esquema Bearer, sem diferenciar maiúsculas", () => {
    expect(tokenDoCabecalho(pedido("Bearer abc123"))).toBe("abc123");
    expect(tokenDoCabecalho(pedido("bearer abc123"))).toBe("abc123");
    expect(tokenDoCabecalho(pedido("  BEARER   abc123  "))).toBe("abc123");
  });

  test.each([undefined, "", "Bearer ", "abc123", "Basic abc123", "Bearer a b"])(
    "sem token válido (%s): null",
    (cabecalho) => {
      expect(tokenDoCabecalho(pedido(cabecalho))).toBeNull();
    },
  );
});

describe("segredoConfere", () => {
  const segredo = "segredo-do-cron-1234567890-abcdefghij";

  test("confere só com o segredo exato", () => {
    expect(segredoConfere(segredo, segredo)).toBe(true);
    expect(segredoConfere(`${segredo}x`, segredo)).toBe(false);
    expect(segredoConfere(segredo.slice(0, -1), segredo)).toBe(false);
    expect(segredoConfere("", segredo)).toBe(false);
    expect(segredoConfere(segredo.toUpperCase(), segredo)).toBe(false);
  });
});
