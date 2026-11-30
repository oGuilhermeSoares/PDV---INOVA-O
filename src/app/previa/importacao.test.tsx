import type { ReactElement } from "react";
import { expect, test } from "vitest";

import { TELAS } from "@/app/previa/telas";
import { renderizar } from "@/testes/renderizar";

const CHAVES = [
  "importar-enviar",
  "importar-recusada",
  "importar-previa",
  "importar-previa-sem-erros",
  "importar-previa-so-erros",
  "importar-mudou",
  "importar-concluido",
];

test("o grupo Admin da prévia tem as telas de importação", () => {
  const doGrupo = Object.entries(TELAS)
    .filter(([, item]) => item.grupo === "Admin")
    .map(([chave]) => chave);
  expect(doGrupo).toEqual(CHAVES);
});

test.each(CHAVES)("a tela %s desenha, com o título da página", (chave) => {
  const html = renderizar(TELAS[chave].tela as ReactElement);
  expect(html).toContain("Importar associados");
  expect(html).toContain("Etapas da importação");
});

test("a prévia de exemplo mostra os erros por linha", () => {
  const html = renderizar(TELAS["importar-previa"].tela as ReactElement);
  expect(html).toContain("CNPJ inválido");
  expect(html).toContain("Pasta não encontrada");
  expect(html).toContain("Confirmar importação de 4 linhas");
});

test("a tela de concluído mostra o que foi gravado", () => {
  const html = renderizar(TELAS["importar-concluido"].tela as ReactElement);
  expect(html).toContain("Importação concluída");
});
