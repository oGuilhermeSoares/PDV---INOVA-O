import { describe, expect, test } from "vitest";

import {
  classificarMidia,
  descreverQuantidadesDoAviso,
  resumirEnvio,
} from "@/lib/envios/resumo";

const arquivo = (nome: string, tamanhoBytes = 1000) => ({ nome, tamanhoBytes });

describe("classificarMidia", () => {
  test("reconhece fotos e vídeos pela extensão, sem diferenciar maiúsculas", () => {
    expect(classificarMidia("WhatsApp Image 2026-08-10.jpeg")).toBe("foto");
    expect(classificarMidia("IMG_0001.HEIC")).toBe("foto");
    expect(classificarMidia("gondola.png")).toBe("foto");
    expect(classificarMidia("Vídeo.mp4")).toBe("video");
    expect(classificarMidia("loja.MOV")).toBe("video");
  });

  test("trata o resto como outro", () => {
    expect(classificarMidia("relatorio.pdf")).toBe("outro");
    expect(classificarMidia("sem-extensao")).toBe("outro");
  });
});

describe("resumirEnvio", () => {
  test("conta 12 fotos e 1 vídeo num envio só", () => {
    const arquivos = [
      ...Array.from({ length: 12 }, (_, i) =>
        arquivo(`foto-${i}.jpg`, 2_000_000),
      ),
      arquivo("video.mp4", 50_000_000),
    ];
    expect(resumirEnvio(arquivos)).toEqual({
      fotos: 12,
      videos: 1,
      outros: 0,
      total: 13,
      tamanhoTotalBytes: 74_000_000,
    });
  });
});

describe("descreverQuantidadesDoAviso", () => {
  const descrever = (nomes: string[]) =>
    descreverQuantidadesDoAviso(resumirEnvio(nomes.map((n) => arquivo(n))));

  test("usa singular e plural", () => {
    expect(descrever(["a.jpg"])).toBe("1 foto");
    expect(descrever(["a.jpg", "b.jpg"])).toBe("2 fotos");
    expect(descrever(["a.mp4"])).toBe("1 vídeo");
    expect(descrever(["a.mp4", "b.mov", "c.mp4"])).toBe("3 vídeos");
  });

  test("junta com vírgula e 'e'", () => {
    expect(descrever(["a.jpg", "b.jpg", "c.mp4"])).toBe("2 fotos e 1 vídeo");
    expect(descrever(["a.jpg", "b.mp4", "c.pdf"])).toBe(
      "1 foto, 1 vídeo e 1 outro arquivo",
    );
    expect(descrever(["a.pdf", "b.pdf"])).toBe("2 outros arquivos");
  });

  test("descreve um envio vazio", () => {
    expect(descrever([])).toBe("nenhum arquivo");
  });
});

describe("classificarMidia: bordas", () => {
  test("extensão em maiúsculas conta", () => {
    expect(classificarMidia("FOTO.JPG")).toBe("foto");
    expect(classificarMidia("VIDEO.MP4")).toBe("video");
  });

  test("sem extensão, terminando em ponto ou só com o ponto do começo é outro", () => {
    expect(classificarMidia("foto")).toBe("outro");
    expect(classificarMidia("foto.")).toBe("outro");
    expect(classificarMidia(".jpg")).toBe("foto");
    expect(classificarMidia("a.jpg.exe")).toBe("outro");
  });
});

describe("descreverQuantidadesDoAviso: outros e zeros", () => {
  const conta = (fotos: number, videos: number, outros: number) =>
    descreverQuantidadesDoAviso({ fotos, videos, outros });

  test("singular e plural de 'outro arquivo'", () => {
    expect(conta(0, 0, 1)).toBe("1 outro arquivo");
    expect(conta(0, 0, 2)).toBe("2 outros arquivos");
  });

  test("zero vídeos não aparece", () => {
    expect(conta(3, 0, 0)).toBe("3 fotos");
    expect(conta(3, 0, 0)).not.toContain("vídeo");
    expect(conta(0, 2, 0)).not.toContain("foto");
  });
});
