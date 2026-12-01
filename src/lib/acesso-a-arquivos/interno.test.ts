import { describe, expect, test } from "vitest";

import { ehInterno } from "@/lib/acesso-a-arquivos/interno";

describe("ehInterno", () => {
  test.each([
    "Interno",
    "interno",
    "INTERNO",
    " Interno ",
    "Interno.",
    "_Interno",
    "(Interno)",
    "Inter no",
    "Ínterno",
    "Inter​no",
    "Ｉｎｔｅｒｎｏ",
  ])("%j é interno", (nome) => {
    expect(ehInterno(nome)).toBe(true);
  });

  test.each(["Internos", "Interno 2", "Interno (2)", "Externo", "", "Estudos"])(
    "%j aparece para o associado",
    (nome) => {
      expect(ehInterno(nome)).toBe(false);
    },
  );
});
