import { describe, expect, test } from "vitest";

import { nomeDoErro } from "@/lib/aviso-automatico/nome-do-erro";

describe("nomeDoErro", () => {
  test("devolve só o nome do erro, nunca a mensagem", () => {
    expect(nomeDoErro(new TypeError("senha=123"))).toBe("TypeError");
    expect(nomeDoErro(new Error("x"))).toBe("Error");
  });

  test("valor que não é Error vira o tipo, sem o conteúdo", () => {
    expect(nomeDoErro("boom")).toBe("string");
    expect(nomeDoErro(null)).toBe("object");
    expect(nomeDoErro(undefined)).toBe("undefined");
    expect(nomeDoErro(42)).toBe("number");
  });
});
