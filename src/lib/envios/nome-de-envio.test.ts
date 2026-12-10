import { describe, expect, test } from "vitest";

import { TAMANHO_MAXIMO } from "@/lib/envios/limites";
import {
  ACCEPT,
  EXTENSOES_ACEITAS,
  assinaturaConfere,
  extensaoDe,
  nomeDeEnvioConfere,
  sanitizarNome,
  validarArquivo,
} from "@/lib/envios/nome-de-envio";

describe("extensaoDe", () => {
  test("pega o que vem depois do último ponto, em minúsculas", () => {
    expect(extensaoDe("Foto.JPG")).toBe("jpg");
    expect(extensaoDe("foto.jpg.exe")).toBe("exe");
    expect(extensaoDe("semextensao")).toBe("");
  });
});

describe("sanitizarNome", () => {
  test("mantém um nome comum e põe a extensão em minúsculas", () => {
    expect(sanitizarNome("foto.jpg")).toBe("foto.jpg");
    expect(sanitizarNome("FOTO.JPG")).toBe("FOTO.jpg");
  });

  test("remove os caracteres que o SharePoint recusa", () => {
    expect(sanitizarNome('a"b*c:d<e>f?g/h\\i|j.png')).toBe("abcdefghij.png");
    expect(sanitizarNome("#promo 100%~.jpg")).toBe("promo 100.jpg");
  });

  test("remove caracteres de controle", () => {
    expect(sanitizarNome("a\u0000b\u0007c\u007f.jpg")).toBe("abc.jpg");
  });

  test("tira pontos e espaços das pontas do nome", () => {
    expect(sanitizarNome("  ..foto..  .jpg")).toBe("foto.jpg");
  });

  test("remove caracteres invisíveis e de direção do texto", () => {
    const invisiveis = [
      "​",
      "‌",
      "‍",
      "‎",
      "‏",
      "‪",
      "‫",
      "‬",
      "‭",
      "‮",
      "⁦",
      "⁧",
      "⁨",
      "⁩",
      "﻿",
    ];
    for (const c of invisiveis) {
      expect(sanitizarNome(`fo${c}to${c}.jpg`)).toBe("foto.jpg");
    }
    // O truque clássico: "foto‮gpj.exe" parece "fotoexe.jpg".
    expect(sanitizarNome("foto‮gpj.png")).toBe("fotogpj.png");
  });

  test("normaliza para NFC", () => {
    expect(sanitizarNome("café.jpg")).toBe("café.jpg");
  });

  test("nome reservado do Windows ganha um sublinhado", () => {
    expect(sanitizarNome("CON.jpg")).toBe("_CON.jpg");
    expect(sanitizarNome("com1.png")).toBe("_com1.png");
    expect(sanitizarNome("Lpt9.mov")).toBe("_Lpt9.mov");
    expect(sanitizarNome("nul.mp4")).toBe("_nul.mp4");
    expect(sanitizarNome("conta.jpg")).toBe("conta.jpg");
  });

  test("trata _vti_ e forms", () => {
    expect(sanitizarNome("_vti_cnf.jpg")).toBe("vti_cnf.jpg");
    expect(sanitizarNome("forms.jpg")).toBe("_forms.jpg");
  });

  test("base vazia vira 'arquivo'", () => {
    expect(sanitizarNome(".jpg")).toBe("arquivo.jpg");
    expect(sanitizarNome("###.png")).toBe("arquivo.png");
  });

  test("limita a 120 caracteres, preservando a extensão", () => {
    const nome = sanitizarNome(`${"x".repeat(300)}.mov`);
    expect(nome).toHaveLength(120);
    expect(nome.endsWith(".mov")).toBe(true);
  });

  test("não corta um emoji ao meio", () => {
    const nome = sanitizarNome(`${"😀".repeat(200)}.png`);
    expect(Array.from(nome)).toHaveLength(120);
    expect(nome.endsWith(".png")).toBe(true);
    expect(nome).not.toContain("�");
    expect(nome.normalize("NFC")).toBe(nome);
  });
});

