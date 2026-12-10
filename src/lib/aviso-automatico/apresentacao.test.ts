import { describe, expect, test } from "vitest";

import {
  formatarDataEHora,
  formatarHora,
  textoDoPendente,
} from "@/lib/aviso-automatico/apresentacao";

describe("formatarDataEHora e formatarHora", () => {
  test("usam o horário de Brasília", () => {
    expect(formatarDataEHora("2026-12-09T11:10:00Z")).toBe("09/12/2026 08:10");
    expect(formatarHora("2026-12-09T17:10:00Z")).toBe("14:10");
  });

  test("meia-noite aparece como 00:00, não 24:00", () => {
    expect(formatarHora("2026-12-09T03:00:00Z")).toBe("00:00");
  });
});

describe("textoDoPendente", () => {
  test("um arquivo, no singular", () => {
    expect(
      textoDoPendente({ arquivos: 1, avisoEm: "2026-12-09T17:10:00Z" }),
    ).toBe("1 arquivo novo aguardando; o aviso sai por volta das 14:10.");
  });

  test("vários arquivos, no plural", () => {
    expect(
      textoDoPendente({ arquivos: 3, avisoEm: "2026-12-09T17:10:00Z" }),
    ).toBe("3 arquivos novos aguardando; o aviso sai por volta das 14:10.");
  });
});

describe("data inválida não derruba a tela", () => {
  test("devolve um travessão", () => {
    expect(formatarDataEHora("lixo")).toBe("—");
    expect(formatarHora("")).toBe("—");
  });

  test("o pendente some a hora, mas continua dizendo quantos", () => {
    expect(textoDoPendente({ arquivos: 2, avisoEm: "lixo" })).toBe(
      "2 arquivos novos aguardando.",
    );
  });
});
