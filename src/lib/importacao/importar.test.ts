import { describe, expect, test, vi } from "vitest";

import { criarImportacao } from "@/lib/importacao/importar";
import {
  ConflitoNaGravacao,
  DependenciasNaoConfiguradas,
} from "@/lib/importacao/portas";
import type { ArquivoEnviado } from "@/lib/importacao/ler-planilha";
import type { LinhaDaPrevia, Previa } from "@/lib/importacao/tipos";
import { cnpjDeTeste } from "@/testes/cnpj-de-teste";
import {
  CABECALHO_DO_MODELO,
  criarCsv,
  criarDependenciasDeImportacao,
} from "@/testes/importacao-em-memoria";
import { criarXlsx } from "@/testes/xlsx";

const CNPJ_MARIA_1 = cnpjDeTeste(101);
const CNPJ_MARIA_2 = cnpjDeTeste(102);
const CNPJ_JOAO = cnpjDeTeste(103);
const CNPJ_ERRADO =
  cnpjDeTeste(104).slice(0, 13) + (cnpjDeTeste(104).endsWith("0") ? "1" : "0");
const CNPJ_PEDRO = cnpjDeTeste(105);
const CNPJ_CARLA = cnpjDeTeste(106);
const CNPJ_REPETIDO = cnpjDeTeste(107);
const CNPJ_LIA = cnpjDeTeste(108);
const CNPJ_MARCOS = cnpjDeTeste(109);
const CNPJ_ZE = cnpjDeTeste(110);
const CNPJ_SEM_NOME = cnpjDeTeste(111);

/**
 * A planilha dos critérios de aceite: 12 linhas de dados (linhas 2 a 13), com
 * 3 válidas (duas lojas da Maria e uma do João) e um erro de cada tipo.
 */
const LINHAS_DO_CENARIO: string[][] = [
  [
    "Maria Silva",
    CNPJ_MARIA_1,
    "Silva Comércio Ltda",
    "Farmácia da Maria Centro",
    "Maringá",
    "maria@exemplo.com.br; contato@mariafarma.com.br",
    "FARMACIA DA MARIA - CENTRO",
  ],
  [
    "maria  silva",
    CNPJ_MARIA_2,
    "Silva Filial Ltda",
    "Farmácia da Maria Zona 7",
    "Maringá",
    "maria@exemplo.com.br",
    "Farmácia da Maria – Zona 7",
  ],
  [
    "João Souza",
    CNPJ_JOAO,
    "Souza e Cia",
    "",
    "Londrina",
    "joao@exemplo.com.br",
    "Drogaria São João",
  ],
  [
    "Ana Lima",
    CNPJ_ERRADO,
    "Lima Ltda",
    "",
    "Cascavel",
    "ana@exemplo.com.br",
    "Drogaria Popular",
  ],
  [
    "Pedro Rocha",
    CNPJ_PEDRO,
    "Rocha Ltda",
    "",
    "Foz",
    "pedro@exemplo.com.br",
    "Drogaria Inexistente",
  ],
  [
    "Carla Dias",
    CNPJ_CARLA,
    "Dias Ltda",
    "",
    "Ponta Grossa",
    "carla@exemplo.com.br",
    "Loja 12",
  ],
  [
    "Rui Alves",
    CNPJ_REPETIDO,
    "Alves Ltda",
    "",
    "Maringá",
    "rui@exemplo.com.br",
    "Farmácia Vida",
  ],
  [
    "Paulo Reis",
    CNPJ_REPETIDO,
    "Reis Ltda",
    "",
    "Maringá",
    "paulo@exemplo.com.br",
    "Drogaria Alvorada",
  ],
  [
    "Lia Costa",
    CNPJ_LIA,
    "Costa Ltda",
    "",
    "Sarandi",
    "sem-arroba",
    "Farmácia Lia",
  ],
  [
    "Teo Nunes",
    CNPJ_MARCOS,
    "Nunes Ltda",
    "",
    "Sarandi",
    "teo@exemplo.com.br",
    "Drogaria Nova",
  ],
  [
    "Zé Pinto",
    CNPJ_ZE,
    "Pinto Ltda",
    "",
    "Apucarana",
    "ze@exemplo.com.br",
    "Drogaria Ocupada",
  ],
  [
    "",
    CNPJ_SEM_NOME,
    "Sem Nome Ltda",
    "",
    "Apucarana",
    "sem@exemplo.com.br",
    "Drogaria Central",
  ],
];

const NOMES_DO_ARQUIVO = "associados.csv";

function arquivoDoCenario(
  extras: string[][] = [],
  nome = NOMES_DO_ARQUIVO,
): ArquivoEnviado {
  return {
    nome,
    bytes: criarCsv([CABECALHO_DO_MODELO, ...LINHAS_DO_CENARIO, ...extras]),
  };
}

