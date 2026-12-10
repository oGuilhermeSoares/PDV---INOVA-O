import { describe, expect, test } from "vitest";

import { GradeDeFotos } from "@/components/loja/GradeDeFotos";
import { ItemDeArquivo } from "@/components/loja/ItemDeArquivo";
import { SecaoDaLoja } from "@/components/loja/SecaoDaLoja";
import { SeletorDeLoja } from "@/components/loja/SeletorDeLoja";
import { Visualizador } from "@/components/loja/Visualizador";
import { LIMITE_DO_ZIP_BYTES } from "@/lib/arquivos/limite-do-zip";
import type { ArquivoDaLoja, SecaoDaLoja as Secao } from "@/lib/loja";
import { renderizar } from "@/testes/renderizar";

const em = "2026-10-28T12:00:00-03:00";
const arquivo = (nome: string): ArquivoDaLoja => ({
  id: nome,
  nome,
  atualizadoEm: em,
  tamanho: 1_000_000,
});
const fotos = (n: number) =>
  Array.from({ length: n }, (_, i) => arquivo(`Foto ${i + 1}.jpeg`));

describe("SeletorDeLoja", () => {
  const lojas = [
    { id: "jumalti", nome: "Drogaria Jumalti", href: "/a" },
    { id: "geral", nome: "Farmácia Geral", href: "/b" },
  ];

  test("com uma loja só, não aparece", () => {
    expect(
      renderizar(<SeletorDeLoja lojas={lojas.slice(0, 1)} atual="jumalti" />),
    ).toBe("");
  });

  test("com duas lojas, lista as duas e marca a atual", () => {
    const html = renderizar(<SeletorDeLoja lojas={lojas} atual="jumalti" />);
    expect(html).toContain("Trocar loja");
    expect(html).toContain('href="/b"');
    expect(html).toMatch(/aria-current="page"[^>]*>[\s\S]*Drogaria Jumalti/);
  });
});

describe("ItemDeArquivo", () => {
  test("o PDF abre no navegador", () => {
    const html = renderizar(
      <ItemDeArquivo
        arquivo={arquivo("Assessoria GC - Jumauti Ltda (1).pdf")}
      />,
    );
    expect(html).toContain(">Abrir<");
    expect(html).toContain(
      'aria-label="Abrir Assessoria GC - Jumauti Ltda (1).pdf"',
    );
    expect(html).toContain("PDF · 28/10/2026");
  });

  test("a planilha é baixada", () => {
    const html = renderizar(
      <ItemDeArquivo
        arquivo={{
          ...arquivo("BRICK 2004 - PRODUTOS.xlsx"),
          id: "01BRICK",
          url: "https://sharepoint.example/brick.xlsx?tempauth=SEGREDO",
        }}
      />,
    );
    expect(html).toContain(">Baixar<");
    expect(html).toContain('download=""');
    expect(html).toContain('href="/arquivos/01BRICK/baixar"');
    expect(html).not.toContain("sharepoint");
    expect(html).not.toContain("SEGREDO");
  });

  test("o PDF com url abre pela rota protegida, nunca pelo SharePoint", () => {
    const html = renderizar(
      <ItemDeArquivo
        arquivo={{
          ...arquivo("Relatório.pdf"),
          id: "01PDF",
          url: "https://sharepoint.example/rel.pdf?tempauth=SEGREDO",
        }}
      />,
    );
    expect(html).toContain('href="/arquivos/01PDF/ver"');
    expect(html).not.toContain("sharepoint");
    expect(html).not.toContain("SEGREDO");
  });

  test("sem o arquivo de verdade (prévia), não baixa a página", () => {
    const html = renderizar(
      <ItemDeArquivo arquivo={arquivo("BRICK 2004 - PRODUTOS.xlsx")} />,
    );
    expect(html).not.toMatch(/\sdownload=/);
  });
});