describe("validarArquivo", () => {
  const base = { nome: "foto.jpg", tamanho: 1000, tipo: "image/jpeg" };

  test("aceita um JPG", () => {
    expect(validarArquivo(base)).toEqual({
      ok: true,
      nomeFinal: "foto.jpg",
      ext: "jpg",
    });
  });

  test("aceita todas as extensões da lista", () => {
    const casos: [string, string][] = [
      ["a.jpeg", "image/jpeg"],
      ["a.png", "image/png"],
      ["a.heic", "image/heic"],
      ["a.mp4", "video/mp4"],
      ["a.mov", "video/quicktime"],
    ];
    for (const [nome, tipo] of casos) {
      expect(validarArquivo({ ...base, nome, tipo }).ok).toBe(true);
    }
  });

  test("aceita MIME vazio ou octet-stream em todas as extensões permitidas", () => {
    for (const ext of EXTENSOES_ACEITAS) {
      for (const tipo of ["", "application/octet-stream"]) {
        expect(validarArquivo({ ...base, nome: `a.${ext}`, tipo }).ok).toBe(
          true,
        );
      }
    }
  });

  test("HEIC aceita image/heif e as sequências", () => {
    for (const tipo of [
      "image/heic",
      "image/heif",
      "image/heic-sequence",
      "image/heif-sequence",
    ]) {
      expect(validarArquivo({ ...base, nome: "a.heic", tipo }).ok).toBe(true);
    }
  });

  test("recusa MIME claramente de outro tipo", () => {
    for (const tipo of [
      "text/html",
      "application/x-msdownload",
      "application/pdf",
      "image/svg+xml",
    ]) {
      expect(validarArquivo({ ...base, tipo })).toEqual({
        ok: false,
        motivo: "tipo",
      });
    }
  });

  test("recusa MIME que não combina com a extensão", () => {
    expect(validarArquivo({ ...base, nome: "a.png" })).toEqual({
      ok: false,
      motivo: "tipo",
    });
    expect(
      validarArquivo({ ...base, tipo: "application/x-msdownload" }).ok,
    ).toBe(false);
  });

  test("ignora parâmetros e caixa do MIME", () => {
    expect(validarArquivo({ ...base, tipo: "Image/JPEG; foo=bar" }).ok).toBe(
      true,
    );
  });

  test("recusa extensão fora da lista e dupla extensão perigosa", () => {
    for (const nome of [
      "foto.jpg.exe",
      "foto.exe",
      "foto.svg",
      "semextensao",
    ]) {
      expect(validarArquivo({ ...base, nome })).toEqual({
        ok: false,
        motivo: "tipo",
      });
    }
  });

  test("recusa 0 B e aceita até o limite", () => {
    expect(validarArquivo({ ...base, tamanho: 0 })).toEqual({
      ok: false,
      motivo: "vazio",
    });
    expect(validarArquivo({ ...base, tamanho: TAMANHO_MAXIMO }).ok).toBe(true);
    expect(validarArquivo({ ...base, tamanho: TAMANHO_MAXIMO + 1 })).toEqual({
      ok: false,
      motivo: "tamanho",
    });
  });

  test("recusa tamanho que não é inteiro", () => {
    expect(validarArquivo({ ...base, tamanho: 1.5 }).ok).toBe(false);
    expect(validarArquivo({ ...base, tamanho: Number.NaN }).ok).toBe(false);
  });

  test("devolve o nome já limpo", () => {
    expect(validarArquivo({ ...base, nome: 'Foto "boa"#1.JPG' })).toMatchObject(
      { ok: true, nomeFinal: "Foto boa1.jpg" },
    );
  });
});

