import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

// Teste de arquitetura (card #26): toda rota de `/arquivos` é montada por
// `criarRotasDeArquivo`, que passa por `conferirAcessoAoItem` e, nele, pela
// checagem da situação do associado. Uma rota nova que sirva arquivo sem passar
// por ali (e esquecer o helper) quebra este teste.
//
// Exceções conhecidas: o zip da loja (card #17) e o envio (card #20) têm portas
// de acesso próprias (`criarGetDoZip` e `criarRotasDeEnvio`, com a sua
// `ChecagemDeAcesso`) e não passam por `conferirAcessoAoItem`. Quando o #10/#12
// ligarem essas portas, elas precisam negar o associado suspenso
// (`exigirAssociadoAtivo`, card #26); até lá, as rotas respondem 503.

const RAIZ = fileURLToPath(new URL("../../app/arquivos", import.meta.url));

const ROTA_DO_ZIP = "lojas/[lojaId]/zip/route.ts";
const ROTAS_DO_ENVIO = [
  "lojas/[lojaId]/envios/concluir/route.ts",
  "lojas/[lojaId]/envios/fechar/route.ts",
  "lojas/[lojaId]/envios/route.ts",
];
const COM_PORTA_PROPRIA = [ROTA_DO_ZIP, ...ROTAS_DO_ENVIO];

function rotas(): string[] {
  return (readdirSync(RAIZ, { recursive: true }) as string[])
    .map((c) => String(c).replaceAll("\\", "/"))
    .filter((c) => c.endsWith("/route.ts") || c === "route.ts");
}

describe("rotas de /arquivos", () => {
  test("existem as rotas conhecidas", () => {
    expect(rotas().sort()).toEqual(
      [
        "[itemId]/baixar/route.ts",
        "[itemId]/miniatura/route.ts",
        "[itemId]/ver/route.ts",
        ...COM_PORTA_PROPRIA,
      ].sort(),
    );
  });

  test.each(rotas().filter((c) => !COM_PORTA_PROPRIA.includes(c)))(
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

  test.each(ROTAS_DO_ENVIO)(
    "%s usa criarRotasDeEnvio (porta própria, card #20)",
    (caminho) => {
      const fonte = readFileSync(join(RAIZ, caminho), "utf-8");
      expect(fonte).toContain("criarRotasDeEnvio(");
    },
  );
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
