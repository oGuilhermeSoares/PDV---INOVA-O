import { describe, expect, test } from "vitest";

import { TELAS_DE_AVISO_AUTOMATICO } from "@/app/previa/telas-de-aviso-automatico";
import { renderizar } from "@/testes/renderizar";

describe("prévia do aviso automático", () => {
  test("tem os cinco estados, todos na prévia da equipe", () => {
    expect(Object.keys(TELAS_DE_AVISO_AUTOMATICO)).toEqual([
      "aviso-automatico-ligado",
      "aviso-automatico-desligado",
      "aviso-automatico-com-pendente",
      "aviso-automatico-erro",
      "aviso-automatico-indisponivel",
    ]);
    for (const item of Object.values(TELAS_DE_AVISO_AUTOMATICO)) {
      expect(item.grupo).toBe("Equipe");
    }
  });

  test("cada estado desenha o interruptor", () => {
    const html = (chave: string) =>
      renderizar(<>{TELAS_DE_AVISO_AUTOMATICO[chave].tela}</>);

    expect(html("aviso-automatico-ligado")).toContain('aria-checked="true"');
    expect(html("aviso-automatico-desligado")).toContain(
      'aria-checked="false"',
    );
    expect(html("aviso-automatico-com-pendente")).toContain("aguardando");
    expect(html("aviso-automatico-erro")).toContain(
      "Não foi possível alterar o aviso",
    );
    expect(html("aviso-automatico-indisponivel")).toContain("indisponível");
  });
});
