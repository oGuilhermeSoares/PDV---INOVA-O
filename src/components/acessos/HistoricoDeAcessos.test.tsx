import { describe, expect, test } from "vitest";

import { HistoricoDeAcessos } from "@/components/acessos/HistoricoDeAcessos";
import { UltimoAcesso } from "@/components/acessos/UltimoAcesso";
import type { ItemDoHistorico } from "@/lib/registro-de-acessos/historico";
import { formatarUltimoAcesso } from "@/lib/registro-de-acessos/ultimo-acesso";
import { renderizar } from "@/testes/renderizar";

function item(sobrescrever: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return {
    id: "a1",
    acao: "abriu",
    enviadoEm: "2026-12-02T14:00:00.000Z",
    quando: "02/12/2026 11:00",
    quandoRelativo: "há 1 hora",
    descricao: "Abriu foto.jpg",
    arquivo: "foto.jpg",
    ...sobrescrever,
  };
}

const login = item({
  id: "l1",
  acao: "entrou",
  descricao: "Entrou no portal com o CNPJ 12.345.678/0001-90",
  arquivo: null,
});

describe("HistoricoDeAcessos", () => {
  test("sem itens, mostra o estado vazio", () => {
    const html = renderizar(<HistoricoDeAcessos itens={[]} />);
    expect(html).toContain("Nenhum acesso ainda");
    expect(html).not.toContain("<table");
  });

  test("mostra o título, a descrição, o arquivo e a data", () => {
    const html = renderizar(<HistoricoDeAcessos itens={[item()]} />);
    expect(html).toContain("Histórico de acessos");
    expect(html).toContain("<bdi>foto.jpg</bdi>");
    expect(html).toContain("02/12/2026 11:00");
    expect(html).toContain("há 1 hora");
  });

  test("o nome do arquivo vai num <bdi>, separado da descrição do celular", () => {
    const html = renderizar(<HistoricoDeAcessos itens={[item()]} />);
    expect(html).toContain("<bdi>foto.jpg</bdi>");
    // No celular a descrição não leva o nome do arquivo na mesma string.
    expect(html).not.toContain("Abriu foto.jpg");
    expect(html.match(/<bdi>foto\.jpg<\/bdi>/g)).toHaveLength(2);
  });

  test("os três selos: Entrou, Abriu e Baixou", () => {
    const html = renderizar(
      <HistoricoDeAcessos
        itens={[
          login,
          item({ id: "b", acao: "abriu" }),
          item({ id: "c", acao: "baixou", descricao: "Baixou foto.jpg" }),
        ]}
      />,
    );
    expect(html).toContain(">Entrou<");
    expect(html).toContain(">Abriu<");
    expect(html).toContain(">Baixou<");
    expect(html).toContain("Entrou no portal com o CNPJ 12.345.678/0001-90");
  });

  test("a data vai num <time dateTime>", () => {
    const html = renderizar(<HistoricoDeAcessos itens={[item()]} />);
    expect(html).toContain('<time dateTime="2026-12-02T14:00:00.000Z"');
  });

  test("sem tempo relativo, mostra só a data", () => {
    const html = renderizar(
      <HistoricoDeAcessos itens={[item({ quandoRelativo: null })]} />,
    );
    expect(html).toContain("02/12/2026 11:00");
    expect(html).not.toContain("há ");
  });

  test("aceita outro título", () => {
    expect(
      renderizar(<HistoricoDeAcessos itens={[]} titulo="Acessos da loja" />),
    ).toContain("Acessos da loja");
  });

  test("indisponível, mesmo com itens: só o erro", () => {
    const html = renderizar(
      <HistoricoDeAcessos itens={[item()]} indisponivel />,
    );
    expect(html).toContain("Não foi possível carregar os acessos");
    expect(html).not.toContain("Nenhum acesso ainda");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<ul");
    expect(html).not.toContain("foto.jpg");
  });

  test("a tabela e a lista têm nome para o leitor de tela", () => {
    const html = renderizar(<HistoricoDeAcessos itens={[item()]} />);
    expect(html).toMatch(
      /<caption class="sr-only">Histórico de acessos<\/caption>/,
    );
    expect(html).toMatch(/<ul[^>]*aria-label="Histórico de acessos"/);
    expect(html).toContain(">Quando</th>");
    expect(html).toContain(">O que aconteceu</th>");
    expect(html).toContain(">Arquivo</th>");
  });

  test("a tabela some no celular e a lista no computador", () => {
    const html = renderizar(<HistoricoDeAcessos itens={[item()]} />);
    expect(html).toMatch(/class="[^"]*hidden[^"]*md:block[^"]*"/);
    expect(html).toMatch(/<ul[^>]*md:hidden/);
  });

  test("usa tokens: sem hex literal e sem elemento clicável falso", () => {
    const html = renderizar(
      <HistoricoDeAcessos
        itens={[login, item({ id: "b" }), item({ id: "c", acao: "baixou" })]}
      />,
    );
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/\[#/);
    expect(html).not.toContain("onclick");
  });
});

describe("UltimoAcesso", () => {
  const AGORA = new Date("2026-12-02T15:00:00Z");

  test("mostra a data num <time> e o relativo", () => {
    const html = renderizar(
      <UltimoAcesso
        valor={formatarUltimoAcesso(new Date("2026-12-02T13:00:00Z"), AGORA)}
      />,
    );
    expect(html).toContain('<time dateTime="2026-12-02T13:00:00.000Z"');
    expect(html).toContain("02/12/2026 10:00");
    expect(html).toContain("há 2 horas");
  });

  test("depois de 30 dias, só a data", () => {
    const html = renderizar(
      <UltimoAcesso
        valor={formatarUltimoAcesso(new Date("2026-09-01T15:00:00Z"), AGORA)}
      />,
    );
    expect(html).toContain("01/09/2026 12:00");
    expect(html).not.toContain("há ");
  });

  test("sem acesso: Nunca acessou, sem <time>", () => {
    const html = renderizar(
      <UltimoAcesso valor={formatarUltimoAcesso(null, AGORA)} />,
    );
    expect(html).toContain("Nunca acessou");
    expect(html).not.toContain("<time");
  });

  test("sem o valor (leitura indisponível): um traço com texto para o leitor de tela", () => {
    const html = renderizar(<UltimoAcesso valor={undefined} />);
    expect(html).toContain("indisponível");
    expect(html).not.toContain("Nunca acessou");
  });

  test("usa tokens", () => {
    const html = renderizar(
      <UltimoAcesso
        valor={formatarUltimoAcesso(new Date("2026-12-02T13:00:00Z"), AGORA)}
      />,
    );
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