function montar() {
  const ambiente = criarDependenciasDeImportacao();
  const idDoMarcos = ambiente.banco.cadastrarAssociado("Marcos Prado", [
    "marcos@exemplo.com.br",
  ]);
  ambiente.banco.cadastrarLoja(CNPJ_MARCOS, idDoMarcos, "p-ocupada");
  const eventos: Record<string, unknown>[] = [];
  const importacao = criarImportacao(
    () => ambiente.deps,
    (evento) => eventos.push(evento),
  );
  return { ...ambiente, importacao, eventos, idDoMarcos };
}

async function previaDe(
  importacao: ReturnType<typeof montar>["importacao"],
  arquivo: ArquivoEnviado,
): Promise<Previa> {
  const resposta = await importacao.previsualizar(arquivo);
  if (resposta.status !== 200) throw new Error(`prévia: ${resposta.status}`);
  return resposta.previa;
}

const motivosPorLinha = (linhas: LinhaDaPrevia[]) =>
  Object.fromEntries(
    linhas.map((l) => [l.numero, l.motivos.map((m) => m.codigo)]),
  );

describe("critério 1: grava associados, lojas e vínculos corretamente", () => {
  test("a confirmação grava só as linhas válidas, agrupando as lojas por associado", async () => {
    const { importacao, banco, idDoMarcos } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);

    const resposta = await importacao.confirmar(arquivo, previa.impressao);

    expect(resposta.status).toBe(200);
    if (resposta.status !== 200) return;
    expect(resposta.gravado).toEqual({
      associadosCriados: 2,
      lojasCriadas: 3,
      emailsGravados: 3,
      vinculosCriados: 3,
    });

    // Os dois associados novos, mais o que já existia.
    expect(banco.associados.size).toBe(3);
    const maria = [...banco.associados.values()].find(
      (a) => a.nome === "Maria Silva",
    )!;
    expect(maria.emails).toEqual([
      "maria@exemplo.com.br",
      "contato@mariafarma.com.br",
    ]);
    const joao = [...banco.associados.values()].find(
      (a) => a.nome === "João Souza",
    )!;
    expect(joao.emails).toEqual(["joao@exemplo.com.br"]);

    // As lojas: duas da Maria (o nome "maria  silva" agrupou), uma do João.
    expect(banco.lojas.size).toBe(4);
    expect(banco.lojas.get(CNPJ_MARIA_1)).toMatchObject({
      associadoId: maria.id,
      razaoSocial: "Silva Comércio Ltda",
      nomeFantasia: "Farmácia da Maria Centro",
      cidade: "Maringá",
    });
    expect(banco.lojas.get(CNPJ_MARIA_2)?.associadoId).toBe(maria.id);
    expect(banco.lojas.get(CNPJ_JOAO)).toMatchObject({
      associadoId: joao.id,
      nomeFantasia: null,
    });

    // Cada loja ligada à sua pasta (acento, maiúsculas e travessão tolerados).
    expect(banco.vinculos.size).toBe(4);
    expect(banco.vinculos.get("p-maria-centro")).toMatchObject({
      cnpj: CNPJ_MARIA_1,
      associadoId: maria.id,
    });
    expect(banco.vinculos.get("p-maria-zona7")).toMatchObject({
      cnpj: CNPJ_MARIA_2,
      associadoId: maria.id,
    });
    expect(banco.vinculos.get("p-sao-joao")).toMatchObject({
      cnpj: CNPJ_JOAO,
      associadoId: joao.id,
    });

    // O que já existia não mudou.
    expect(banco.vinculos.get("p-ocupada")?.associadoId).toBe(idDoMarcos);
    expect(banco.gravacoes).toBe(1);
  });

  test("a prévia mostra o agrupamento: associado, lojas e se já existe", async () => {
    const { importacao } = montar();
    const previa = await previaDe(importacao, arquivoDoCenario());
    expect(previa.associados).toEqual([
      { nome: "Maria Silva", existente: false, linhas: [2, 3] },
      { nome: "João Souza", existente: false, linhas: [4] },
    ]);
  });

  test("a planilha .xlsx, com o CNPJ numérico, grava do mesmo jeito", async () => {
    const { importacao, banco } = montar();
    const comZeros = cnpjDeTeste(5);
    const bytes = criarXlsx([
      CABECALHO_DO_MODELO,
      [
        "Ivo Lopes",
        Number(comZeros),
        "Lopes Ltda",
        null,
        "Maringá",
        "ivo@exemplo.com.br",
        "Drogaria Nova",
      ],
    ]);
    const arquivo = { nome: "associados.xlsx", bytes };
    const previa = await previaDe(importacao, arquivo);
    expect(previa.linhas[0]).toMatchObject({ situacao: "valida", motivos: [] });
    expect(previa.linhas[0].dados.cnpj).toBe(comZeros);

    await importacao.confirmar(arquivo, previa.impressao);
    expect(banco.lojas.get(comZeros)?.razaoSocial).toBe("Lopes Ltda");
  });
});

