import { describe, expect, test, vi } from "vitest";

// As ações ficam em arquivos que importam `server-only`, que falha fora do
// servidor do Next; nos testes, vira vazio.
vi.mock("server-only", () => ({}));

import { BuscaDeAssociados } from "@/components/associados/BuscaDeAssociados";
import { CampoCnpj } from "@/components/associados/CampoCnpj";
import { DesativarAssociado } from "@/components/associados/DesativarAssociado";
import { FormularioDeAssociado } from "@/components/associados/FormularioDeAssociado";
import { FormularioDeLoja } from "@/components/associados/FormularioDeLoja";
import { ListaDeAssociados } from "@/components/associados/ListaDeAssociados";
import { LojasDoAssociado } from "@/components/associados/LojasDoAssociado";
import type { LojaCadastrada, ResumoDoAssociado } from "@/lib/cadastro/portas";
import { renderizar } from "@/testes/renderizar";

function resumo(parcial: Partial<ResumoDoAssociado> = {}): ResumoDoAssociado {
  return {
    id: "a1",
    nome: "Rede Jumauti",
    emails: ["dono@jumauti.com.br"],
    ativo: true,
    lojas: 2,
    pastaLigada: false,
    ultimoAcessoEm: null,
    criadoEm: new Date("2026-12-01T12:00:00Z"),
    desativadoEm: null,
    ...parcial,
  };
}

const loja = (id: string, razao: string, cnpj: string): LojaCadastrada => ({
  id,
  associadoId: "a1",
  cnpj,
  razaoSocial: razao,
  nomeFantasia: null,
  cidade: "Caxias do Sul",
});

describe("ListaDeAssociados", () => {
  test("mostra o nome, as lojas, os selos e o último acesso como traço", () => {
    const html = renderizar(<ListaDeAssociados associados={[resumo()]} />);
    expect(html).toContain("Rede Jumauti");
    expect(html).toContain("Sem pasta");
    expect(html).toContain("E-mail cadastrado");
    expect(html).toContain("Ativo");
    expect(html).toContain("—");
    expect(html).toContain('href="/admin/associados/a1"');
  });

  test("tem a tabela para o computador e os cartões para o celular", () => {
    const html = renderizar(<ListaDeAssociados associados={[resumo()]} />);
    expect(html).toMatch(/<div class="hidden [^"]*md:block"><table/);
    expect(html).toMatch(/<ul class="[^"]*md:hidden"/);
  });

  test("associado desativado, com pasta e sem e-mail", () => {
    const html = renderizar(
      <ListaDeAssociados
        associados={[
          resumo({ ativo: false, pastaLigada: true, emails: [], lojas: 1 }),
        ]}
      />,
    );
    expect(html).toContain("Desativado");
    expect(html).toContain("Pasta ligada");
    expect(html).toContain("Sem e-mail");
  });

  test("mostra o último acesso quando existe", () => {
    const html = renderizar(
      <ListaDeAssociados
        associados={[
          resumo({ ultimoAcessoEm: new Date("2026-11-30T15:30:00Z") }),
        ]}
      />,
    );
    expect(html).toContain("30/11/2026 12:30");
  });
});

describe("BuscaDeAssociados", () => {
  test("o formulário é GET e o campo se chama q", () => {
    const html = renderizar(<BuscaDeAssociados texto="" total={1} />);
    expect(html).toMatch(/<form[^>]*method="get"/);
    expect(html).toContain('name="q"');
    expect(html).toContain("Buscar");
    expect(html).not.toContain("Limpar busca");
    expect(html).toMatch(/<\/form><p role="status"/);
    expect(html).not.toContain("sm:pb-7");
  });

  test("com busca, oferece limpar", () => {
    const html = renderizar(<BuscaDeAssociados texto="jumauti" total={1} />);
    expect(html).toContain("Limpar busca");
    expect(html).toContain('value="jumauti"');
  });

  test("busca sem resultado: o estado vazio cita o texto buscado", () => {
    const html = renderizar(<ListaDeAssociados associados={[]} busca="zzz" />);
    expect(html).toContain("Nenhum associado encontrado para");
    expect(html).toContain("zzz");
  });

  test("sem nenhum cadastro: convida a cadastrar o primeiro", () => {
    const html = renderizar(<ListaDeAssociados associados={[]} />);
    expect(html).toContain("Nenhum associado cadastrado ainda.");
    expect(html).toContain('href="/admin/associados/novo"');
  });
});

describe("CampoCnpj", () => {
  test("mostra o CNPJ com a máscara", () => {
    const html = renderizar(
      <CampoCnpj id="cnpj" name="cnpj" defaultValue="11222333000181" />,
    );
    expect(html).toContain('value="11.222.333/0001-81"');
  });

  test("teclado com letras, maiúsculas e sem sugestões", () => {
    const html = renderizar(<CampoCnpj id="cnpj" name="cnpj" />);
    expect(html).toMatch(/inputmode="text"/i);
    expect(html).toMatch(/autocapitalize="characters"/i);
    expect(html).toMatch(/autocomplete="off"/i);
  });
});

