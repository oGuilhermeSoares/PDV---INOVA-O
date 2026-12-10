import { describe, expect, test } from "vitest";

import { MENSAGENS, emailInvalido } from "@/lib/cadastro/mensagens";
import {
  extrairCnpjColado,
  ehBuscaPorCnpj,
  mascararCnpjParaDigitacao,
  normalizarBusca,
  validarCamposDaLoja,
  validarEmails,
  validarLoja,
  validarNome,
} from "@/lib/cadastro/validacao";

describe("validarNome", () => {
  test("tira as pontas e colapsa espaços", () => {
    expect(validarNome("  Rede   Jumauti \n")).toEqual({
      ok: true,
      valor: "Rede Jumauti",
    });
  });

  test("vazio ou só espaços", () => {
    expect(validarNome("   ")).toEqual({
      ok: false,
      erros: { nome: MENSAGENS.nomeVazio },
    });
  });

  test("muito curto ou muito longo", () => {
    expect(validarNome("A")).toEqual({
      ok: false,
      erros: { nome: MENSAGENS.nomeTamanho },
    });
    expect(validarNome("A".repeat(121))).toMatchObject({ ok: false });
    expect(validarNome("A".repeat(120))).toMatchObject({ ok: true });
  });
});

describe("validarEmails", () => {
  test("separa por ; , espaço e quebra de linha, em minúsculas", () => {
    expect(validarEmails("A@x.com; b@x.com, C@x.com d@x.com\ne@x.com")).toEqual(
      {
        ok: true,
        valor: ["a@x.com", "b@x.com", "c@x.com", "d@x.com", "e@x.com"],
      },
    );
  });

  test("aceita uma lista", () => {
    expect(validarEmails(["A@x.com", " b@x.com "])).toEqual({
      ok: true,
      valor: ["a@x.com", "b@x.com"],
    });
  });

  test("tira repetidos, sem diferenciar maiúsculas", () => {
    expect(validarEmails("a@x.com, A@X.com")).toEqual({
      ok: true,
      valor: ["a@x.com"],
    });
  });

  test("vazio pede pelo menos um", () => {
    expect(validarEmails("  ;  ")).toEqual({
      ok: false,
      erros: { emails: MENSAGENS.emailsVazio },
    });
  });

  test("cita o primeiro e-mail inválido", () => {
    expect(validarEmails("ok@x.com, ruim, pior@")).toEqual({
      ok: false,
      erros: { emails: emailInvalido("ruim") },
    });
  });

  test("no máximo 10", () => {
    const onze = Array.from({ length: 11 }, (_, i) => `a${i}@x.com`);
    expect(validarEmails(onze)).toEqual({
      ok: false,
      erros: { emails: MENSAGENS.emailsDemais },
    });
    expect(validarEmails(onze.slice(0, 10))).toMatchObject({ ok: true });
  });

  test("acima de 254 caracteres é inválido", () => {
    const longo = `${"a".repeat(250)}@x.com`;
    expect(validarEmails(longo)).toMatchObject({ ok: false });
  });
});