describe("critério 2: erros por linha, com o motivo", () => {
  test("cada linha ruim traz o motivo, e a prévia conta por tipo", async () => {
    const { importacao } = montar();
    const previa = await previaDe(importacao, arquivoDoCenario());

    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: [],
      3: [],
      4: [],
      5: ["cnpj-invalido"],
      6: ["pasta-nao-encontrada"],
      7: ["pasta-ambigua"],
      8: ["cnpj-duplicado-na-planilha"],
      9: ["cnpj-duplicado-na-planilha"],
      10: ["email-invalido"],
      11: ["cnpj-ja-cadastrado"],
      12: ["pasta-de-outro-associado"],
      13: ["campo-obrigatorio"],
    });
    expect(previa.linhas.map((l) => l.situacao)).toEqual([
      "valida",
      "valida",
      "valida",
      ...Array(9).fill("erro"),
    ]);
    for (const linha of previa.linhas) {
      for (const motivo of linha.motivos) {
        expect(motivo.mensagem.length).toBeGreaterThan(10);
      }
    }
    expect(previa.resumo).toMatchObject({
      total: 12,
      validas: 3,
      comErro: 9,
      jaExistem: 0,
      associados: 2,
      lojasNovas: 3,
    });
    expect(previa.resumo.porMotivo).toEqual({
      "cnpj-invalido": 1,
      "pasta-nao-encontrada": 1,
      "pasta-ambigua": 1,
      "cnpj-duplicado-na-planilha": 2,
      "email-invalido": 1,
      "cnpj-ja-cadastrado": 1,
      "pasta-de-outro-associado": 1,
      "campo-obrigatorio": 1,
    });
  });

  test("a prévia guarda a pasta casada de cada linha", async () => {
    const { importacao } = montar();
    const previa = await previaDe(importacao, arquivoDoCenario());
    expect(previa.linhas[0].dados).toMatchObject({
      pasta: "FARMACIA DA MARIA - CENTRO",
      pastaId: "p-maria-centro",
      pastaNome: "Farmácia da Maria - Centro",
    });
    expect(previa.linhas[4].dados.pastaId).toBeNull();
  });

  test("a confirmação devolve as linhas que ficaram de fora, com o motivo", async () => {
    const { importacao } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);
    const resposta = await importacao.confirmar(arquivo, previa.impressao);
    if (resposta.status !== 200) throw new Error("deveria gravar");
    expect(resposta.ignoradas.map((l) => l.numero)).toEqual([
      5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
    expect(resposta.ignoradas[0].motivos[0].codigo).toBe("cnpj-invalido");
  });

  test("avisa das colunas que a importação ignora", async () => {
    const { importacao } = montar();
    const bytes = criarCsv([
      [...CABECALHO_DO_MODELO, "Telefone"],
      [
        "Ivo",
        cnpjDeTeste(7),
        "Ivo Ltda",
        "",
        "",
        "ivo@exemplo.com.br",
        "Drogaria Nova",
        "123",
      ],
    ]);
    const previa = await previaDe(importacao, { nome: "a.csv", bytes });
    expect(previa.avisos).toEqual(['A coluna "Telefone" foi ignorada.']);
  });

  test("associado novo precisa de pelo menos um e-mail em alguma das lojas", async () => {
    const { importacao } = montar();
    const bytes = criarCsv([
      CABECALHO_DO_MODELO,
      ["Ivo", cnpjDeTeste(7), "Ivo Ltda", "", "", "", "Drogaria Nova"],
      ["Ivo", cnpjDeTeste(8), "Ivo Filial", "", "", "", "Drogaria Central"],
      ["Eva", cnpjDeTeste(9), "Eva Ltda", "", "", "", "Farmácia Vida"],
      [
        "Eva",
        cnpjDeTeste(10),
        "Eva Filial",
        "",
        "",
        "eva@exemplo.com.br",
        "Farmácia Lia",
      ],
    ]);
    const previa = await previaDe(importacao, { nome: "a.csv", bytes });
    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: ["campo-obrigatorio"],
      3: ["campo-obrigatorio"],
      4: [],
      5: [],
    });
    expect(previa.linhas[0].motivos[0].mensagem).toContain("e-mail");
  });

  test("duas lojas diferentes na mesma pasta: pasta-repetida nas duas", async () => {
    const { importacao } = montar();
    const bytes = criarCsv([
      CABECALHO_DO_MODELO,
      [
        "Ivo",
        cnpjDeTeste(7),
        "Ivo Ltda",
        "",
        "",
        "ivo@exemplo.com.br",
        "Drogaria Nova",
      ],
      [
        "Eva",
        cnpjDeTeste(8),
        "Eva Ltda",
        "",
        "",
        "eva@exemplo.com.br",
        "drogaria nova",
      ],
    ]);
    const previa = await previaDe(importacao, { nome: "a.csv", bytes });
    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: ["pasta-repetida"],
      3: ["pasta-repetida"],
    });
  });

  test("a planilha recusada devolve 400 com a mensagem, sem consultar nada", async () => {
    const { importacao, pastas, banco } = montar();
    const bytes = criarCsv([
      ["Nome do associado", "CNPJ"],
      ["Ivo", "1"],
    ]);
    const resposta = await importacao.previsualizar({ nome: "a.csv", bytes });
    expect(resposta).toMatchObject({ status: 400 });
    expect("erro" in resposta && resposta.erro).toContain("Razão social");
    expect(pastas.chamadas).toBe(0);
    expect(banco.consultas).toBe(0);
  });
});

