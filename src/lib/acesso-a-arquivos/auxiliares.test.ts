import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import { itemIdValido } from "@/lib/acesso-a-arquivos/item-id";
import {
  ehNavegacao,
  urlDeLogin,
  voltarSeguro,
} from "@/lib/acesso-a-arquivos/login";
import { tamanhoDaMiniatura } from "@/lib/acesso-a-arquivos/miniatura";
import { urlDoArquivo } from "@/lib/acesso-a-arquivos/urls";

describe("itemIdValido", () => {
  test("aceita ids do Graph", () => {
    for (const id of ["01ABC", "b!x-Y_z.1", "a".repeat(256)]) {
      expect(itemIdValido(id)).toBe(true);
    }
  });

  test("recusa o que viraria caminho ou não é texto", () => {
    for (const id of [
      "",
      "a/b",
      "a b",
      "a:b",
      "..\\x",
      "a%2Fb",
      ".",
      "..",
      "a".repeat(257),
      "ação",
      "a\nb",
      null,
      undefined,
      42,
    ]) {
      expect(itemIdValido(id)).toBe(false);
    }
  });
});

describe("urlDoArquivo", () => {
  test("monta as rotas protegidas", () => {
    expect(urlDoArquivo("01ABC", "ver")).toBe("/arquivos/01ABC/ver");
    expect(urlDoArquivo("01ABC", "baixar")).toBe("/arquivos/01ABC/baixar");
    expect(urlDoArquivo("01ABC", "miniatura", "grande")).toBe(
      "/arquivos/01ABC/miniatura?tamanho=grande",
    );
    expect(urlDoArquivo("01ABC", "miniatura")).toBe(
      "/arquivos/01ABC/miniatura",
    );
  });

  test("escapa o id", () => {
    expect(urlDoArquivo("a b/c", "ver")).toBe("/arquivos/a%20b%2Fc/ver");
  });
});

describe("tamanhoDaMiniatura", () => {
  test("traduz, com media como padrão", () => {
    expect(tamanhoDaMiniatura(null)).toBe("medium");
    expect(tamanhoDaMiniatura("pequena")).toBe("small");
    expect(tamanhoDaMiniatura("media")).toBe("medium");
    expect(tamanhoDaMiniatura("grande")).toBe("large");
  });

  test("valor desconhecido vira null", () => {
    for (const v of ["", "small", "Grande", "toString", "__proto__"]) {
      expect(tamanhoDaMiniatura(v)).toBeNull();
    }
  });
});

describe("ehNavegacao", () => {
  const com = (cabecalhos: Record<string, string>) =>
    new Request("http://localhost/x", { headers: cabecalhos });

  test("Sec-Fetch-Mode manda, quando existe", () => {
    expect(ehNavegacao(com({ "sec-fetch-mode": "navigate" }))).toBe(true);
    expect(
      ehNavegacao(com({ "sec-fetch-mode": "no-cors", accept: "text/html" })),
    ).toBe(false);
  });

  test("sem ele, vale o Accept de HTML", () => {
    expect(ehNavegacao(com({ accept: "text/html,*/*" }))).toBe(true);
    expect(ehNavegacao(com({ accept: "image/*" }))).toBe(false);
    expect(ehNavegacao(com({}))).toBe(false);
  });

  test("Accept */* (vídeo) e Accept vazio não são navegação", () => {
    expect(ehNavegacao(com({ accept: "*/*" }))).toBe(false);
    expect(
      ehNavegacao(com({ accept: "video/webm,video/*;q=0.9,*/*;q=0.5" })),
    ).toBe(false);
    expect(ehNavegacao(com({ accept: "" }))).toBe(false);
  });
});

describe("login: voltar", () => {
  test("a URL de login leva de volta ao arquivo", () => {
    expect(urlDeLogin("01ABC", "ver")).toBe(
      "/entrar?voltar=%2Farquivos%2F01ABC%2Fver",
    );
  });

  test("voltarSeguro aceita só ver e baixar de um item válido", () => {
    expect(voltarSeguro("/arquivos/01ABC/ver")).toBe("/arquivos/01ABC/ver");
    expect(voltarSeguro("/arquivos/01ABC/baixar")).toBe(
      "/arquivos/01ABC/baixar",
    );
    expect(voltarSeguro("/arquivos/a%21b/ver")).toBe("/arquivos/a%21b/ver");
  });

  test("voltarSeguro recusa tudo o mais", () => {
    for (const v of [
      null,
      undefined,
      "",
      "/",
      "/admin",
      "//evil.example",
      "https://evil.example/arquivos/x/ver",
      "/arquivos/x/miniatura",
      "/arquivos/x/ver?a=1",
      "/arquivos/x/ver/extra",
      "/arquivos//ver",
      "/arquivos/a%2Fb/ver",
      "/arquivos/%2e%2e/ver",
      "/arquivos/a%/ver",
      "/arquivos/x/ver#y",
      "/arquivos/x\\y/ver",
      "/arquivos/lojas/x/ver",
    ]) {
      expect(voltarSeguro(v)).toBeNull();
    }
  });
});
