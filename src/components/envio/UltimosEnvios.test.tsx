import { describe, expect, test } from "vitest";

import { UltimosEnvios } from "@/components/envio/UltimosEnvios";
import type { ItemListaEnvio } from "@/lib/envios/ultimos-envios";
import { renderizar } from "@/testes/renderizar";

function item(sobrescrever: Partial<ItemListaEnvio> = {}): ItemListaEnvio {
  return {
    id: "envio-1",
    enviadoEm: "2026-11-26T13:00:00.000Z",
    quando: "26/11/2026 10:00",
    quandoRelativo: "há 2 horas",
    lojaId: "loja-1",
    loja: "Drogaria Jumalti",
    secao: "Fotos depois",
    quantidades: "12 fotos e 1 vídeo",
    tamanho: "74 MB",
    aviso: "avisado",
    ...sobrescrever,
  };
}

describe("UltimosEnvios", () => {
  test("sem envios, mostra o estado vazio", () => {
    const html = renderizar(<UltimosEnvios envios={[]} />);
    expect(html).toContain("Nenhum envio ainda");
    expect(html).not.toContain("<table");
  });

  test("mostra seção, quantidades, tamanho e a data", () => {
    const html = renderizar(<UltimosEnvios envios={[item()]} />);
    expect(html).toContain("Últimos envios");
    expect(html).toContain("Fotos depois");
    expect(html).toContain("12 fotos e 1 vídeo");
    expect(html).toContain("74 MB");
    expect(html).toContain("26/11/2026 10:00");
    expect(html).toContain("há 2 horas");
  });

  test("a data vai num <time dateTime>", () => {
    const html = renderizar(<UltimosEnvios envios={[item()]} />);
    expect(html).toContain('<time dateTime="2026-11-26T13:00:00.000Z"');
  });

  test("sem tempo relativo, mostra só a data", () => {
    const html = renderizar(
      <UltimosEnvios envios={[item({ quandoRelativo: null })]} />,
    );
    expect(html).toContain("26/11/2026 10:00");
    expect(html).not.toContain("há ");
  });

  test("os dois selos: 'Equipe avisada' e 'Aviso pendente'", () => {
    const html = renderizar(
      <UltimosEnvios
        envios={[
          item({ id: "a", aviso: "avisado" }),
          item({ id: "b", aviso: "pendente" }),
        ]}
      />,
    );
    expect(html).toContain("Equipe avisada");
    expect(html).toContain("Aviso pendente");
  });

  test("com uma loja só, não repete o nome da loja", () => {
    const html = renderizar(
      <UltimosEnvios envios={[item(), item({ id: "b" })]} />,
    );
    expect(html).not.toContain("Drogaria Jumalti");
    expect(html).not.toContain(">Loja</th>");
  });

  test("com mais de uma loja, mostra o nome da loja", () => {
    const html = renderizar(
      <UltimosEnvios
        envios={[
          item(),
          item({ id: "b", lojaId: "loja-2", loja: "Farmácia Geral" }),
        ]}
      />,
    );
    expect(html).toContain(">Loja</th>");
    expect(html).toContain("Drogaria Jumalti");
    expect(html).toContain("Farmácia Geral");
  });

  test("aceita outro título", () => {
    expect(
      renderizar(<UltimosEnvios envios={[]} titulo="Envios da loja" />),
    ).toContain("Envios da loja");
  });

  test("indisponível, mesmo com envios: só o erro, sem lista nem estado vazio", () => {
    const html = renderizar(<UltimosEnvios envios={[item()]} indisponivel />);
    expect(html).toContain("Não foi possível carregar os envios");
    expect(html).not.toContain("Nenhum envio ainda");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<ul");
    expect(html).not.toContain("12 fotos");
  });

  test("a tabela e a lista têm nome para o leitor de tela", () => {
    const html = renderizar(<UltimosEnvios envios={[item()]} />);
    expect(html).toMatch(/<caption class="sr-only">Últimos envios<\/caption>/);
    expect(html).toMatch(/<ul[^>]*aria-label="Últimos envios"/);
  });

  test("não sobra espaçador vazio no fim", () => {
    expect(renderizar(<UltimosEnvios envios={[item()]} />)).not.toContain(
      'class="h-2"',
    );
  });

  test("mostrarLoja força a coluna Loja mesmo com uma loja só", () => {
    const html = renderizar(<UltimosEnvios envios={[item()]} mostrarLoja />);
    expect(html).toContain(">Loja</th>");
    expect(html).toContain("Drogaria Jumalti");
  });

  test("mostrarLoja={false} esconde a coluna mesmo com duas lojas", () => {
    const html = renderizar(
      <UltimosEnvios
        envios={[item(), item({ id: "b", lojaId: "loja-2", loja: "Outra" })]}
        mostrarLoja={false}
      />,
    );
    expect(html).not.toContain(">Loja</th>");
  });

  test("usa tokens: sem hex literal nas classes", () => {
    const html = renderizar(
      <UltimosEnvios
        envios={[item(), item({ id: "b", aviso: "pendente", lojaId: "x" })]}
      />,
    );
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/\[#/);
  });
});
