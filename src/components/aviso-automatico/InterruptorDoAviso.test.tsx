import { describe, expect, test } from "vitest";

import { InterruptorDoAviso } from "@/components/aviso-automatico/InterruptorDoAviso";
import { renderizar } from "@/testes/renderizar";

const acao = async () => ({
  ok: true as const,
  ligado: false,
  alteradoEm: "2026-12-09T11:10:00Z",
  alteradoPor: "Camila",
});

const tela = (props: Partial<Parameters<typeof InterruptorDoAviso>[0]> = {}) =>
  renderizar(
    <InterruptorDoAviso associadoId="assoc-1" ligado acao={acao} {...props} />,
  );

describe("InterruptorDoAviso", () => {
  test("é um button com role switch, aria-checked e o rótulo pedido", () => {
    const html = tela();
    expect(html).toMatch(/<button[^>]*role="switch"/);
    expect(html).toMatch(
      /role="switch"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="switch"/,
    );
    expect(html).toContain("Aviso automático de material novo");
    expect(html).toContain("aria-labelledby=");
    expect(html).toContain('type="button"');
  });

  test("desligado: aria-checked false e o texto diz Desligado", () => {
    const html = tela({ ligado: false });
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain("Desligado");
    expect(html).not.toContain('aria-checked="true"');
  });

  test("ligado mostra Ligado, com o ícone do sino tocando", () => {
    const html = tela();
    expect(html).toContain("Ligado");
    expect(html).toContain("lucide-bell-ring");
    expect(tela({ ligado: false })).toContain("lucide-bell-off");
  });

  test("mostra quem alterou por último e quando, em horário de Brasília", () => {
    const html = tela({
      ligado: false,
      alteradoEm: "2026-12-09T11:10:00Z",
      alteradoPor: "Camila",
    });
    expect(html).toContain("Camila");
    expect(html).toContain("09/12/2026 08:10");
  });

  test("sem alteração registrada, não inventa autor nem data", () => {
    const html = tela();
    expect(html).not.toContain("Alterado");
  });

  test("com arquivos pendentes, diz quantos e a hora prevista", () => {
    const html = tela({
      pendente: { arquivos: 3, avisoEm: "2026-12-09T17:10:00Z" },
    });
    expect(html).toContain(
      "3 arquivos novos aguardando; o aviso sai por volta das 14:10.",
    );
  });

  test("desligado não mostra o pendente", () => {
    const html = tela({
      ligado: false,
      pendente: { arquivos: 3, avisoEm: "2026-12-09T17:10:00Z" },
    });
    expect(html).not.toContain("aguardando");
  });

  test("mostra o último aviso e para quem foi", () => {
    const html = tela({
      ultimoAviso: { em: "2026-12-08T13:00:00Z", destino: "equipe" },
    });
    expect(html).toContain("Último aviso");
    expect(html).toContain("08/12/2026 10:00");
    expect(html).toContain("equipe");
  });

  test("erro: aviso com role alert dentro da região que anuncia, e o botão continua ativo", () => {
    const html = tela({ erroInicial: "Não foi possível alterar o aviso." });
    expect(html).toContain("Não foi possível alterar o aviso.");
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""/);
    expect(html).not.toContain('aria-disabled="true"');
  });

  test("indisponível: explica e deixa o interruptor desabilitado", () => {
    const html = tela({ indisponivel: true });
    expect(html).toContain("indisponível");
    // aria-disabled (e não disabled) mantém o foco no botão.
    expect(html).toMatch(/<button[^>]*aria-disabled="true"/);
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""/);
  });

  test("não usa cor direta nem div ou span clicável", () => {
    const html = tela();
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/<(div|span)[^>]*onclick/i);
  });
});