describe("pasta já ligada a outra loja", () => {
  test("do mesmo associado: erro pasta-de-outra-loja, e nada é gravado para a linha", async () => {
    const { importacao, banco, idDoMarcos } = montar();
    // O Marcos já tem a loja CNPJ_MARCOS ligada a "Drogaria Ocupada".
    const arquivo = {
      nome: "a.csv",
      bytes: criarCsv([
        CABECALHO_DO_MODELO,
        [
          "Marcos Prado",
          cnpjDeTeste(7),
          "Prado Filial",
          "",
          "",
          "",
          "Drogaria Ocupada",
        ],
      ]),
    };
    const previa = await previaDe(importacao, arquivo);

    expect(previa.linhas[0].situacao).toBe("erro");
    expect(previa.linhas[0].motivos.map((m) => m.codigo)).toEqual([
      "pasta-de-outra-loja",
    ]);
    expect(previa.linhas[0].motivos[0].mensagem).toContain("outra loja");

    const resposta = await importacao.confirmar(arquivo, previa.impressao);
    expect(resposta.status).toBe(400);
    expect(banco.gravacoes).toBe(0);
    expect(banco.lojas.has(cnpjDeTeste(7))).toBe(false);
    expect(banco.vinculos.get("p-ocupada")?.cnpj).toBe(CNPJ_MARCOS);
    expect(banco.associados.get(idDoMarcos)?.emails).toEqual([
      "marcos@exemplo.com.br",
    ]);
  });

  test("as outras linhas do mesmo envio continuam sendo gravadas", async () => {
    const { importacao, banco } = montar();
    const arquivo = {
      nome: "a.csv",
      bytes: criarCsv([
        CABECALHO_DO_MODELO,
        [
          "Marcos Prado",
          cnpjDeTeste(7),
          "Filial A",
          "",
          "",
          "",
          "Drogaria Nova",
        ],
        [
          "Marcos Prado",
          cnpjDeTeste(8),
          "Filial B",
          "",
          "",
          "",
          "Drogaria Ocupada",
        ],
      ]),
    };
    const previa = await previaDe(importacao, arquivo);
    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: [],
      3: ["pasta-de-outra-loja"],
    });
    await importacao.confirmar(arquivo, previa.impressao);
    expect(banco.lojas.has(cnpjDeTeste(7))).toBe(true);
    expect(banco.lojas.has(cnpjDeTeste(8))).toBe(false);
  });

  test("a mesma loja com a mesma pasta é ja-existe (idempotente), não erro", async () => {
    const { importacao } = montar();
    const previa = await previaDe(importacao, {
      nome: "a.csv",
      bytes: criarCsv([
        CABECALHO_DO_MODELO,
        [
          "Marcos Prado",
          CNPJ_MARCOS,
          "Cadastrada antes",
          "",
          "",
          "",
          "Drogaria Ocupada",
        ],
      ]),
    });
    expect(previa.linhas[0]).toMatchObject({
      situacao: "ja-existe",
      motivos: [],
    });
  });

  test("o CNPJ já cadastrado, mas com outra pasta ligada a outra loja dele, também é erro", async () => {
    const { importacao, banco, idDoMarcos } = montar();
    const outro = cnpjDeTeste(20);
    banco.cadastrarLoja(outro, idDoMarcos, "p-nova");
    const previa = await previaDe(importacao, {
      nome: "a.csv",
      bytes: criarCsv([
        CABECALHO_DO_MODELO,
        // A loja `outro` já está ligada a "Drogaria Nova"; a planilha a põe em
        // "Drogaria Ocupada", que é da loja CNPJ_MARCOS.
        [
          "Marcos Prado",
          outro,
          "Cadastrada antes",
          "",
          "",
          "",
          "Drogaria Ocupada",
        ],
      ]),
    });
    expect(previa.linhas[0].motivos.map((m) => m.codigo)).toEqual([
      "pasta-de-outra-loja",
    ]);
  });
});

