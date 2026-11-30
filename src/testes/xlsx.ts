import { criarZip } from "@/testes/zip";

// Monta uma planilha .xlsx mínima para os testes da importação, sem depender de
// arquivo de fixture.

export type CelulaDeTeste =
  | string
  | number
  | boolean
  | null
  /** Um número como o Excel o guarda, por exemplo "1.1222333000181E+13". */
  | { numeroBruto: string }
  /** O resultado em cache de uma fórmula. */
  | { formula: string; valor: string | number }
  /** Uma data, como número de série do Excel. */
  | { data: number };

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function letra(coluna: number): string {
  return String.fromCharCode(65 + coluna);
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const ESPACO_PRINCIPAL =
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const ESPACO_DAS_RELACOES =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const TIPO_DA_RELACAO =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export type OpcoesDoXlsx = {
  /** Grava as partes com descritor de dados (bit 3), como os geradores em fluxo. */
  descritor?: boolean;
  /** XML cru acrescentado ao fim de <sheetData>, para forjar endereços. */
  xmlExtraDaAba?: string;
  /** Nome da primeira aba (o padrão é "Associados"). */
  nomeDaAba?: string;
  /** Mais abas, depois da primeira, cada uma com as suas linhas. */
  outrasAbas?: { nome: string; linhas: CelulaDeTeste[][] }[];
  /** Intervalos mesclados da primeira aba, como "A2:A3" (só o `<mergeCells>`). */
  mesclar?: string[];
};

export function criarXlsx(
  linhas: CelulaDeTeste[][],
  opcoes: OpcoesDoXlsx = {},
): Uint8Array {
  const textos: string[] = [];
  const indiceDoTexto = (texto: string): number => {
    const achado = textos.indexOf(texto);
    if (achado >= 0) return achado;
    textos.push(texto);
    return textos.length - 1;
  };

  const montarLinhas = (linhasDaAba: CelulaDeTeste[][]) =>
    linhasDaAba
      .map((linha, i) => {
        const celulas = linha
          .map((celula, j) => {
            const ref = `${letra(j)}${i + 1}`;
            if (celula === null) return "";
            if (typeof celula === "string") {
              return `<c r="${ref}" t="s"><v>${indiceDoTexto(celula)}</v></c>`;
            }
            if (typeof celula === "number") {
              return `<c r="${ref}"><v>${celula}</v></c>`;
            }
            if (typeof celula === "boolean") {
              return `<c r="${ref}" t="b"><v>${celula ? 1 : 0}</v></c>`;
            }
            if ("numeroBruto" in celula) {
              return `<c r="${ref}"><v>${celula.numeroBruto}</v></c>`;
            }
            if ("formula" in celula) {
              const ehTexto = typeof celula.valor === "string";
              return `<c r="${ref}"${ehTexto ? ' t="str"' : ""}><f>${escapar(celula.formula)}</f><v>${escapar(String(celula.valor))}</v></c>`;
            }
            return `<c r="${ref}" s="1"><v>${celula.data}</v></c>`;
          })
          .join("");
        return `<row r="${i + 1}">${celulas}</row>`;
      })
      .join("");
  const xmlDasLinhas = montarLinhas(linhas);
  const outras = opcoes.outrasAbas ?? [];
  const xmlDasOutras = outras.map((aba) => montarLinhas(aba.linhas));
  const numeroDaAba = (i: number) => i + 2;

  const parte = (nome: string, xml: string) => ({
    nome,
    deflate: true,
    descritor: opcoes.descritor,
    dados: new TextEncoder().encode(XML + xml),
  });

  return criarZip([
    parte(
      "[Content_Types].xml",
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${outras.map((_, i) => `<Override PartName="/xl/worksheets/sheet${numeroDaAba(i)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    parte(
      "_rels/.rels",
      `<Relationships xmlns="${ESPACO_DAS_RELACOES}"><Relationship Id="rId1" Type="${TIPO_DA_RELACAO}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    parte(
      "xl/workbook.xml",
      `<workbook xmlns="${ESPACO_PRINCIPAL}" xmlns:r="${TIPO_DA_RELACAO}"><sheets><sheet name="${escapar(opcoes.nomeDaAba ?? "Associados")}" sheetId="1" r:id="rId1"/>${outras.map((aba, i) => `<sheet name="${escapar(aba.nome)}" sheetId="${numeroDaAba(i)}" r:id="rId${10 + i}"/>`).join("")}</sheets></workbook>`,
    ),
    parte(
      "xl/_rels/workbook.xml.rels",
      `<Relationships xmlns="${ESPACO_DAS_RELACOES}"><Relationship Id="rId1" Type="${TIPO_DA_RELACAO}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${TIPO_DA_RELACAO}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId3" Type="${TIPO_DA_RELACAO}/styles" Target="styles.xml"/>${outras.map((_, i) => `<Relationship Id="rId${10 + i}" Type="${TIPO_DA_RELACAO}/worksheet" Target="worksheets/sheet${numeroDaAba(i)}.xml"/>`).join("")}</Relationships>`,
    ),
    parte(
      "xl/styles.xml",
      `<styleSheet xmlns="${ESPACO_PRINCIPAL}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    ),
    parte(
      "xl/sharedStrings.xml",
      `<sst xmlns="${ESPACO_PRINCIPAL}" count="${textos.length}" uniqueCount="${textos.length}">${textos.map((t) => `<si><t xml:space="preserve">${escapar(t)}</t></si>`).join("")}</sst>`,
    ),
    parte(
      "xl/worksheets/sheet1.xml",
      `<worksheet xmlns="${ESPACO_PRINCIPAL}"><sheetData>${xmlDasLinhas}${opcoes.xmlExtraDaAba ?? ""}</sheetData>${opcoes.mesclar ? `<mergeCells count="${opcoes.mesclar.length}">${opcoes.mesclar.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : ""}</worksheet>`,
    ),
    ...xmlDasOutras.map((xml, i) =>
      parte(
        `xl/worksheets/sheet${numeroDaAba(i)}.xml`,
        `<worksheet xmlns="${ESPACO_PRINCIPAL}"><sheetData>${xml}</sheetData></worksheet>`,
      ),
    ),
  ]);
}