describe("assinaturaConfere", () => {
  const bytes = (...v: number[]) => new Uint8Array(v);
  const ftyp = (marca: string, brand = "isom") =>
    new Uint8Array([
      0,
      0,
      0,
      24,
      ...Array.from(marca).map((c) => c.charCodeAt(0)),
      ...Array.from(brand).map((c) => c.charCodeAt(0)),
      0,
      0,
      0,
      0,
    ]);

  test("JPEG e PNG", () => {
    expect(assinaturaConfere("jpg", bytes(0xff, 0xd8, 0xff, 0xe0, 0))).toBe(
      true,
    );
    expect(assinaturaConfere("jpeg", bytes(0xff, 0xd8, 0xff))).toBe(true);
    expect(assinaturaConfere("jpg", bytes(0x89, 0x50, 0x4e, 0x47))).toBe(false);
    expect(assinaturaConfere("png", bytes(0x89, 0x50, 0x4e, 0x47, 13))).toBe(
      true,
    );
    expect(assinaturaConfere("png", bytes(0xff, 0xd8, 0xff))).toBe(false);
  });

  test("HEIC, MP4 e MOV pedem ftyp no offset 4", () => {
    expect(assinaturaConfere("heic", ftyp("ftyp", "heic"))).toBe(true);
    expect(assinaturaConfere("mp4", ftyp("ftyp"))).toBe(true);
    expect(assinaturaConfere("mov", ftyp("ftyp"))).toBe(true);
    expect(assinaturaConfere("mp4", ftyp("moov"))).toBe(false);
    expect(assinaturaConfere("mp4", bytes(1, 2, 3))).toBe(false);
  });

  test("a marca ftyp separa HEIC de MP4 e MOV", () => {
    for (const marca of [
      "heic",
      "heix",
      "hevc",
      "hevx",
      "heim",
      "heis",
      "mif1",
      "msf1",
    ]) {
      expect(assinaturaConfere("heic", ftyp("ftyp", marca))).toBe(true);
      // Um HEIC com nome de vídeo não passa.
      expect(assinaturaConfere("mp4", ftyp("ftyp", marca))).toBe(false);
      expect(assinaturaConfere("mov", ftyp("ftyp", marca))).toBe(false);
    }
    // Um MP4 ou MOV renomeado para .heic não passa.
    for (const marca of [
      "isom",
      "mp42",
      "mp41",
      "avc1",
      "iso2",
      "qt  ",
      "M4V ",
    ]) {
      expect(assinaturaConfere("heic", ftyp("ftyp", marca))).toBe(false);
    }
    for (const marca of ["isom", "mp42", "avc1", "iso5", "M4V ", "3gp4"]) {
      expect(assinaturaConfere("mp4", ftyp("ftyp", marca))).toBe(true);
    }
    expect(assinaturaConfere("mov", ftyp("ftyp", "qt  "))).toBe(true);
    // Sem os 12 bytes, o HEIC não tem como provar a marca.
    expect(assinaturaConfere("heic", ftyp("ftyp", "heic").slice(0, 10))).toBe(
      false,
    );
  });

  test("MOV também aceita moov, wide, mdat, free e skip", () => {
    for (const m of ["moov", "wide", "mdat", "free", "skip"]) {
      expect(assinaturaConfere("mov", ftyp(m))).toBe(true);
    }
    expect(assinaturaConfere("mov", ftyp("abcd"))).toBe(false);
  });

  test("um executável com nome de foto não passa", () => {
    expect(assinaturaConfere("jpg", bytes(0x4d, 0x5a, 0x90, 0))).toBe(false);
    expect(assinaturaConfere("jpg", bytes())).toBe(false);
  });
});

describe("nomeDeEnvioConfere", () => {
  test("o nome final ou a variação de rename, sem diferenciar caixa", () => {
    expect(nomeDeEnvioConfere("foto.jpg", "foto.jpg")).toBe(true);
    expect(nomeDeEnvioConfere("foto.jpg", "foto 1.jpg")).toBe(true);
    expect(nomeDeEnvioConfere("foto.jpg", "foto (2).jpg")).toBe(true);
    expect(nomeDeEnvioConfere("foto.jpg", "FOTO 10.JPG")).toBe(true);
    expect(nomeDeEnvioConfere("foto.jpg", "foto 1.png")).toBe(false);
    expect(nomeDeEnvioConfere("foto.jpg", "foto1.jpg")).toBe(false);
    expect(nomeDeEnvioConfere("foto.jpg", "foto 1a.jpg")).toBe(false);
    expect(nomeDeEnvioConfere("foto.jpg", "foto  1.jpg")).toBe(false);
    expect(nomeDeEnvioConfere("foto.jpg", "aprovada.jpg")).toBe(false);
    expect(nomeDeEnvioConfere("foto.jpg", "foto.jpg.exe")).toBe(false);
  });
});

describe("a fonte única de tipos", () => {
  test("o accept da tela sai da mesma lista do servidor", () => {
    for (const ext of EXTENSOES_ACEITAS) expect(ACCEPT).toContain(`.${ext}`);
  });
});
