import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

// Teste de arquitetura (card #26): toda rota de `/arquivos` é montada por
// `criarRotasDeArquivo`, que passa por `conferirAcessoAoItem` e, nele, pela
// checagem da situação do associado. Uma rota nova que sirva arquivo sem passar
// por ali (e esquecer o helper) quebra este teste.
//
// Exceção conhecida (card #17): o zip da loja tem a própria porta de acesso
// (`criarGetDoZip`, com `ChecagemDeAcesso`), e não passa por `conferirAcessoAoItem`.
// Quando o #10/#12 ligarem essa porta, ela precisa negar o associado suspenso
// (`exigirAssociadoAtivo`, card #26); até lá, a rota responde 503.

const RAIZ = fileURLToPath(new URL("../../app/arquivos", import.meta.url));

const ROTA_DO_ZIP = "lojas/[lojaId]/zip/route.ts";

function rotas(): string[] {
  return (readdirSync(RAIZ, { recursive: true }) as string[])
    .map((c) => String(c).replaceAll("\\", "/"))
    .filter((c) => c.endsWith("/route.ts") || c === "route.ts");
}

describe("rotas de /arquivos", () => {
  test("existem as quatro rotas conhecidas", () => {
    expect(rotas().sort()).toEqual([
      "[itemId]/baixar/route.ts",
      "[itemId]/miniatura/route.ts",
      "[itemId]/ver/route.ts",
      ROTA_DO_ZIP,
    ]);
  });

  test.each(rotas().filter((c) => c !== ROTA_DO_ZIP))(
    "%s usa criarRotasDeArquivo",
    (caminho) => {
      const fonte = readFileSync(join(RAIZ, caminho), "utf-8");
      expect(fonte).toContain("criarRotasDeArquivo(");
    },
  );

  test("a rota do zip usa criarGetDoZip (porta própria, card #17)", () => {
    const fonte = readFileSync(join(RAIZ, ROTA_DO_ZIP), "utf-8");
    expect(fonte).toContain("criarGetDoZip(");
  });
});

describe("a checagem da situação", () => {
  test("conferirAcessoAoItem chama exigirAssociadoAtivo no ramo do associado", () => {
    const fonte = readFileSync(
      fileURLToPath(new URL("./conferir-acesso.ts", import.meta.url)),
      "utf-8",
    );
    expect(fonte).toContain("exigirAssociadoAtivo(");
    // Antes de qualquer chamada ao Graph.
    expect(fonte.indexOf("exigirAssociadoAtivo(")).toBeLessThan(
      fonte.indexOf("deps.armazenamento"),
    );
  });
});
