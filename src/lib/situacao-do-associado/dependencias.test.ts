import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import * as dependencias from "@/lib/situacao-do-associado/dependencias";
import { DependenciasNaoConfiguradas } from "@/lib/situacao-do-associado/portas";

describe("fábricas da situação do associado", () => {
  test("existe pelo menos uma fábrica (o test.each abaixo não passa vazio)", () => {
    expect(Object.keys(dependencias).length).toBeGreaterThan(0);
  });

  test.each(Object.entries(dependencias))(
    "%s lança DependenciasNaoConfiguradas até os cards #5, #7 e #10",
    (_nome, fabrica) => {
      expect(() => (fabrica as () => unknown)()).toThrow(
        DependenciasNaoConfiguradas,
      );
    },
  );
});
