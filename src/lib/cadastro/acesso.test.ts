import { describe, expect, test } from "vitest";

import { destinatariosDoCodigo } from "@/lib/cadastro/acesso";

describe("destinatariosDoCodigo", () => {
  test("associado ativo recebe o código nos e-mails cadastrados", () => {
    expect(
      destinatariosDoCodigo({
        id: "a1",
        ativo: true,
        emails: ["a@x.com", "b@x.com"],
      }),
    ).toEqual(["a@x.com", "b@x.com"]);
  });

  test("associado desativado não recebe código", () => {
    expect(
      destinatariosDoCodigo({ id: "a1", ativo: false, emails: ["a@x.com"] }),
    ).toEqual([]);
  });

  test("associado sem e-mail não tem para quem enviar", () => {
    expect(
      destinatariosDoCodigo({ id: "a1", ativo: true, emails: [] }),
    ).toEqual([]);
  });

  test("CNPJ que não é de nenhum associado: ninguém", () => {
    expect(destinatariosDoCodigo(null)).toEqual([]);
  });

  test("devolve uma cópia: mexer no resultado não muda o cadastro", () => {
    const associado = { id: "a1", ativo: true, emails: ["a@x.com"] };
    const destinatarios = destinatariosDoCodigo(associado);
    destinatarios.push("intruso@x.com");
    expect(associado.emails).toEqual(["a@x.com"]);
  });
});
