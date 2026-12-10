import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { CORES, contraste } from "@/lib/cores";
import { modeloAvisoEnvioEquipe } from "@/lib/email/modelos/aviso-envio-equipe";
import { COR } from "@/lib/email/modelos/layout";

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const PASTA = join(process.cwd(), "src/lib/email/modelos");

describe("as cores do e-mail", () => {
  test("não há hex literal no código-fonte do layout nem do modelo", () => {
    for (const arquivo of ["layout.ts", "aviso-envio-equipe.ts"]) {
      const fonte = readFileSync(join(PASTA, arquivo), "utf8");
      // `&#10003;` e `&#8594;` são entidades HTML, não cores.
      expect(fonte.replace(/&#\d+;/g, "").match(HEX) ?? []).toEqual([]);
    }
  });

  test("todo hex do HTML gerado existe em CORES", () => {
    const { html } = modeloAvisoEnvioEquipe({
      loja: "Loja",
      secao: "Fotos antes",
      arquivos: [{ nome: "a.jpg", tamanhoBytes: 1 }],
      enviadoEm: new Date("2026-11-25T17:32:00Z"),
      linkPasta: "https://x.sharepoint.com/pasta",
    });
    const validos = new Set(
      Object.values(CORES).map((hex) => hex.toLowerCase()),
    );
    const achados = (html.replace(/&#\d+;/g, "").match(HEX) ?? []).map((h) =>
      h.toLowerCase(),
    );
    expect(achados.length).toBeGreaterThan(0);
    for (const hex of achados) expect(validos).toContain(hex);
  });

  test.each([
    ["texto sobre branco", COR.texto, COR.branco],
    ["texto suave sobre branco", COR.textoSuave, COR.branco],
    ["link sobre branco", COR.link, COR.branco],
    ["link sobre o selo claro", COR.link, COR.primaryLight],
    ["texto escuro sobre o botão primary", COR.tinta, COR.primary],
    ["seta primary sobre o círculo escuro", COR.primary, COR.tinta],
    ["branco sobre o topo petróleo", COR.branco, COR.heroFim],
    ["branco sobre o topo petróleo (início)", COR.branco, COR.heroInicio],
    [
      "branco sobre o topo petróleo (fim do degradê)",
      COR.branco,
      COR.heroBrilho,
    ],
    ["texto suave do topo sobre petróleo", COR.heroTextoSuave, COR.heroFim],
    ["destaque sobre petróleo", COR.laranja, COR.heroFim],
    ["branco sobre o selo escuro", COR.branco, COR.seloFundo],
    ["rodapé sobre o fundo", COR.textoSuave, COR.fundo],
  ])("contraste de %s é de pelo menos 4,5:1", (_nome, texto, fundo) => {
    expect(contraste(texto, fundo)).toBeGreaterThanOrEqual(4.5);
  });
});