describe("planilha .xlsx e casos de borda das linhas", () => {
  const linhaXlsx = (nome: string, cnpj: string | number, pasta: string) => [
    nome,
    cnpj,
    `${nome} Ltda`,
    null,
    "Maringá",
    `${nome.toLowerCase().replace(/ /g, ".")}@exemplo.com.br`,
    pasta,
  ];

  test("o número da linha bate com o do Excel, com linhas em branco no meio e no fim", async () => {
    const { importacao } = montar();
    const bytes = criarXlsx([
      CABECALHO_DO_MODELO,
      linhaXlsx("Ivo Lopes", cnpjDeTeste(7), "Drogaria Nova"),
      [],
      [null, null, null, null, null, null, null],
      linhaXlsx("Eva Dias", CNPJ_ERRADO, "Drogaria Central"),
      [],
      linhaXlsx("Rui Alves", cnpjDeTeste(8), "Farmácia Vida"),
      [],
      [],
    ]);
    const previa = await previaDe(importacao, { nome: "a.xlsx", bytes });
    expect(previa.linhas.map((l) => [l.numero, l.dados.associado])).toEqual([
      [2, "Ivo Lopes"],
      [5, "Eva Dias"],
      [7, "Rui Alves"],
    ]);
    expect(previa.linhas[1].motivos.map((m) => m.codigo)).toEqual([
      "cnpj-invalido",
    ]);
  });

  test("CNPJ numérico: 13 dígitos completam o zero; 15 dígitos e decimal são célula ilegível", async () => {
    const { importacao } = montar();
    const comUmZero = cnpjDeTeste(1234567);
    const bytes = criarXlsx([
      CABECALHO_DO_MODELO,
      linhaXlsx("Ivo Lopes", Number(comUmZero), "Drogaria Nova"),
      linhaXlsx("Eva Dias", 112223330001810, "Drogaria Central"),
      linhaXlsx("Rui Alves", 1.5, "Farmácia Vida"),
    ]);
    const previa = await previaDe(importacao, { nome: "a.xlsx", bytes });
    expect(String(Number(comUmZero))).toHaveLength(13);
    expect(previa.linhas[0]).toMatchObject({ situacao: "valida" });
    expect(previa.linhas[0].dados.cnpj).toBe(comUmZero);
    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: [],
      3: ["celula-ilegivel"],
      4: ["celula-ilegivel"],
    });
  });

  test("célula mesclada: a parte vazia do intervalo vira campo-obrigatorio", async () => {
    const { importacao } = montar();
    // O nome do associado está mesclado em A2:A3; a linha 3 fica sem nome.
    const bytes = criarXlsx(
      [
        CABECALHO_DO_MODELO,
        linhaXlsx("Ivo Lopes", cnpjDeTeste(7), "Drogaria Nova"),
        [null, ...linhaXlsx("x", cnpjDeTeste(8), "Drogaria Central").slice(1)],
      ],
      { mesclar: ["A2:A3"] },
    );
    const previa = await previaDe(importacao, { nome: "a.xlsx", bytes });
    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: [],
      3: ["campo-obrigatorio"],
    });
    expect(previa.linhas[1].motivos[0].mensagem).toContain("Nome do associado");
  });

  test("a prévia avisa quando o .xlsx tem mais de uma aba, e lê só a primeira", async () => {
    const { importacao } = montar();
    const bytes = criarXlsx(
      [
        CABECALHO_DO_MODELO,
        linhaXlsx("Ivo Lopes", cnpjDeTeste(7), "Drogaria Nova"),
      ],
      {
        nomeDaAba: "Lojas",
        outrasAbas: [
          {
            nome: "Antigas",
            linhas: [
              CABECALHO_DO_MODELO,
              linhaXlsx("Eva Dias", cnpjDeTeste(8), "Drogaria Central"),
            ],
          },
        ],
      },
    );
    const previa = await previaDe(importacao, { nome: "a.xlsx", bytes });
    expect(previa.avisos).toEqual([
      "A planilha tem 2 abas; só a primeira foi lida: Lojas.",
    ]);
    expect(previa.linhas.map((l) => l.dados.associado)).toEqual(["Ivo Lopes"]);
  });

  test("os e-mails do mesmo associado em lojas diferentes são unidos, sem repetir", async () => {
    const { importacao, banco } = montar();
    const arquivo = {
      nome: "a.csv",
      bytes: criarCsv([
        CABECALHO_DO_MODELO,
        [
          "Ivo",
          cnpjDeTeste(7),
          "Ivo A",
          "",
          "",
          "ivo@exemplo.com.br, Contato@Exemplo.com.br",
          "Drogaria Nova",
        ],
        [
          "IVO",
          cnpjDeTeste(8),
          "Ivo B",
          "",
          "",
          "contato@exemplo.com.br; financeiro@exemplo.com.br",
          "Drogaria Central",
        ],
      ]),
    };
    const previa = await previaDe(importacao, arquivo);
    await importacao.confirmar(arquivo, previa.impressao);
    const ivo = [...banco.associados.values()].find((a) => a.nome === "Ivo")!;
    expect(ivo.emails).toEqual([
      "ivo@exemplo.com.br",
      "contato@exemplo.com.br",
      "financeiro@exemplo.com.br",
    ]);
    expect(banco.planos[0].associados).toHaveLength(1);
  });

  test("o mesmo CNPJ com nomes de associado diferentes: as duas linhas são marcadas", async () => {
    const { importacao } = montar();
    const previa = await previaDe(importacao, {
      nome: "a.csv",
      bytes: criarCsv([
        CABECALHO_DO_MODELO,
        [
          "Ivo",
          cnpjDeTeste(7),
          "A",
          "",
          "",
          "ivo@exemplo.com.br",
          "Drogaria Nova",
        ],
        [
          "Eva",
          cnpjDeTeste(7),
          "B",
          "",
          "",
          "eva@exemplo.com.br",
          "Drogaria Central",
        ],
      ]),
    });
    expect(motivosPorLinha(previa.linhas)).toEqual({
      2: ["cnpj-duplicado-na-planilha"],
      3: ["cnpj-duplicado-na-planilha"],
    });
  });

  test("a impressão é estável para o mesmo envio e muda se o arquivo ou o cadastro mudar", async () => {
    const { importacao, banco, idDoMarcos } = montar();
    const arquivo = arquivoDoCenario();
    const a = await previaDe(importacao, arquivo);
    const b = await previaDe(importacao, arquivoDoCenario());
    expect(b.impressao).toBe(a.impressao);

    const outro = await previaDe(
      importacao,
      arquivoDoCenario([
        [
          "Ivo",
          cnpjDeTeste(7),
          "Ivo",
          "",
          "",
          "i@exemplo.com.br",
          "Drogaria Nova",
        ],
      ]),
    );
    expect(outro.impressao).not.toBe(a.impressao);

    banco.cadastrarLoja(CNPJ_MARIA_1, idDoMarcos);
    const depois = await previaDe(importacao, arquivo);
    expect(depois.impressao).not.toBe(a.impressao);
  });
});

