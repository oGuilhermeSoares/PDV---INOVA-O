import { describe, expect, test } from "vitest";

import { ehInterno } from "@/lib/acesso-a-arquivos/interno";
import {
  classificarMudanca,
  ehArquivoDeSistema,
  ehPastaInterna,
} from "@/lib/aviso-automatico/arquivo-novo";
import type { MudancaDeItem } from "@/lib/aviso-automatico/portas";

const MIN = 60_000;
const DESDE = new Date("2026-12-02T12:00:00Z");
const OPCOES = { desde: DESDE, margemMs: 10 * MIN };

const mudanca = (extra: Partial<MudancaDeItem> = {}): MudancaDeItem => ({
  itemId: "i1",
  driveId: "d1",
  nome: "IMG_0001.jpg",
  paiId: "pasta",
  ehPasta: false,
  apagado: false,
  criadoEm: new Date("2026-12-02T12:05:00Z"),
  criadoPorApp: false,
  ...extra,
});

describe("ehArquivoDeSistema", () => {
  test.each([
    "~$Relatorio.docx",
    ".~lock.planilha.xlsx#",
    "Thumbs.db",
    "THUMBS.DB",
    "desktop.ini",
    "Desktop.INI",
    ".DS_Store",
    "._IMG_0001.jpg",
    "arquivo.tmp",
    "ARQUIVO.TMP",
  ])("%s é de sistema", (nome) => {
    expect(ehArquivoDeSistema(nome)).toBe(true);
  });

  test.each(["IMG_0001.jpg", "relatorio.pdf", "tmp.pdf", "meu.tmp.docx"])(
    "%s não é de sistema",
    (nome) => {
      expect(ehArquivoDeSistema(nome)).toBe(false);
    },
  );
});

describe("ehPastaInterna", () => {
  // Tem de dar o mesmo resultado que a regra do #12 (acesso-a-arquivos/interno).
  test.each([
    "Interno",
    "  INTERNO ",
    "Interno.",
    "_Interno",
    "Inter​no",
    "Ｉｎｔｅｒｎｏ",
    "Inter-no",
    ".interno",
    "Ínterno",
  ])("%j é interno", (nome) => {
    expect(ehPastaInterna(nome)).toBe(true);
    expect(ehInterno(nome)).toBe(true);
  });

  test.each(["Interno (2)", "Internos", "Interno 2026", "Antes", ""])(
    "%j não é interno",
    (nome) => {
      expect(ehPastaInterna(nome)).toBe(false);
      expect(ehInterno(nome)).toBe(false);
    },
  );
});

describe("classificarMudanca", () => {
  test("arquivo criado depois do último delta é novo", () => {
    expect(classificarMudanca(mudanca(), OPCOES)).toBe("novo");
  });

  test("a margem de 10 minutos conta, com o limite exato incluído", () => {
    const naMargem = mudanca({
      criadoEm: new Date(DESDE.getTime() - 10 * MIN),
    });
    expect(classificarMudanca(naMargem, OPCOES)).toBe("novo");
    const fora = mudanca({
      criadoEm: new Date(DESDE.getTime() - 10 * MIN - 1),
    });
    expect(classificarMudanca(fora, OPCOES)).toBe("renomeado");
  });

  test("createdDateTime antigo (editado, renomeado, movido para dentro) não conta", () => {
    const antigo = mudanca({ criadoEm: new Date("2026-11-01T10:00:00Z") });
    expect(classificarMudanca(antigo, OPCOES)).toBe("renomeado");
  });

  test("pasta nunca conta", () => {
    expect(classificarMudanca(mudanca({ ehPasta: true }), OPCOES)).toBe(
      "ignorar",
    );
  });

  test("arquivo enviado pelo associado (app) não conta", () => {
    expect(classificarMudanca(mudanca({ criadoPorApp: true }), OPCOES)).toBe(
      "ignorar",
    );
  });

  test("arquivo de sistema não conta", () => {
    expect(classificarMudanca(mudanca({ nome: "~$Plano.docx" }), OPCOES)).toBe(
      "ignorar",
    );
  });

  test("apagado sai do lote", () => {
    expect(classificarMudanca(mudanca({ apagado: true }), OPCOES)).toBe(
      "apagado",
    );
  });
});
