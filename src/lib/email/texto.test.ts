import { describe, expect, test } from "vitest";

import {
  cortar,
  escaparHtml,
  linhaSimples,
  mascararEmail,
  paragrafoHtml,
} from "@/lib/email/texto";

describe("escaparHtml", () => {
  test("escapa os cinco caracteres do HTML", () => {
    expect(escaparHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });
});

describe("paragrafoHtml", () => {
  test("escapa, apara e troca quebras de linha por <br>", () => {
    expect(paragrafoHtml("  oi <b>\r\ntchau\nfim ")).toBe(
      "oi &lt;b&gt;<br>tchau<br>fim",
    );
  });
});

describe("mascararEmail", () => {
  test("mantém só o começo do usuário e o domínio", () => {
    expect(mascararEmail("joao.silva@gmail.com")).toBe("jo***@gmail.com");
  });

  test("usuário curto mostra uma letra só", () => {
    expect(mascararEmail("ab@x.com")).toBe("a***@x.com");
  });

  test("usuário de 1 caractere não aparece", () => {
    expect(mascararEmail("a@x.com")).toBe("***@x.com");
  });

  test("sem usuário ou sem arroba vira ***", () => {
    expect(mascararEmail("@x.com")).toBe("***");
    expect(mascararEmail("semarroba")).toBe("***");
  });
});

describe("linhaSimples", () => {
  test("quebras de linha e controles viram espaço, e os espaços se juntam", () => {
    expect(linhaSimples("Loja\r\nBcc: x@y.com")).toBe("Loja Bcc: x@y.com");
    expect(linhaSimples("a\u0000b\u0007c\t\td")).toBe("a b c d");
    expect(linhaSimples("a\u2028b\u0085c")).toBe("a b c");
  });

  test("tira os caracteres de direção do texto", () => {
    expect(linhaSimples("foto\u202Egpj.exe")).toBe("foto gpj.exe");
    expect(linhaSimples("a\u2066b\u2069c")).toBe("a b c");
  });
});

describe("cortar", () => {
  test("não mexe no que cabe", () => {
    expect(cortar("abc", 3)).toBe("abc");
  });

  test("corta com reticências, no limite", () => {
    const cortado = cortar("a".repeat(200), 150);
    expect(Array.from(cortado)).toHaveLength(150);
    expect(cortado.endsWith("…")).toBe(true);
  });
});