describe("SecaoDaLoja", () => {
  const secao = (arquivos: ArquivoDaLoja[]): Secao => ({
    id: "estudo",
    titulo: "Estudo de mercado",
    tipo: "documentos",
    vazia: "Os estudos de mercado da sua loja aparecem aqui.",
    arquivos,
  });

  test("vazia, diz o que vai aparecer ali", () => {
    expect(renderizar(<SecaoDaLoja secao={secao([])} />)).toContain(
      "Os estudos de mercado da sua loja aparecem aqui.",
    );
  });

  test("cheia, mostra a data e a quantidade", () => {
    const uma = renderizar(<SecaoDaLoja secao={secao([arquivo("a.pdf")])} />);
    expect(uma).toContain("Atualizado em 28/10/2026");
    expect(uma).toContain("1 item");
    const quatro = renderizar(
      <SecaoDaLoja secao={secao(["a", "b", "c", "d"].map(arquivo))} />,
    );
    expect(quatro).toContain("4 itens");
  });

  test("com zipHref e arquivos, mostra o Baixar tudo da seção", () => {
    const html = renderizar(
      <SecaoDaLoja
        secao={secao([arquivo("a.pdf")])}
        zipHref="/arquivos/lojas/jumalti/zip?secao=estudo"
      />,
    );
    expect(html).toMatch(
      /<a[^>]*href="\/arquivos\/lojas\/jumalti\/zip\?secao=estudo"[^>]*download=""[^>]*aria-label="Baixar tudo de Estudo de mercado em .zip"[^>]*>[\s\S]*?Baixar tudo<\/a>/,
    );
  });

  test("grande demais para um zip: sem o link, com o aviso", () => {
    const grande = {
      ...arquivo("video.mp4"),
      tamanho: LIMITE_DO_ZIP_BYTES + 1,
    };
    const html = renderizar(
      <SecaoDaLoja secao={secao([grande])} zipHref="/zip?secao=estudo" />,
    );
    expect(html).not.toContain("Baixar tudo");
    expect(html).not.toContain("/zip?secao=estudo");
    expect(html).toContain(
      "Grande demais para um .zip. Baixe os arquivos um por um.",
    );
  });

  test("arquivo sem tamanho conhecido também não vira zip", () => {
    const html = renderizar(
      <SecaoDaLoja
        secao={secao([{ ...arquivo("a.pdf"), tamanho: undefined }])}
        zipHref="/zip"
      />,
    );
    expect(html).not.toContain("Baixar tudo");
    expect(html).toContain("Grande demais para um .zip");
  });

  test("sem zipHref ou sem arquivos, não tem Baixar tudo", () => {
    expect(
      renderizar(<SecaoDaLoja secao={secao([arquivo("a.pdf")])} />),
    ).not.toContain("Baixar tudo");
    expect(
      renderizar(<SecaoDaLoja secao={secao([])} zipHref="/zip" />),
    ).not.toContain("Baixar tudo");
  });
});

describe("GradeDeFotos", () => {
  test("mostra 6 miniaturas e o botão para ver todas", () => {
    const html = renderizar(<GradeDeFotos arquivos={fotos(16)} />);
    expect(html.match(/aria-label="Abrir foto /g)).toHaveLength(6);
    expect(html).toContain("Ver todas (16)");
  });

  test("com poucas fotos, não tem 'Ver todas'", () => {
    expect(renderizar(<GradeDeFotos arquivos={fotos(3)} />)).not.toContain(
      "Ver todas",
    );
  });

  test("com url, as miniaturas vêm da rota protegida", () => {
    const protegidas = fotos(2).map((f, i) => ({
      ...f,
      id: `01FOTO${i}`,
      url: `https://sharepoint.example/${i}.jpeg?tempauth=SEGREDO`,
    }));
    const html = renderizar(<GradeDeFotos arquivos={protegidas} />);
    expect(html).toContain('src="/arquivos/01FOTO0/miniatura?tamanho=media"');
    expect(html).toContain('src="/arquivos/01FOTO1/miniatura?tamanho=media"');
    expect(html).not.toContain("sharepoint");
    expect(html).not.toContain("SEGREDO");
  });

  test("sem url, não tem imagem nenhuma nem endereço de /arquivos", () => {
    const html = renderizar(<GradeDeFotos arquivos={fotos(2)} />);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("/arquivos/");
  });
});

describe("Visualizador", () => {
  test("tem os controles com nome e a posição", () => {
    const html = renderizar(
      <Visualizador
        arquivos={fotos(16)}
        indice={0}
        aberto={false}
        aoMudar={() => {}}
        aoFechar={() => {}}
      />,
    );
    for (const nome of ["Foto anterior", "Próxima foto", "Fechar"]) {
      expect(html).toContain(`aria-label="${nome}"`);
    }
    expect(html).toContain("1 de 16");
  });

  test("com url, a foto e o vídeo abrem pela rota protegida", () => {
    const arquivos = [
      {
        ...arquivo("Foto.jpeg"),
        id: "01FOTO",
        url: "https://sharepoint.example/foto.jpeg?tempauth=SEGREDO",
      },
      {
        ...arquivo("Video.mp4"),
        id: "01VIDEO",
        url: "https://sharepoint.example/video.mp4?tempauth=SEGREDO",
      },
    ];
    const abrir = (indice: number) =>
      renderizar(
        <Visualizador
          arquivos={arquivos}
          indice={indice}
          aberto
          aoMudar={() => {}}
          aoFechar={() => {}}
        />,
      );
    const foto = abrir(0);
    const video = abrir(1);
    expect(foto).toContain('src="/arquivos/01FOTO/ver"');
    expect(video).toContain('src="/arquivos/01VIDEO/ver"');
    for (const html of [foto, video]) {
      expect(html).not.toContain("sharepoint");
      expect(html).not.toContain("SEGREDO");
    }
  });

  test("sem url, volta ao aviso: nem <img> nem <video>, nada de /arquivos", () => {
    const abrir = (indice: number) =>
      renderizar(
        <Visualizador
          arquivos={[arquivo("Foto.jpeg"), arquivo("Video.mp4")]}
          indice={indice}
          aberto
          aoMudar={() => {}}
          aoFechar={() => {}}
        />,
      );
    for (const html of [abrir(0), abrir(1)]) {
      expect(html).toContain("Este arquivo ainda não está disponível.");
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<video");
      expect(html).not.toContain("/arquivos/");
    }
  });
});