describe("validarLoja", () => {
  const base = { razaoSocial: "Drogaria Jumauti Ltda" };

  test("CNPJ com máscara é gravado normalizado", () => {
    expect(validarLoja({ ...base, cnpj: "11.222.333/0001-81" })).toEqual({
      ok: true,
      valor: {
        cnpj: "11222333000181",
        razaoSocial: "Drogaria Jumauti Ltda",
        nomeFantasia: null,
        cidade: null,
      },
    });
  });

  test("CNPJ sem máscara e alfanumérico", () => {
    expect(validarLoja({ ...base, cnpj: "11222333000181" })).toMatchObject({
      ok: true,
    });
    expect(validarLoja({ ...base, cnpj: "12.ABC.345/01DE-35" })).toMatchObject({
      ok: true,
      valor: { cnpj: "12ABC34501DE35" },
    });
  });

  test("mensagem de cada motivo do CNPJ", () => {
    const erro = (cnpj: string) => {
      const r = validarLoja({ ...base, cnpj });
      return r.ok ? null : r.erros.cnpj;
    };
    expect(erro("")).toBe("Digite o CNPJ da loja.");
    expect(erro("1122233300018")).toBe(
      "O CNPJ tem 14 caracteres. Confira e digite de novo.",
    );
    expect(erro("1122233300018!")).toBe(
      "O CNPJ só tem letras e números. Confira e digite de novo.",
    );
    expect(erro("11222333000182")).toBe(
      "Este CNPJ não confere. Confira os números e digite de novo.",
    );
    expect(erro("11111111111111")).toBe(
      "Este CNPJ não confere. Confira os números e digite de novo.",
    );
  });

  test("razão social obrigatória", () => {
    expect(
      validarLoja({ cnpj: "11222333000181", razaoSocial: " " }),
    ).toMatchObject({
      ok: false,
      erros: { razaoSocial: MENSAGENS.razaoSocialVazia },
    });
  });

  test("junta os erros de vários campos", () => {
    const r = validarLoja({ cnpj: "1", razaoSocial: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.erros).sort()).toEqual(["cnpj", "razaoSocial"]);
    }
  });

  test("opcionais: vazio vira null, preenchido é aparado", () => {
    expect(
      validarLoja({
        ...base,
        cnpj: "11222333000181",
        nomeFantasia: "  Jumauti ",
        cidade: " ",
      }),
    ).toMatchObject({
      ok: true,
      valor: { nomeFantasia: "Jumauti", cidade: null },
    });
    expect(
      validarLoja({
        ...base,
        cnpj: "11222333000181",
        nomeFantasia: "x".repeat(151),
        cidade: "y".repeat(101),
      }),
    ).toMatchObject({
      ok: false,
      erros: {
        nomeFantasia: MENSAGENS.nomeFantasiaTamanho,
        cidade: MENSAGENS.cidadeTamanho,
      },
    });
  });
});

describe("mascararCnpjParaDigitacao", () => {
  test("formata o CNPJ completo", () => {
    expect(mascararCnpjParaDigitacao("11222333000181")).toBe(
      "11.222.333/0001-81",
    );
  });

  test("formata enquanto digita", () => {
    expect(mascararCnpjParaDigitacao("")).toBe("");
    expect(mascararCnpjParaDigitacao("11")).toBe("11");
    expect(mascararCnpjParaDigitacao("112")).toBe("11.2");
    expect(mascararCnpjParaDigitacao("11222333")).toBe("11.222.333");
    expect(mascararCnpjParaDigitacao("112223330001")).toBe("11.222.333/0001");
    expect(mascararCnpjParaDigitacao("1122233300018")).toBe(
      "11.222.333/0001-8",
    );
  });

  test("aceita letras em minúsculas e corta o que passa de 14", () => {
    expect(mascararCnpjParaDigitacao("12abc34501de35")).toBe(
      "12.ABC.345/01DE-35",
    );
    expect(mascararCnpjParaDigitacao("1122233300018199")).toBe(
      "11.222.333/0001-81",
    );
  });

  test("ignora o que não é letra nem número", () => {
    expect(mascararCnpjParaDigitacao("11.222.333/0001-81!")).toBe(
      "11.222.333/0001-81",
    );
  });
});

describe("busca", () => {
  test("normalizarBusca tira acento, caixa e espaços sobrando", () => {
    expect(normalizarBusca("  FARMÁCIA   Geral ")).toBe("farmacia geral");
  });

  test("ehBuscaPorCnpj precisa de pelo menos 4 caracteres de CNPJ", () => {
    expect(ehBuscaPorCnpj("11.222")).toBe(true);
    expect(ehBuscaPorCnpj("112")).toBe(false);
    expect(ehBuscaPorCnpj("ab")).toBe(false);
    expect(ehBuscaPorCnpj("Farmácia Geral")).toBe(false);
  });
});

