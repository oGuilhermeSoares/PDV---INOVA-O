import { describe, expect, test, vi } from "vitest";

import { GradeDeFotos } from "@/components/loja/GradeDeFotos";
import { ItemDeArquivo } from "@/components/loja/ItemDeArquivo";
import { SecaoDaLoja } from "@/components/loja/SecaoDaLoja";
import { TelaDaLoja } from "@/components/loja/TelaDaLoja";
import { Visualizador } from "@/components/loja/Visualizador";
import type { ArquivoDaLoja, SecaoDaLoja as Secao } from "@/lib/loja";
import { renderizar } from "@/testes/renderizar";

// O "Tentar de novo" usa o roteador do Next, que não existe fora do app.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

// Card #11: o que a área do associado mostra de verdade (com `url`).

const arquivo = (nome: string, id = `id-${nome}`): ArquivoDaLoja => ({
  id,
  nome,
  atualizadoEm: "2026-10-28T12:00:00-03:00",
  url: `/arquivos/${id}/ver`,
});

const visualizar = (a: ArquivoDaLoja, aberto = true) =>
  renderizar(
    <Visualizador
      arquivos={[a]}
      indice={0}
      aoMudar={() => {}}
      aberto={aberto}
      aoFechar={() => {}}
    />,
  );

describe("Visualizador", () => {
  test("foto comum usa a rota /ver", () => {
    const html = visualizar(arquivo("Foto.jpg", "f1"));
    expect(html).toContain('src="/arquivos/f1/ver"');
  });

  test("HEIC usa a miniatura grande, que é JPEG", () => {
    const html = visualizar(arquivo("IMG_1.HEIC", "h1"));
    expect(html).toContain('src="/arquivos/h1/miniatura?tamanho=grande"');
    expect(html).not.toContain("/arquivos/h1/ver");
  });

  test("vídeo toca na página: controls, playsinline e só os metadados", () => {
    const html = visualizar(arquivo("Vídeo.mp4", "v1"));
    expect(html).toMatch(/<video[^>]*src="\/arquivos\/v1\/ver"/);
    expect(html).toMatch(/<video[^>]* controls=""/);
    expect(html).toMatch(/<video[^>]* playsinline=""/i);
    expect(html).toMatch(/<video[^>]* preload="metadata"/);
  });

  test("fechado, não carrega nada: nem img nem video com src", () => {
    for (const nome of ["Foto.jpg", "IMG.HEIC", "Vídeo.mp4"]) {
      const html = visualizar(arquivo(nome, "z9"), false);
      expect(html).not.toContain('src="/arquivos/');
      expect(html).not.toContain("<img");
      expect(html).not.toContain("<video");
    }
  });

  test("a área da mídia deixa a rolagem vertical com o navegador", () => {
    expect(visualizar(arquivo("Foto.jpg"))).toContain("touch-pan-y");
  });

  test("sem url, avisa que o arquivo não está disponível", () => {
    const html = visualizar({ ...arquivo("Foto.jpg"), url: undefined });
    expect(html).toContain("Este arquivo ainda não está disponível.");
  });
});

describe("ItemDeArquivo", () => {
  test("o PDF abre em outra aba, sem dar acesso à janela de origem", () => {
    const html = renderizar(
      <ItemDeArquivo arquivo={arquivo("Assessoria.pdf", "p1")} />,
    );
    expect(html).toContain('href="/arquivos/p1/ver"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener"');
  });

  test("HEIC e HEIF soltos numa lista são baixados, não abertos", () => {
    const html = renderizar(
      <ItemDeArquivo arquivo={arquivo("IMG_1.HEIC", "h1")} />,
    );
    expect(html).toContain('href="/arquivos/h1/baixar"');
    expect(html).toContain(">Baixar<");
    expect(html).not.toContain("_blank");
  });

  test("vídeo solto abre em outra aba", () => {
    const html = renderizar(
      <ItemDeArquivo arquivo={arquivo("VID.MOV", "m1")} />,
    );
    expect(html).toContain('href="/arquivos/m1/ver"');
    expect(html).toContain('target="_blank"');
  });

  test("a planilha baixa na mesma aba", () => {
    const html = renderizar(
      <ItemDeArquivo arquivo={arquivo("Produtos.xlsx", "x1")} />,
    );
    expect(html).toContain('href="/arquivos/x1/baixar"');
    expect(html).not.toContain("_blank");
  });
});

