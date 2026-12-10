import { expect, test } from "vitest";

import { calcularImpressao } from "@/lib/importacao/impressao";
import { PREVIA_DE_IMPORTACAO } from "@/app/previa/dados-de-importacao";

const previa = PREVIA_DE_IMPORTACAO;
const bytes = new TextEncoder().encode("planilha");

test("a mesma planilha e a mesma prévia dão a mesma impressão (SHA-256 em hexa)", () => {
  const a = calcularImpressao(bytes, previa);
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(calcularImpressao(bytes, structuredClone(previa))).toBe(a);
});

test("um byte diferente na planilha muda a impressão", () => {
  expect(
    calcularImpressao(new TextEncoder().encode("planilhA"), previa),
  ).not.toBe(calcularImpressao(bytes, previa));
});

test("qualquer mudança no resultado da prévia muda a impressão", () => {
  const outra = structuredClone(previa);
  outra.linhas[0].dados.pastaId = "outra-pasta";
  expect(calcularImpressao(bytes, outra)).not.toBe(
    calcularImpressao(bytes, previa),
  );
});
