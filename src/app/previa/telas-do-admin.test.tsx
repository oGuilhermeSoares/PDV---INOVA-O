import { describe, expect, test, vi } from "vitest";

// A primeira chamada importa o ambiente e as telas, o que demora numa máquina
// carregada.
vi.setConfig({ testTimeout: 30_000 });

// As ações do cadastro ficam em arquivos que importam `server-only`, que falha
// fora do servidor do Next; nos testes, vira vazio.
vi.mock("server-only", () => ({}));

import { TELAS_DO_ADMIN } from "@/app/previa/telas-do-admin";
import { renderizar } from "@/testes/renderizar";

describe("telas do cadastro de associados na prévia", () => {
  test("todas desenham sem quebrar, com um h1 só", () => {
    for (const [chave, item] of Object.entries(TELAS_DO_ADMIN)) {
      const html = renderizar(<>{item.tela}</>);
      expect(html.match(/<h1/g)?.length, chave).toBe(1);
    }
  });

  test("o associado tem a Drogaria Jumauti e a Farmácia Geral", () => {
    const html = renderizar(<>{TELAS_DO_ADMIN["admin-associado"].tela}</>);
    expect(html).toContain("Drogaria Jumauti Ltda");
    expect(html).toContain("Farmácia Geral Ltda");
    expect(html).toContain("11.222.333/0001-81");
    expect(html).toContain("11.444.777/0001-61");
  });

  test("a lista mostra os quatro estados do associado", () => {
    const html = renderizar(<>{TELAS_DO_ADMIN["admin-associados"].tela}</>);
    for (const texto of [
      "Pasta ligada",
      "Sem pasta",
      "E-mail cadastrado",
      "Sem e-mail",
      "Ativo",
      "Desativado",
    ]) {
      expect(html, texto).toContain(texto);
    }
  });

  test("o associado desativado oferece reativar", () => {
    const html = renderizar(
      <>{TELAS_DO_ADMIN["admin-associado-desativado"].tela}</>,
    );
    expect(html).toContain("Reativar associado");
    expect(html).toContain("Este associado está desativado");
  });

  test("os erros do CNPJ aparecem no campo", () => {
    const invalido = renderizar(
      <>{TELAS_DO_ADMIN["admin-associados-novo-cnpj-invalido"].tela}</>,
    );
    expect(invalido).toContain("Este CNPJ não confere");
    const duplicado = renderizar(
      <>{TELAS_DO_ADMIN["admin-associados-novo-cnpj-duplicado"].tela}</>,
    );
    expect(duplicado).toContain("já está cadastrado na loja");
  });
});
