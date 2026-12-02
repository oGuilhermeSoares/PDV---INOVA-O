import { describe, expect, test } from "vitest";

import {
  LIMITE_DO_ASSUNTO,
  LIMITE_NOMES_NO_AVISO,
  modeloAvisoEnvioEquipe,
} from "@/lib/email/modelos/aviso-envio-equipe";
import type { DadosDoAviso } from "@/lib/envios/portas";

const LINK =
  "https://farmaciasassociadas.sharepoint.com/sites/SELLOUTEOPERAESDEPDV/Shared%20Documents/Fotos%20Depois";

function dados(sobrescrever: Partial<DadosDoAviso> = {}): DadosDoAviso {
  return {
    loja: "Drogaria Jumalti - Caxias do Sul",
    secao: "Fotos depois",
    arquivos: [
      ...Array.from({ length: 12 }, (_, i) => ({
        nome: `foto-${i + 1}.jpg`,
        tamanhoBytes: 2_000_000,
      })),
      { nome: "gondola.mp4", tamanhoBytes: 40_000_000 },
    ],
    // 17:32 UTC = 14:32 em Brasília
    enviadoEm: new Date("2026-11-25T17:32:00Z"),
    linkPasta: LINK,
    ...sobrescrever,
  };
}

describe("modeloAvisoEnvioEquipe", () => {
  test("usa a frase do card no assunto", () => {
    expect(modeloAvisoEnvioEquipe(dados()).assunto).toBe(
      "Drogaria Jumalti - Caxias do Sul enviou 12 fotos e 1 vídeo para Fotos depois",
    );
  });

  test("tem loja, seção, quantidades, horário de Brasília e link, no HTML e no texto", () => {
    const { html, texto } = modeloAvisoEnvioEquipe(dados());
    for (const corpo of [html, texto]) {
      expect(corpo).toContain("Drogaria Jumalti - Caxias do Sul");
      expect(corpo).toContain("Fotos depois");
      expect(corpo).toContain("12 fotos e 1 vídeo");
      expect(corpo).toContain("64 MB");
      expect(corpo).toContain("25/11/2026 14:32");
    }
    expect(texto).toContain(LINK);
    expect(html).toContain(`href="${LINK}"`);
  });

  test("a versão em texto não tem HTML", () => {
    expect(modeloAvisoEnvioEquipe(dados()).texto).not.toMatch(/<[a-z!/]/i);
  });

  test("escapa nomes vindos do associado", () => {
    const { html } = modeloAvisoEnvioEquipe(
      dados({
        loja: "Loja <b>X</b>",
        arquivos: [
          { nome: '<img src=x onerror="alert(1)">.jpg', tamanhoBytes: 1 },
        ],
      }),
    );
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>X</b>");
    expect(html).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;.jpg",
    );
  });

  test(`lista até ${LIMITE_NOMES_NO_AVISO} nomes e resume o resto`, () => {
    const arquivos = Array.from({ length: 25 }, (_, i) => ({
      nome: `f${i + 1}.jpg`,
      tamanhoBytes: 1,
    }));
    const { texto } = modeloAvisoEnvioEquipe(dados({ arquivos }));
    expect(texto).toContain("- f20.jpg");
    expect(texto).not.toContain("- f21.jpg");
    expect(texto).toContain("- e mais 5 arquivos");
  });

  test.each([
    "http://x.sharepoint.com/a",
    "https://sharepoint.com.evil.com/a",
    "https://sharepoint.com/a",
    "https://evil.com@x.sharepoint.com.evil.com/",
    "https://x.sharepoint.com.:443/",
    "https://münchen.sharepoint.com/",
    "https://user:senha@x.sharepoint.com/a",
    "https://user@x.sharepoint.com/a",
    "https://x.sharepoint.com:8443/a",
    "https://a.b.sharepoint.com/a",
    "https://x.sharepoint.com/a\nBcc: x@y.com",
    "javascript:alert(1)",
    "não é url",
  ])("recusa o link hostil %j", (linkPasta) => {
    expect(() => modeloAvisoEnvioEquipe(dados({ linkPasta }))).toThrow();
  });

  test("aceita o servidor do SharePoint em maiúsculas", () => {
    expect(() =>
      modeloAvisoEnvioEquipe(
        dados({ linkPasta: "https://X.SharePoint.com/a" }),
      ),
    ).not.toThrow();
  });

  test("loja com quebra de linha não forja cabeçalho no assunto", () => {
    const { assunto, texto } = modeloAvisoEnvioEquipe(
      dados({ loja: "Loja\r\nBcc: x@y.com" }),
    );
    expect(assunto).not.toMatch(/[\r\n]/);
    expect(assunto).toContain("Loja Bcc: x@y.com enviou");
    expect(texto).not.toContain("Loja\r\nBcc");
    expect(texto).not.toMatch(/^Bcc:/m);
  });

  test("nome de arquivo com quebra de linha não forja linha no texto", () => {
    const { texto } = modeloAvisoEnvioEquipe(
      dados({
        arquivos: [{ nome: "a.jpg\nAbrir: https://evil.com", tamanhoBytes: 1 }],
      }),
    );
    expect(texto).toContain("- a.jpg Abrir: https://evil.com");
    expect(texto).not.toMatch(/^Abrir:/m);
  });

  test("caracteres de direção do texto (RLO) são removidos", () => {
    const { assunto, texto, html } = modeloAvisoEnvioEquipe(
      dados({
        loja: "Loja\u202Eatsop",
        arquivos: [{ nome: "foto\u202Egpj.exe", tamanhoBytes: 1 }],
      }),
    );
    for (const corpo of [assunto, texto, html]) {
      expect(corpo).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/);
    }
  });

  test("HTML hostil na loja e no nome vira texto, sem tags", () => {
    const { html } = modeloAvisoEnvioEquipe(
      dados({
        loja: 'A"&<b>',
        arquivos: [{ nome: "<img src=x onerror=1>.jpg", tamanhoBytes: 1 }],
      }),
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("A&quot;&amp;&lt;b&gt;");
    expect(html).toContain("&lt;img src=x onerror=1&gt;.jpg");
  });

  test("o assunto é cortado em 150 caracteres, com reticências", () => {
    const { assunto } = modeloAvisoEnvioEquipe(
      dados({ loja: "Loja ".repeat(60) }),
    );
    expect(Array.from(assunto)).toHaveLength(LIMITE_DO_ASSUNTO);
    expect(assunto.endsWith("…")).toBe(true);
  });

  test.each([
    [20, null],
    [21, "e mais 1 arquivo"],
    [22, "e mais 2 arquivos"],
  ])("com %i arquivos, a linha de resto é %j", (total, resto) => {
    const arquivos = Array.from({ length: total }, (_, i) => ({
      nome: `f${i + 1}.jpg`,
      tamanhoBytes: 1,
    }));
    const { texto, html } = modeloAvisoEnvioEquipe(dados({ arquivos }));
    expect(texto).toContain("- f20.jpg");
    expect(texto).not.toContain("- f21.jpg");
    if (resto) {
      expect(texto).toContain(`- ${resto}`);
      expect(html).toContain(`<li>${resto}</li>`);
    } else {
      expect(texto).not.toContain("e mais");
    }
  });

  test("mostra só os selos do que veio (sem '0 vídeos')", () => {
    const { html } = modeloAvisoEnvioEquipe(
      dados({
        arquivos: [
          { nome: "a.jpg", tamanhoBytes: 1 },
          { nome: "b.jpg", tamanhoBytes: 1 },
        ],
      }),
    );
    expect(html).toContain(">2 fotos</span>");
    expect(html).not.toMatch(/\d+ vídeos?<\/span>/);
  });

  test("recusa envio sem arquivos", () => {
    expect(() => modeloAvisoEnvioEquipe(dados({ arquivos: [] }))).toThrow();
  });
});