describe("critério 3: cancelar na prévia não grava nada", () => {
  test("só a prévia: o gravador nunca é chamado e o cadastro fica como estava", async () => {
    const { importacao, banco } = montar();
    await previaDe(importacao, arquivoDoCenario());
    // O admin cancelou: a tela descarta o estado e não chama mais nada.
    expect(banco.gravacoes).toBe(0);
    expect(banco.associados.size).toBe(1);
    expect(banco.lojas.size).toBe(1);
    expect(banco.vinculos.size).toBe(1);
  });

  test("ver a prévia várias vezes também não grava", async () => {
    const { importacao, banco } = montar();
    await previaDe(importacao, arquivoDoCenario());
    await previaDe(importacao, arquivoDoCenario());
    expect(banco.gravacoes).toBe(0);
  });
});

describe("idempotência e associado que já existe", () => {
  test("importar a mesma planilha de novo não duplica nada", async () => {
    const { importacao, banco } = montar();
    const arquivo = arquivoDoCenario();
    const primeira = await previaDe(importacao, arquivo);
    await importacao.confirmar(arquivo, primeira.impressao);
    const antes = {
      associados: banco.associados.size,
      lojas: banco.lojas.size,
      vinculos: banco.vinculos.size,
    };

    const segunda = await previaDe(importacao, arquivo);
    expect(segunda.resumo).toMatchObject({ validas: 0, jaExistem: 3 });
    expect(segunda.linhas.slice(0, 3).map((l) => l.situacao)).toEqual([
      "ja-existe",
      "ja-existe",
      "ja-existe",
    ]);

    const resposta = await importacao.confirmar(arquivo, segunda.impressao);
    expect(resposta).toMatchObject({
      status: 200,
      gravado: {
        associadosCriados: 0,
        lojasCriadas: 0,
        emailsGravados: 0,
        vinculosCriados: 0,
      },
      jaExistiam: 3,
    });
    expect({
      associados: banco.associados.size,
      lojas: banco.lojas.size,
      vinculos: banco.vinculos.size,
    }).toEqual(antes);
  });

  test("associado que já existe ganha lojas e e-mails novos", async () => {
    const { importacao, banco, idDoMarcos } = montar();
    const bytes = criarCsv([
      CABECALHO_DO_MODELO,
      // O mesmo nome, com outro acento e outras maiúsculas.
      [
        "MARCOS  prado",
        cnpjDeTeste(7),
        "Prado Filial",
        "",
        "Maringá",
        "novo@exemplo.com.br; marcos@exemplo.com.br",
        "Drogaria Nova",
      ],
      // A loja que ele já tem, com a pasta que já está ligada a ele.
      [
        "Marcos Prado",
        CNPJ_MARCOS,
        "Cadastrada antes",
        "",
        "",
        "",
        "Drogaria Ocupada",
      ],
    ]);
    const arquivo = { nome: "a.csv", bytes };
    const previa = await previaDe(importacao, arquivo);
    expect(previa.linhas.map((l) => l.situacao)).toEqual([
      "valida",
      "ja-existe",
    ]);
    expect(previa.associados).toEqual([
      { nome: "MARCOS prado", existente: true, linhas: [2, 3] },
    ]);

    const resposta = await importacao.confirmar(arquivo, previa.impressao);
    expect(resposta).toMatchObject({
      status: 200,
      gravado: {
        associadosCriados: 0,
        lojasCriadas: 1,
        emailsGravados: 1,
        vinculosCriados: 1,
      },
    });
    expect(banco.associados.size).toBe(1);
    expect(banco.associados.get(idDoMarcos)?.emails).toEqual([
      "marcos@exemplo.com.br",
      "novo@exemplo.com.br",
    ]);
    expect(banco.lojas.get(cnpjDeTeste(7))?.associadoId).toBe(idDoMarcos);
  });

  test("associado que já existe não precisa de e-mail na planilha", async () => {
    const { importacao } = montar();
    const bytes = criarCsv([
      CABECALHO_DO_MODELO,
      [
        "Marcos Prado",
        cnpjDeTeste(7),
        "Prado Filial",
        "",
        "",
        "",
        "Drogaria Nova",
      ],
    ]);
    const previa = await previaDe(importacao, { nome: "a.csv", bytes });
    expect(previa.linhas[0].situacao).toBe("valida");
  });

  test("planilha só com linhas ruins: não há o que gravar", async () => {
    const { importacao, banco } = montar();
    const bytes = criarCsv([
      CABECALHO_DO_MODELO,
      [
        "Ana",
        CNPJ_ERRADO,
        "Ana Ltda",
        "",
        "",
        "ana@exemplo.com.br",
        "Drogaria Nova",
      ],
    ]);
    const arquivo = { nome: "a.csv", bytes };
    const previa = await previaDe(importacao, arquivo);
    const resposta = await importacao.confirmar(arquivo, previa.impressao);
    expect(resposta.status).toBe(400);
    expect(banco.gravacoes).toBe(0);
  });
});

