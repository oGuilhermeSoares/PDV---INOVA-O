import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

// Teste de arquitetura (card #26): toda rota de `/arquivos` é montada por
// `criarRotasDeArquivo`, que passa por `conferirAcessoAoItem` e, nele, pela
// checagem da situação do associado. Uma rota nova que sirva arquivo sem passar
// por ali (e esquecer o helper) quebra este teste.

const RAIZ = fileURLToPath(new URL("../../app/arquivos", import.meta.url));

function rotas(): string[] {
  return (readdirSync(RAIZ, { recursive: true }) as string[])
    .map((c) => String(c).replaceAll("\\", "/"))
    .filter((c) => c.endsWith("/route.ts") || c === "route.ts");
}

describe("rotas de /arquivos", () => {
  test("existem as três rotas conhecidas", () => {
    expect(rotas().sort()).toEqual([
      "[itemId]/baixar/route.ts",
      "[itemId]/miniatura/route.ts",
      "[itemId]/ver/route.ts",
    ]);
  });

  test.each(rotas())("%s usa criarRotasDeArquivo", (caminho) => {
    const fonte = readFileSync(join(RAIZ, caminho), "utf-8");
    expect(fonte).toContain("criarRotasDeArquivo(");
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
