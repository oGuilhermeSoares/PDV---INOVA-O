import { describe, expect, test } from "vitest";

import { formatarCnpj } from "@/lib/cnpj";
import { mapearCabecalho } from "@/lib/importacao/cabecalho";
import type { Celula, CodigoDoMotivo, Matriz } from "@/lib/importacao/tipos";
import { validarLinhas } from "@/lib/importacao/validar-linhas";
import { cnpjDeTeste } from "@/testes/cnpj-de-teste";

const CABECALHO = [
  "Nome do associado",
  "CNPJ",
  "Razão social",
  "Nome fantasia",
  "Cidade",
  "E-mails",
  "Pasta no SharePoint",
];
const { colunas } = mapearCabecalho(CABECALHO);
const CNPJ = cnpjDeTeste(1);

/** Uma linha de dados; o que não for passado fica como na planilha certinha. */
function linha(parcial: Partial<Record<number, Celula>> = {}): Celula[] {
  const padrao: Celula[] = [
    "Maria Silva",
    CNPJ,
    "Silva Comércio Ltda",
    "Farmácia da Maria",
    "Maringá",
    "maria@exemplo.com.br",
    "Farmácia da Maria",
  ];
  return padrao.map((valor, i) => parcial[i] ?? valor);
}

const validar = (...linhas: Celula[][]) =>
  validarLinhas([CABECALHO, ...linhas] as Matriz, colunas);

function codigos(motivos: { codigo: CodigoDoMotivo }[]): CodigoDoMotivo[] {
  return motivos.map((m) => m.codigo);
}