describe("a planilha ou o cadastro mudou entre a prévia e a confirmação", () => {
  test("CNPJ cadastrado no meio do caminho: 409, nada gravado e nova prévia", async () => {
    const { importacao, banco, idDoMarcos } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);

    banco.cadastrarLoja(CNPJ_MARIA_1, idDoMarcos);
    const resposta = await importacao.confirmar(arquivo, previa.impressao);

    expect(resposta.status).toBe(409);
    if (resposta.status !== 409) return;
    expect(resposta.erro).toContain("mudou desde a prévia");
    expect(resposta.previa?.linhas[0].motivos.map((m) => m.codigo)).toEqual([
      "cnpj-ja-cadastrado",
    ]);
    expect(banco.gravacoes).toBe(0);
    expect(banco.associados.size).toBe(1);
  });

  test("pasta renomeada no SharePoint: 409 e nada gravado", async () => {
    const { importacao, banco, pastas } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);

    pastas.pastas = pastas.pastas.map((p) =>
      p.id === "p-sao-joao" ? { ...p, nome: "Drogaria São João (antiga)" } : p,
    );
    const resposta = await importacao.confirmar(arquivo, previa.impressao);

    expect(resposta.status).toBe(409);
    expect(banco.gravacoes).toBe(0);
  });

  test("um arquivo diferente do da prévia: 409 e nada gravado", async () => {
    const { importacao, banco } = montar();
    const previa = await previaDe(importacao, arquivoDoCenario());

    const outro = arquivoDoCenario([
      [
        "Ivo",
        cnpjDeTeste(7),
        "Ivo Ltda",
        "",
        "",
        "ivo@exemplo.com.br",
        "Drogaria Nova",
      ],
    ]);
    const resposta = await importacao.confirmar(outro, previa.impressao);

    expect(resposta.status).toBe(409);
    expect(banco.gravacoes).toBe(0);
  });

  test("sem a impressão da prévia não grava", async () => {
    const { importacao, banco } = montar();
    const resposta = await importacao.confirmar(arquivoDoCenario(), "");
    expect(resposta.status).toBe(409);
    expect(banco.gravacoes).toBe(0);
  });

  test("restrição única violada na gravação: 409 e nova prévia", async () => {
    const { importacao, banco } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);
    banco.falharCom = new ConflitoNaGravacao();

    const resposta = await importacao.confirmar(arquivo, previa.impressao);

    expect(resposta.status).toBe(409);
    expect(banco.gravacoes).toBe(1);
    expect(banco.associados.size).toBe(1);
  });
});

