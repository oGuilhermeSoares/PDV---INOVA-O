import { expect, test } from "vitest";

import { GRUPOS } from "./grupos-da-previa";

test("a página de prévia não repete grupo nem título", () => {
  const grupos = GRUPOS.map((g) => g.grupo);
  expect(new Set(grupos).size).toBe(grupos.length);
  const titulos = GRUPOS.map((g) => g.titulo);
  expect(new Set(titulos).size).toBe(titulos.length);
});