describe("GradeDeFotos", () => {
  test("a foto usa a miniatura; o vídeo também, com o play por cima", () => {
    const html = renderizar(
      <GradeDeFotos
        arquivos={[arquivo("a.jpg", "a"), arquivo("v.mp4", "v")]}
      />,
    );
    expect(html).toContain("/arquivos/a/miniatura?tamanho=media");
    expect(html).toContain("/arquivos/v/miniatura?tamanho=media");
    expect(html).toContain("Abrir vídeo v.mp4, 2 de 2");
  });
});

describe("SecaoDaLoja de fotos com arquivo que não é mídia", () => {
  const secao = (nomes: string[]): Secao => ({
    id: "antes",
    titulo: "Fotos e vídeos: antes",
    tipo: "fotos",
    vazia: "Nada.",
    arquivos: nomes.map((n) => arquivo(n)),
  });

  test("o PDF vai para a lista e não para a grade", () => {
    const s = secao(["Foto.jpg", "Planta.pdf"]);
    const html = renderizar(
      <SecaoDaLoja secao={s}>
        <GradeDeFotos arquivos={[s.arquivos[0]]} />
      </SecaoDaLoja>,
    );
    expect(html).toContain("Abrir Planta.pdf");
    expect(html).toContain("Abrir foto Foto.jpg");
    expect(html).not.toContain("Abrir foto Planta.pdf");
  });

  test("foto + PDF: a lista tem border-t, separada da grade, e nenhuma classe cola", () => {
    const s = secao(["Foto.jpg", "Planta.pdf"]);
    const html = renderizar(
      <SecaoDaLoja secao={s}>
        <GradeDeFotos arquivos={[s.arquivos[0]]} />
      </SecaoDaLoja>,
    );
    expect(html).toContain("border-t");
    expect(html).not.toContain("px-6border");
    expect(html).toMatch(/class="[^"]*sm:px-6 border-t/);
  });

  test("só PDF: sem grade, só a lista", () => {
    const s = secao(["Planta.pdf"]);
    const html = renderizar(
      <SecaoDaLoja secao={s}>
        <GradeDeFotos arquivos={[]} />
      </SecaoDaLoja>,
    );
    expect(html).toContain("Abrir Planta.pdf");
    expect(html).not.toContain('<ul class="grid');
  });
});

describe("TelaDaLoja", () => {
  const loja = { id: "l1", nome: "Drogaria Jumalti - Caxias do Sul" };

  test("sem enviarHref, o botão de envio some", () => {
    const html = renderizar(
      <TelaDaLoja
        loja={loja}
        lojas={[{ ...loja, href: "/loja/l1" }]}
        secoes={[]}
      />,
    );
    expect(html).not.toContain("Enviar fotos e vídeos");
  });

  test("nenhum endereço do SharePoint ou do Graph na tela", () => {
    const html = renderizar(
      <TelaDaLoja
        loja={loja}
        lojas={[{ ...loja, href: "/loja/l1" }]}
        secoes={[
          {
            id: "relatorios",
            titulo: "Relatórios",
            tipo: "documentos",
            vazia: "",
            arquivos: [arquivo("Assessoria.pdf", "p1")],
          },
        ]}
      />,
    );
    expect(html).not.toContain("https://");
    expect(html.toLowerCase()).not.toContain("sharepoint");
    expect(html).toContain("/arquivos/p1/ver");
  });
});