describe("validarLinhas", () => {
  test("lê uma linha certa, com o número da linha na planilha", () => {
    const [lida] = validar(linha());
    expect(lida).toMatchObject({
      numero: 2,
      associado: "Maria Silva",
      associadoChave: "maria silva",
      cnpj: CNPJ,
      razaoSocial: "Silva Comércio Ltda",
      nomeFantasia: "Farmácia da Maria",
      cidade: "Maringá",
      emails: ["maria@exemplo.com.br"],
      pasta: "Farmácia da Maria",
      motivos: [],
    });
  });

  test("nome do associado só com pontuação: campo-obrigatorio, e a chave nunca agrupa", () => {
    const lidas = validar(
      linha({ 0: "...", 1: cnpjDeTeste(2) }),
      linha({ 0: "---", 1: cnpjDeTeste(3) }),
      linha({ 0: " . ", 1: cnpjDeTeste(4) }),
    );
    for (const lida of lidas) {
      expect(codigos(lida.motivos)).toEqual(["campo-obrigatorio"]);
      expect(lida.motivos[0].mensagem).toContain("Nome do associado");
      expect(lida.associadoChave).toBe("");
    }
  });

  test("pula a linha em branco, mas o número das seguintes não desloca", () => {
    const lidas = validar(linha(), ["", "", "", "", "", "", ""], linha());
    expect(lidas.map((l) => l.numero)).toEqual([2, 4]);
  });

  test("aceita o CNPJ formatado e o alfanumérico", () => {
    const alfa = cnpjDeTeste("12ABC34501DE");
    const [a, b] = validar(
      linha({ 1: formatarCnpj(CNPJ) }),
      linha({ 1: alfa }),
    );
    expect(a.cnpj).toBe(CNPJ);
    expect(a.motivos).toEqual([]);
    expect(b.cnpj).toBe(alfa);
    expect(b.motivos).toEqual([]);
  });

  test("CNPJ que não confere: cnpj-invalido, com o que veio na planilha", () => {
    const errado = CNPJ.slice(0, 13) + (CNPJ.endsWith("0") ? "1" : "0");
    const [lida] = validar(linha({ 1: errado }));
    expect(codigos(lida.motivos)).toEqual(["cnpj-invalido"]);
    expect(lida.cnpj).toBe(errado);
  });

  test("CNPJ curto: cnpj-invalido", () => {
    const [lida] = validar(linha({ 1: "11.222.333/0001" }));
    expect(codigos(lida.motivos)).toEqual(["cnpj-invalido"]);
  });

  test("CNPJ numérico volta a ter 14 dígitos, com os zeros da esquerda", () => {
    const comZeros = cnpjDeTeste(5);
    expect(comZeros.startsWith("0000")).toBe(true);
    const [lida] = validar(linha({ 1: { numero: String(Number(comZeros)) } }));
    expect(lida.motivos).toEqual([]);
    expect(lida.cnpj).toBe(comZeros);
  });

  test("CNPJ numérico de 13 dígitos completa um zero à esquerda", () => {
    const comUmZero = cnpjDeTeste(1234567);
    expect(comUmZero.startsWith("0")).toBe(true);
    const [lida] = validar(linha({ 1: { numero: String(Number(comUmZero)) } }));
    expect(String(Number(comUmZero))).toHaveLength(13);
    expect(lida.motivos).toEqual([]);
    expect(lida.cnpj).toBe(comUmZero);
  });

  test("CNPJ numérico com mais de 14 dígitos ou com decimal: celula-ilegivel, nunca o CNPJ", () => {
    const [quinze, decimal] = validar(
      linha({ 1: { numero: "112223330001810" } }),
      linha({ 1: { ilegivel: "tipo" } }),
    );
    expect(codigos(quinze.motivos)).toEqual(["celula-ilegivel"]);
    expect(quinze.motivos[0].mensagem).toContain("formate a coluna como texto");
    expect(codigos(decimal.motivos)).toEqual(["celula-ilegivel"]);
  });

  test("CNPJ em notação científica: celula-ilegivel, pedindo coluna de texto", () => {
    const [lida] = validar(linha({ 1: { ilegivel: "notacao-cientifica" } }));
    expect(codigos(lida.motivos)).toEqual(["celula-ilegivel"]);
    expect(lida.motivos[0].mensagem).toContain("formate a coluna como texto");
  });

  test("data ou booleano onde se espera texto: celula-ilegivel", () => {
    const [lida] = validar(linha({ 0: { ilegivel: "tipo" } }));
    expect(codigos(lida.motivos)).toEqual(["celula-ilegivel"]);
  });

  test("célula longa demais: celula-ilegivel", () => {
    const [lida] = validar(linha({ 2: { ilegivel: "longa" } }));
    expect(codigos(lida.motivos)).toEqual(["celula-ilegivel"]);
  });

  test("falta cada campo obrigatório: campo-obrigatorio, dizendo qual", () => {
    const sem = (coluna: number) => validar(linha({ [coluna]: "" }))[0];

    const associado = sem(0);
    expect(codigos(associado.motivos)).toEqual(["campo-obrigatorio"]);
    expect(associado.motivos[0].mensagem).toContain("Nome do associado");

    expect(sem(1).motivos[0]).toMatchObject({ codigo: "campo-obrigatorio" });
    expect(sem(1).motivos[0].mensagem).toContain("CNPJ");
    expect(sem(2).motivos[0].mensagem).toContain("Razão social");
    expect(sem(6).motivos[0].mensagem).toContain("Pasta no SharePoint");
  });

  test("nome fantasia, cidade e e-mail em branco não são erro da linha", () => {
    const [lida] = validar(linha({ 3: "", 4: "", 5: "" }));
    expect(lida.motivos).toEqual([]);
    expect(lida.emails).toEqual([]);
  });

  test("vários e-mails na célula, separados por ; , espaço ou quebra de linha", () => {
    const [lida] = validar(
      linha({ 5: "A@x.com;b@x.com, c@x.com\nd@x.com  A@X.com" }),
    );
    expect(lida.emails).toEqual(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]);
    expect(lida.motivos).toEqual([]);
  });

  test("e-mail inválido: email-invalido, dizendo qual", () => {
    const [lida] = validar(linha({ 5: "ok@x.com; sem-arroba" }));
    expect(codigos(lida.motivos)).toEqual(["email-invalido"]);
    expect(lida.motivos[0].mensagem).toContain("sem-arroba");
  });

  test("o mesmo CNPJ em duas linhas marca as duas, mesmo formatado diferente", () => {
    const [a, b, c] = validar(
      linha(),
      linha({ 0: "Outro", 1: formatarCnpj(CNPJ) }),
      linha({ 1: cnpjDeTeste(2) }),
    );
    expect(codigos(a.motivos)).toEqual(["cnpj-duplicado-na-planilha"]);
    expect(codigos(b.motivos)).toEqual(["cnpj-duplicado-na-planilha"]);
    expect(c.motivos).toEqual([]);
  });

  test("uma linha pode ter vários motivos", () => {
    const [lida] = validar(linha({ 1: "123", 5: "x", 6: "" }));
    expect(codigos(lida.motivos).sort()).toEqual([
      "campo-obrigatorio",
      "cnpj-invalido",
      "email-invalido",
    ]);
  });

  test("planilha sem as colunas opcionais", () => {
    const cabecalho = ["Associado", "CNPJ", "Razão social", "Email", "Pasta"];
    const mapa = mapearCabecalho(cabecalho).colunas;
    const [lida] = validarLinhas(
      [cabecalho, ["Maria", CNPJ, "Silva", "m@x.com", "Pasta M"]],
      mapa,
    );
    expect(lida).toMatchObject({
      nomeFantasia: "",
      cidade: "",
      emails: ["m@x.com"],
      motivos: [],
    });
  });
});