describe("e-mails: formato estrito e limites", () => {
  test.each([
    "a@b..com",
    "a@.com",
    "a@.com.",
    "a@b",
    "<a@b.com>",
    "a..b@c.com",
    ".a@c.com",
    "a.@c.com",
    "a@-b.com",
    "a b@c.com",
  ])("recusa %s", (email) => {
    expect(validarEmails(email)).toMatchObject({ ok: false });
  });

  test.each(["a@b.com", "a.b+c@sub.dominio.com.br", "A_B-1@x-y.co"])(
    "aceita %s",
    (email) => {
      expect(validarEmails(email)).toMatchObject({ ok: true });
    },
  );

  test("parte local de até 64 caracteres", () => {
    expect(validarEmails(`${"a".repeat(64)}@b.com`)).toMatchObject({
      ok: true,
    });
    expect(validarEmails(`${"a".repeat(65)}@b.com`)).toMatchObject({
      ok: false,
    });
  });

  test("total de até 254 caracteres", () => {
    const dominio = `${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(63)}.${"e".repeat(63)}.com`;
    expect(`a@${dominio}`.length).toBeGreaterThan(254);
    expect(validarEmails(`a@${dominio}`)).toMatchObject({ ok: false });
  });

  test("separadores misturados e duplicado com caixa", () => {
    expect(validarEmails("a@x.com;B@x.com,\nc@x.com  A@X.COM ;")).toEqual({
      ok: true,
      valor: ["a@x.com", "b@x.com", "c@x.com"],
    });
  });

  test("10 passam, 11 não; 11 iguais viram um só", () => {
    const lista = (n: number) =>
      Array.from({ length: n }, (_, i) => `a${i}@x.com`).join(";");
    expect(validarEmails(lista(10))).toMatchObject({ ok: true });
    expect(validarEmails(lista(11))).toMatchObject({ ok: false });
    expect(validarEmails(Array(11).fill("a@x.com").join(","))).toEqual({
      ok: true,
      valor: ["a@x.com"],
    });
  });

  test("só separadores: vazio", () => {
    expect(validarEmails(";;;")).toMatchObject({
      ok: false,
      erros: { emails: MENSAGENS.emailsVazio },
    });
  });

  test("texto enorme é recusado sem ser processado", () => {
    expect(validarEmails("a@x.com;".repeat(1000))).toMatchObject({
      ok: false,
      erros: { emails: MENSAGENS.emailsDemais },
    });
  });
});

describe("validarCamposDaLoja", () => {
  test("valida só razão social, nome fantasia e cidade", () => {
    expect(
      validarCamposDaLoja({ razaoSocial: " Loja  X ", cidade: "" }),
    ).toEqual({
      ok: true,
      valor: { razaoSocial: "Loja X", nomeFantasia: null, cidade: null },
    });
    expect(validarCamposDaLoja({ razaoSocial: "" })).toMatchObject({
      ok: false,
      erros: { razaoSocial: MENSAGENS.razaoSocialVazia },
    });
  });
});

describe("colagem e máscara do CNPJ", () => {
  test("descarta o prefixo que não é CNPJ", () => {
    expect(extrairCnpjColado("CNPJ: 11.222.333/0001-81")).toBe(
      "11.222.333/0001-81",
    );
    expect(extrairCnpjColado("cnpj 11222333000181")).toBe("11222333000181");
    expect(extrairCnpjColado("Matriz - CNPJ: 11.222.333/0001-81")).toBe(
      "11.222.333/0001-81",
    );
    expect(extrairCnpjColado("12ABC34501DE35")).toBe("12ABC34501DE35");
  });

  test("colagem mascarada, com sobra e com ß", () => {
    expect(
      mascararCnpjParaDigitacao(extrairCnpjColado("CNPJ: 11.222.333/0001-81")),
    ).toBe("11.222.333/0001-81");
    expect(mascararCnpjParaDigitacao("112223330001819999")).toBe(
      "11.222.333/0001-81",
    );
    expect(mascararCnpjParaDigitacao("11ß222")).toBe("11.222");
  });
});