describe("FormularioDeAssociado", () => {
  test("o cadastro novo pede o nome, os e-mails e a primeira loja", () => {
    const html = renderizar(<FormularioDeAssociado modo="novo" />);
    expect(html).toContain('name="nome"');
    expect(html).toContain('name="emails"');
    expect(html).toContain('name="cnpj"');
    expect(html).toContain('name="razaoSocial"');
    expect(html).toContain("Um por linha ou separados por vírgula");
    expect(html).toMatch(/data-regiao-de-aviso/);
  });

  test("o erro do CNPJ aparece junto do campo, com role alert", () => {
    const html = renderizar(
      <FormularioDeAssociado
        modo="novo"
        estadoInicial={{
          erros: {
            cnpj: "Este CNPJ não confere. Confira os números e digite de novo.",
          },
          valores: { cnpj: "11.222.333/0001-82" },
        }}
      />,
    );
    expect(html).toMatch(
      /<p id="cnpj-erro" role="alert"[^>]*>Este CNPJ não confere/,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('value="11.222.333/0001-82"');
  });

  test("editar traz o que está cadastrado e não pede loja", () => {
    const html = renderizar(
      <FormularioDeAssociado
        modo="editar"
        associadoId="a1"
        inicial={{ nome: "Rede Jumauti", emails: ["a@x.com", "b@x.com"] }}
      />,
    );
    expect(html).toContain('value="Rede Jumauti"');
    expect(html).toContain("a@x.com\nb@x.com");
    expect(html).toContain('name="associadoId"');
    expect(html).not.toContain('name="cnpj"');
  });
});

describe("FormularioDeLoja", () => {
  test("o erro da razão social tem role alert", () => {
    const html = renderizar(
      <FormularioDeLoja
        modo="adicionar"
        associadoId="a1"
        estadoInicial={{
          erros: { razaoSocial: "Informe a razão social da loja." },
        }}
      />,
    );
    expect(html).toMatch(
      /<p id="razaoSocial-erro" role="alert"[^>]*>Informe a razão social da loja\./,
    );
  });

  test("na edição o CNPJ é só leitura e não é enviado", () => {
    const html = renderizar(
      <FormularioDeLoja
        modo="editar"
        associadoId="a1"
        loja={loja("l1", "Drogaria Jumauti Ltda", "11222333000181")}
      />,
    );
    expect(html).toContain("11.222.333/0001-81");
    expect(html).toMatch(/readonly=""/i);
    expect(html).not.toContain('name="cnpj"');
    expect(html).toContain('name="lojaId"');
    expect(html).toContain('value="Drogaria Jumauti Ltda"');
  });
});

describe("LojasDoAssociado", () => {
  const lojas = [
    loja("l1", "Drogaria Jumauti Ltda", "11222333000181"),
    loja("l2", "Farmácia Geral Ltda", "11444777000161"),
  ];

  test("lista as duas lojas do mesmo associado com editar e remover", () => {
    const html = renderizar(
      <LojasDoAssociado associadoId="a1" lojas={lojas} />,
    );
    expect(html).toContain("Drogaria Jumauti Ltda");
    expect(html).toContain("Farmácia Geral Ltda");
    expect(html).toContain("11.444.777/0001-61");
    expect(html).toContain('href="/admin/associados/a1?editar=l2#loja-l2"');
    expect(html.match(/Remover loja/g)?.length).toBeGreaterThanOrEqual(2);
  });

  test("com uma loja só, não oferece remover e explica", () => {
    const html = renderizar(
      <LojasDoAssociado associadoId="a1" lojas={lojas.slice(0, 1)} />,
    );
    expect(html).not.toContain("Remover loja");
    expect(html).toContain("pelo menos uma loja");
  });

  test("a loja em edição mostra o formulário no lugar", () => {
    const html = renderizar(
      <LojasDoAssociado associadoId="a1" lojas={lojas} editandoId="l1" />,
    );
    expect(html).toContain('name="lojaId"');
    expect(html).toContain("Salvar loja");
  });
});

describe("DesativarAssociado", () => {
  test("ativo: o botão só abre o diálogo, e o envio fica dentro dele", () => {
    const html = renderizar(
      <DesativarAssociado associadoId="a1" nome="Rede Jumauti" ativo />,
    );
    expect(html).toContain("Desativar associado");
    expect(html).toContain(
      "Desativar bloqueia o login deste associado. Os dados e o histórico continuam guardados. Você pode reativar quando quiser.",
    );
    // Nenhum formulário fora do diálogo: sem confirmar, nada é enviado.
    const foraDoDialogo = html.replace(/<dialog[\s\S]*?<\/dialog>/, "");
    expect(foraDoDialogo).not.toContain("<form");
    expect(html).toMatch(/<dialog[\s\S]*<form[\s\S]*<\/dialog>/);
  });

  test("remover loja avisa que a pasta e os arquivos no SharePoint ficam", () => {
    const html = renderizar(
      <LojasDoAssociado
        associadoId="a1"
        lojas={[
          loja("l1", "Drogaria Jumauti Ltda", "11222333000181"),
          loja("l2", "Farmácia Geral Ltda", "11444777000161"),
        ]}
      />,
    );
    expect(html).toContain(
      "A pasta e os arquivos no SharePoint não são apagados.",
    );
  });

  test("desativado: reativar é direto, sem diálogo", () => {
    const html = renderizar(
      <DesativarAssociado associadoId="a1" nome="Rede Jumauti" ativo={false} />,
    );
    expect(html).toContain("Reativar associado");
    expect(html).not.toContain("<dialog");
    expect(html).toContain('name="associadoId"');
  });
});