describe("acesso, limites e dependências", () => {
  test("sem sessão de admin: 401 e nada é consultado", async () => {
    const { importacao, sessao, pastas, banco, limitador } = montar();
    sessao.adminId = null;
    const arquivo = arquivoDoCenario();

    expect(await importacao.previsualizar(arquivo)).toMatchObject({
      status: 401,
    });
    expect(await importacao.confirmar(arquivo, "x")).toMatchObject({
      status: 401,
    });
    expect(pastas.chamadas).toBe(0);
    expect(banco.consultas).toBe(0);
    expect(banco.gravacoes).toBe(0);
    expect(limitador.chamadas).toEqual([]);
  });

  test("dependências não configuradas: 503, e nada é gravado", async () => {
    const importacao = criarImportacao(() => {
      throw new DependenciasNaoConfiguradas();
    }, vi.fn());
    const arquivo = arquivoDoCenario();
    expect(await importacao.previsualizar(arquivo)).toMatchObject({
      status: 503,
    });
    expect(await importacao.confirmar(arquivo, "x")).toMatchObject({
      status: 503,
    });
  });

  test("uma porta que lança DependenciasNaoConfiguradas também dá 503", async () => {
    const { importacao, pastas } = montar();
    pastas.falhar = new DependenciasNaoConfiguradas();
    expect(await importacao.previsualizar(arquivoDoCenario())).toMatchObject({
      status: 503,
    });
  });

  test("o Graph fora do ar: 502, e nada é gravado", async () => {
    const { importacao, pastas, banco } = montar();
    const previa = await previaDe(importacao, arquivoDoCenario());
    pastas.falhar = new Error("Graph fora do ar");

    expect(await importacao.previsualizar(arquivoDoCenario())).toMatchObject({
      status: 502,
    });
    expect(
      await importacao.confirmar(arquivoDoCenario(), previa.impressao),
    ).toMatchObject({ status: 502 });
    expect(banco.gravacoes).toBe(0);
  });

  test("falha inesperada: 500 com mensagem genérica", async () => {
    const { importacao, banco } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);
    banco.falharCom = new Error("senha do banco: 123");

    const resposta = await importacao.confirmar(arquivo, previa.impressao);
    expect(resposta.status).toBe(500);
    expect(JSON.stringify(resposta)).not.toContain("senha");
  });

  test("limite de taxa: 20 prévias e 10 confirmações por hora, por admin", async () => {
    const { importacao, limitador } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);
    await importacao.confirmar(arquivo, previa.impressao);

    expect(limitador.chamadas).toEqual([
      {
        chave: "importacao:previa:admin-1",
        limite: { maximo: 20, janelaMs: 3_600_000 },
      },
      {
        chave: "importacao:confirmacao:admin-1",
        limite: { maximo: 10, janelaMs: 3_600_000 },
      },
    ]);
  });

  test("limite estourado: 429 com o tempo de espera, sem ler a planilha", async () => {
    const { importacao, limitador, pastas, banco } = montar();
    limitador.recusar = true;
    const arquivo = arquivoDoCenario();

    const previa = await importacao.previsualizar(arquivo);
    expect(previa).toMatchObject({ status: 429, tentarDeNovoEmMs: 90_000 });
    expect("erro" in previa && previa.erro).toContain("2 minutos");
    expect(await importacao.confirmar(arquivo, "x")).toMatchObject({
      status: 429,
    });
    expect(pastas.chamadas).toBe(0);
    expect(banco.gravacoes).toBe(0);
  });
});

describe("logs", () => {
  test("não levam CNPJ, e-mail, nome nem pasta, nem na falha", async () => {
    const eventos: Record<string, unknown>[] = [];

    // O fluxo inteiro, uma recusa da planilha e o Graph fora do ar.
    const feliz = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(feliz.importacao, arquivo);
    await feliz.importacao.confirmar(arquivo, previa.impressao);
    feliz.pastas.falhar = new Error("falhou com maria@exemplo.com.br");
    await feliz.importacao.previsualizar(arquivo);
    await feliz.importacao.previsualizar({
      nome: "a.csv",
      bytes: criarCsv([
        ["Maria Silva", "x"],
        ["1", "2"],
      ]),
    });
    eventos.push(...feliz.eventos);

    // A gravação que falha com dados pessoais na mensagem.
    const falha = montar();
    const previaDaFalha = await previaDe(falha.importacao, arquivo);
    falha.banco.falharCom = new Error(`falhou no CNPJ ${CNPJ_MARIA_1}`);
    await falha.importacao.confirmar(arquivo, previaDaFalha.impressao);
    eventos.push(...falha.eventos);

    expect(eventos.map((e) => e.evento)).toEqual(
      expect.arrayContaining([
        "previa",
        "gravada",
        "erro",
        "planilha-recusada",
      ]),
    );
    const texto = JSON.stringify(eventos);
    for (const proibido of [
      CNPJ_MARIA_1,
      CNPJ_JOAO,
      "exemplo.com.br",
      "Maria",
      "João",
      "Farmácia",
      "Drogaria",
      "Silva",
      "Graph",
      "falhou",
    ]) {
      expect(texto).not.toContain(proibido);
    }
  });

  test("registram os números da prévia e da gravação", async () => {
    const { importacao, eventos } = montar();
    const arquivo = arquivoDoCenario();
    const previa = await previaDe(importacao, arquivo);
    await importacao.confirmar(arquivo, previa.impressao);

    expect(eventos).toContainEqual({
      evento: "previa",
      linhas: 12,
      validas: 3,
      comErro: 9,
    });
    expect(eventos).toContainEqual({
      evento: "gravada",
      associadosCriados: 2,
      lojasCriadas: 3,
      emailsGravados: 3,
      vinculosCriados: 3,
    });
  });
});
