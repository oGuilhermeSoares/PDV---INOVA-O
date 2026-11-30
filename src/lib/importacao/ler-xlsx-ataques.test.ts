import { describe, expect, test } from "vitest";

import { lerXlsx } from "@/lib/importacao/ler-xlsx";
import { PlanilhaRecusada } from "@/lib/importacao/tipos";
import { criarXlsx } from "@/testes/xlsx";
import { criarZip, type EntradaDeZip } from "@/testes/zip";

// Regressão dos achados do security (card #15): cada arquivo hostil passa por
// `lerXlsx` inteiro (verificação do zip + biblioteca) e tem de ser recusado
// logo, sem a biblioteca montar o que ele promete. Sem a verificação, os três
// derrubam o processo por falta de memória ou travam por minutos.

const MB = 1024 * 1024;
const LIMITE_EM_MS = 3000;
const codificar = (texto: string) => new TextEncoder().encode(texto);

const ESPACO = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELACOES = "http://schemas.openxmlformats.org/package/2006/relationships";
const TIPO =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CELULA_LEGITIMA =
  '<row r="1"><c r="A1" t="inlineStr"><is><t>ok</t></is></c></row>';

/** As três partes mínimas de um .xlsx, com a aba dada. */
function partes(xmlDaAba: string): EntradaDeZip[] {
  const parte = (nome: string, xml: string): EntradaDeZip => ({
    nome,
    deflate: true,
    dados: codificar(xml),
  });
  return [
    parte(
      "xl/workbook.xml",
      `<workbook xmlns="${ESPACO}" xmlns:r="${TIPO}"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    parte(
      "xl/_rels/workbook.xml.rels",
      `<Relationships xmlns="${RELACOES}"><Relationship Id="rId1" Type="${TIPO}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    parte(
      "xl/worksheets/sheet1.xml",
      `<worksheet xmlns="${ESPACO}"><sheetData>${xmlDaAba}</sheetData></worksheet>`,
    ),
  ];
}

async function recusada(bytes: Uint8Array): Promise<PlanilhaRecusada> {
  const inicio = Date.now();
  const erro = await lerXlsx(bytes).then(
    () => null,
    (e: unknown) => e,
  );
  expect(Date.now() - inicio).toBeLessThan(LIMITE_EM_MS);
  expect(erro).toBeInstanceOf(PlanilhaRecusada);
  return erro as PlanilhaRecusada;
}

describe("lerXlsx contra arquivos hostis", () => {
  test("recusa a entrada local escondida fora do diretório central", async () => {
    // 30 MB de XML que só o cabeçalho local registra: a biblioteca o leria.
    const escondida = codificar(
      `<worksheet xmlns="${ESPACO}"><sheetData>${CELULA_LEGITIMA}</sheetData></worksheet>` +
        " ".repeat(30 * MB),
    );
    const zip = criarZip([
      {
        nome: "xl/worksheets/sheet1.xml",
        dados: escondida,
        deflate: true,
        escondida: true,
      },
      ...partes(CELULA_LEGITIMA),
    ]);
    expect((await recusada(zip)).codigo).toBe("zip");
  });

  test("recusa o cabeçalho local com tamanho mentiroso", async () => {
    // O diretório central diz a verdade; o cabeçalho local declara 1,5 GB.
    const entradas = partes(CELULA_LEGITIMA);
    entradas[2].tamanhoLocal = 1500 * MB;
    expect((await recusada(criarZip(entradas))).codigo).toBe("zip");
  });

  test("recusa a célula em XFD1048576", async () => {
    const xlsx = criarXlsx([["Nome"]], {
      xmlExtraDaAba:
        '<row r="1048576"><c r="XFD1048576" t="inlineStr"><is><t>y</t></is></c></row>',
    });
    expect((await recusada(xlsx)).codigo).toBe("dimensao");
  });

  test('recusa a linha <row r="1e9">', async () => {
    const xlsx = criarXlsx([["Nome"]], {
      xmlExtraDaAba:
        '<row r="1e9"><c r="A1e9" t="inlineStr"><is><t>y</t></is></c></row>',
    });
    expect((await recusada(xlsx)).codigo).toBe("dimensao");
  });

  test("a planilha mínima desta suíte, sem o ataque, é lida", async () => {
    const { matriz } = await lerXlsx(criarZip(partes(CELULA_LEGITIMA)));
    expect(matriz).toEqual([["ok"]]);
  });
});
