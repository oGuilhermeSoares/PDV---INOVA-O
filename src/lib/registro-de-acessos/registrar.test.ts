import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  registrarArquivoAberto,
  registrarLogin,
} from "@/lib/registro-de-acessos/registrar";
import { criarRegistroEmMemoria } from "@/testes/registro-de-acessos-em-memoria";

const AGORA = new Date("2026-12-02T15:00:00Z");
const arquivo = {
  associadoId: "assoc-1",
  itemId: "item-1",
  nome: "Foto.jpg",
  acao: "abriu" as const,
};

describe("registrarLogin", () => {
  test("grava só o CNPJ, sem pontuação", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarLogin(reg, {
      associadoId: "assoc-1",
      cnpjUsado: "12.345.678/0001-90",
      em: AGORA,
    });
    expect(reg.logins).toMatchObject([
      { associadoId: "assoc-1", cnpjUsado: "12345678000190", em: AGORA },
    ]);
  });

  test("guarda o CNPJ alfanumérico em maiúsculas", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarLogin(reg, {
      associadoId: "a",
      cnpjUsado: "12.abc.345/01de-35",
    });
    expect(reg.logins[0].cnpjUsado).toBe("12ABC34501DE35");
  });

  test("falha do gravador não lança e deixa uma linha de log sem dados", async () => {
    const reg = criarRegistroEmMemoria();
    reg.falhar = true;
    const log = vi.fn();
    await expect(
      registrarLogin(
        reg,
        { associadoId: "assoc-1", cnpjUsado: "12345678000190" },
        log,
      ),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    const linha = String(log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toEqual({
      evento: "registro-de-acesso-falhou",
      tipo: "login",
      erro: "Error",
    });
    expect(linha).not.toContain("assoc-1");
    expect(linha).not.toContain("12345678000190");
    expect(linha).not.toContain("banco fora do ar");
  });
});

describe("registrarArquivoAberto", () => {
  test("grava o acesso com o nome e a hora", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarArquivoAberto(reg, arquivo, { agora: AGORA });
    expect(reg.arquivos).toMatchObject([{ ...arquivo, em: AGORA }]);
  });

  test("duas aberturas em 10 minutos viram uma", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarArquivoAberto(reg, arquivo, { agora: AGORA });
    await registrarArquivoAberto(reg, arquivo, {
      agora: new Date(AGORA.getTime() + 9 * 60_000),
    });
    expect(reg.arquivos).toHaveLength(1);
  });

  test("depois de 10 minutos, grava de novo", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarArquivoAberto(reg, arquivo, { agora: AGORA });
    await registrarArquivoAberto(reg, arquivo, {
      agora: new Date(AGORA.getTime() + 10 * 60_000 + 1),
    });
    expect(reg.arquivos).toHaveLength(2);
  });

  test("ações diferentes não se anulam", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarArquivoAberto(reg, arquivo, { agora: AGORA });
    await registrarArquivoAberto(
      reg,
      { ...arquivo, acao: "baixou" },
      { agora: AGORA },
    );
    expect(reg.arquivos.map((a) => a.acao)).toEqual(["abriu", "baixou"]);
  });

  test("associados diferentes têm janelas separadas", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarArquivoAberto(reg, arquivo, { agora: AGORA });
    await registrarArquivoAberto(
      reg,
      { ...arquivo, associadoId: "assoc-2" },
      { agora: AGORA },
    );
    expect(reg.arquivos).toHaveLength(2);
  });

  test("a janela pode ser trocada", async () => {
    const reg = criarRegistroEmMemoria();
    await registrarArquivoAberto(reg, arquivo, {
      agora: AGORA,
      janelaMs: 1000,
    });
    await registrarArquivoAberto(reg, arquivo, {
      agora: new Date(AGORA.getTime() + 2000),
      janelaMs: 1000,
    });
    expect(reg.arquivos).toHaveLength(2);
  });

  test("falha não lança, e o log não leva id, nome nem mensagem", async () => {
    const reg = criarRegistroEmMemoria();
    reg.falhar = true;
    const log = vi.fn();
    await expect(
      registrarArquivoAberto(reg, arquivo, { agora: AGORA }, log),
    ).resolves.toBeUndefined();
    const linha = String(log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toEqual({
      evento: "registro-de-acesso-falhou",
      tipo: "arquivo",
      erro: "Error",
    });
    for (const segredo of ["assoc-1", "item-1", "Foto.jpg", "fora do ar"]) {
      expect(linha).not.toContain(segredo);
    }
  });
});
