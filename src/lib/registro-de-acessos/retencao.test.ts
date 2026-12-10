import { describe, expect, test } from "vitest";

import {
  dataDeCorte,
  limparAcessosAntigos,
} from "@/lib/registro-de-acessos/retencao";
import { criarRegistroEmMemoria } from "@/testes/registro-de-acessos-em-memoria";

const iso = (d: Date) => d.toISOString();

describe("dataDeCorte", () => {
  test("12 meses atrás, no mesmo dia e hora", () => {
    expect(iso(dataDeCorte(new Date("2026-12-02T15:00:00Z"), 12))).toBe(
      "2025-12-02T15:00:00.000Z",
    );
  });

  test("atravessa o ano", () => {
    expect(iso(dataDeCorte(new Date("2026-02-10T00:00:00Z"), 3))).toBe(
      "2025-11-10T00:00:00.000Z",
    );
  });

  test("dia que não existe no mês de destino vai para o fim do mês", () => {
    expect(iso(dataDeCorte(new Date("2026-03-31T10:00:00Z"), 1))).toBe(
      "2026-02-28T10:00:00.000Z",
    );
    expect(iso(dataDeCorte(new Date("2026-08-31T10:00:00Z"), 2))).toBe(
      "2026-06-30T10:00:00.000Z",
    );
  });

  test("ano bissexto", () => {
    expect(iso(dataDeCorte(new Date("2024-03-31T10:00:00Z"), 1))).toBe(
      "2024-02-29T10:00:00.000Z",
    );
    expect(iso(dataDeCorte(new Date("2024-02-29T10:00:00Z"), 12))).toBe(
      "2023-02-28T10:00:00.000Z",
    );
    expect(iso(dataDeCorte(new Date("2028-02-29T10:00:00Z"), 48))).toBe(
      "2024-02-29T10:00:00.000Z",
    );
  });
});

describe("limparAcessosAntigos", () => {
  test("apaga só o que passou do prazo e devolve a contagem", async () => {
    const reg = criarRegistroEmMemoria();
    const agora = new Date("2026-12-02T15:00:00Z");
    const login = (em: string) =>
      reg.gravarLogin({ associadoId: "a", cnpjUsado: "1", em: new Date(em) });
    await login("2025-12-02T14:59:59Z");
    await login("2025-12-02T15:00:00Z");
    await reg.gravarArquivo({
      associadoId: "a",
      itemId: "i",
      nome: "f",
      acao: "abriu",
      em: new Date("2024-01-01T00:00:00Z"),
    });
    expect(await limparAcessosAntigos(reg, agora, 12)).toBe(2);
    expect(reg.logins).toHaveLength(1);
    expect(reg.arquivos).toHaveLength(0);
  });
});
