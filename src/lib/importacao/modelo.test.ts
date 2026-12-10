import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "vitest";

import { mapearCabecalho } from "@/lib/importacao/cabecalho";
import { lerCsv } from "@/lib/importacao/ler-csv";
import { CAMINHO_DO_MODELO } from "@/lib/importacao/limites";

const caminho = join(process.cwd(), "public", CAMINHO_DO_MODELO);

test("o modelo é UTF-8 com BOM, separado por ponto e vírgula, só com o cabeçalho", () => {
  const bytes = readFileSync(caminho);
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);

  const linhas = lerCsv(bytes);
  expect(linhas).toHaveLength(1);
  expect(linhas[0]).toHaveLength(7);
  expect(bytes.toString("utf-8")).toContain(";");
});

test("o cabeçalho do modelo é aceito pela importação, com todas as colunas", () => {
  const [cabecalho] = lerCsv(readFileSync(caminho));
  const { colunas, ignoradas } = mapearCabecalho(cabecalho);
  expect(ignoradas).toEqual([]);
  expect(Object.values(colunas)).toEqual([0, 1, 2, 3, 4, 5, 6]);
});
