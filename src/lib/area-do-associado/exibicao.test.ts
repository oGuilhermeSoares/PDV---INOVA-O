import { describe, expect, test } from "vitest";

import {
  ehMidia,
  modoDeExibicao,
  passoDaTecla,
  passoDoArraste,
} from "@/lib/loja";

describe("modoDeExibicao", () => {
  test.each([
    ["a.jpg", "foto-no-navegador"],
    ["a.JPEG", "foto-no-navegador"],
    ["a.png", "foto-no-navegador"],
    ["a.webp", "foto-no-navegador"],
    ["a.gif", "foto-no-navegador"],
    ["IMG_1.HEIC", "foto-convertida"],
    ["IMG_1.heif", "foto-convertida"],
    ["v.mp4", "video"],
    ["v.MOV", "video"],
    ["v.webm", "video"],
    ["r.pdf", "pdf"],
    ["r.PDF", "pdf"],
    ["p.xlsx", "baixar"],
    ["sem-extensao", "baixar"],
    ["a.docx", "baixar"],
  ])("%s -> %s", (nome, modo) => {
    expect(modoDeExibicao(nome)).toBe(modo);
  });
});

describe("ehMidia", () => {
  test("foto e vídeo são mídia; PDF e planilha não", () => {
    expect(ehMidia("a.jpg")).toBe(true);
    expect(ehMidia("a.heic")).toBe(true);
    expect(ehMidia("a.mp4")).toBe(true);
    expect(ehMidia("a.pdf")).toBe(false);
    expect(ehMidia("a.xlsx")).toBe(false);
  });
});

describe("passoDaTecla", () => {
  test("setas andam, o resto não faz nada", () => {
    expect(passoDaTecla("ArrowRight")).toBe(1);
    expect(passoDaTecla("ArrowLeft")).toBe(-1);
    expect(passoDaTecla("Escape")).toBeNull();
    expect(passoDaTecla("a")).toBeNull();
  });
});

describe("passoDoArraste", () => {
  test("para a esquerda avança; para a direita volta", () => {
    expect(passoDoArraste(-60, 5)).toBe(1);
    expect(passoDoArraste(60, -5)).toBe(-1);
  });

  test("abaixo do mínimo, ou não mais horizontal que vertical, não troca", () => {
    expect(passoDoArraste(-49, 0)).toBeNull();
    expect(passoDoArraste(60, 80)).toBeNull();
    expect(passoDoArraste(60, 60)).toBeNull();
  });

  test("o mínimo é exatamente 50 e pode ser trocado", () => {
    expect(passoDoArraste(-50, 0)).toBe(1);
    expect(passoDoArraste(-30, 0, 20)).toBe(1);
  });
});

describe("limiares dos gestos", () => {
  test.each([
    [-50, 0, 1],
    [-49, 0, null],
    [60, 60, null],
    [-60, 59, 1],
    [50, 0, -1],
    [Number.NaN, 0, null],
    [-60, Number.NaN, null],
    [Number.POSITIVE_INFINITY, 0, null],
  ])("passoDoArraste(%s, %s) = %s", (dx, dy, esperado) => {
    expect(passoDoArraste(dx, dy)).toBe(esperado);
  });

  test.each(["ArrowUp", "arrowright", "ArrowDown", "", " "])(
    "passoDaTecla(%j) = null",
    (tecla) => {
      expect(passoDaTecla(tecla)).toBeNull();
    },
  );
});
