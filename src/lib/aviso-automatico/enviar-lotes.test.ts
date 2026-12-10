import { describe, expect, test, vi } from "vitest";

import {
  PRAZO_MS,
  destinatariosDoAviso,
  enviarLotesVencidos,
  esperaDaTentativa,
  limparNomeDeArquivo,
} from "@/lib/aviso-automatico/enviar-lotes";
import {
  EnvioIncerto,
  VALIDADE_DA_RESERVA_MS,
} from "@/lib/aviso-automatico/portas";
import {
  MINUTO,
  T0,
  criarCenarioDeAviso,
} from "@/testes/aviso-automatico-em-memoria";

const REGRA = { silencioMs: 60 * MINUTO, esperaMaximaMs: 480 * MINUTO };

async function montar(
  destino: "associado" | "equipe" | "desligado" = "equipe",
) {
  const c = await criarCenarioDeAviso();
  const log = vi.fn();
  const enviar = (extra: { prazoEm?: Date } = {}) =>
    enviarLotesVencidos({
      repositorio: c.repositorio,
      preferencias: c.preferencias,
      leitor: c.leitor,
      visibilidade: c.visibilidade,
      enviador: c.enviador,
      registro: c.registro,
      destino,
      regra: REGRA,
      agora: c.relogio.agora,
      log,
      ...extra,
    });
  /** Um lote aberto do assoc-1 com `n` fotos vistas em `quando`. */
  const abrirLote = async (n = 3, quando = T0) => {
    const arquivos = Array.from({ length: n }, (_, i) => ({
      driveId: "drive-1",
      itemId: `f${i + 1}`,
      lojaId: "loja-1",
      nome: `IMG_${i + 1}.jpg`,
      criadoEm: quando,
    }));
    await c.repositorio.adicionarAoLote({
      associadoId: "assoc-1",
      vistoEm: quando,
      arquivos,
    });
    return c.repositorio.lotes[c.repositorio.lotes.length - 1];
  };
  return { ...c, log, enviar, abrirLote };
}

describe("enviarLotesVencidos: quando sai", () => {
  test("antes do silêncio nada sai; no limite exato sai um e-mail só", async () => {
    const c = await montar();
    await c.abrirLote(10);

    c.relogio.avancar(59 * MINUTO);
    expect(await c.enviar()).toMatchObject({ lotesEnviados: 0 });
    expect(c.enviador.enviados).toHaveLength(0);

    c.relogio.avancar(1 * MINUTO);
    expect(await c.enviar()).toEqual({
      lotesEnviados: 1,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    });
    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.enviador.enviados[0].aviso.lojas[0].arquivos).toBe(10);
    expect(c.repositorio.lotes[0].estado).toBe("enviado");

    // Rodar de novo não reenvia.
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(1);
  });

  test("o aviso leva o associado, a loja pelo nome e os arquivos", async () => {
    const c = await montar();
    const lote = await c.abrirLote(2);
    c.relogio.avancar(60 * MINUTO);

    await c.enviar();

    const { aviso, destino } = c.enviador.enviados[0];
    expect(destino).toBe("equipe");
    expect(aviso).toEqual({
      loteId: lote.id,
      associado: {
        id: "assoc-1",
        nome: "Drogaria Jumalti",
        emails: ["contato@exemplo.com"],
      },
      lojas: [
        {
          id: "loja-1",
          nome: "Jumalti Caxias",
          arquivos: 2,
          nomesDeArquivos: ["IMG_1.jpg", "IMG_2.jpg"],
        },
      ],
      primeiroEm: T0,
      ultimoEm: T0,
    });
  });

  test("o envio é registrado como automático, com a chave do lote (contrato com o #14)", async () => {
    const c = await montar();
    const lote = await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.registro.registros).toEqual([
      {
        associadoId: "assoc-1",
        loteId: lote.id,
        destino: "equipe",
        em: c.relogio.agora(),
      },
    ]);
  });

  test("a espera máxima força o envio mesmo com arquivo chegando", async () => {
    const c = await montar();
    await c.abrirLote(1);
    // Chega um arquivo a cada 30 min por 8 h: o silêncio nunca completa.
    for (let i = 1; i <= 15; i++) {
      c.relogio.avancar(30 * MINUTO);
      await c.repositorio.adicionarAoLote({
        associadoId: "assoc-1",
        vistoEm: c.relogio.agora(),
        arquivos: [
          {
            driveId: "drive-1",
            itemId: `extra-${i}`,
            lojaId: "loja-1",
            nome: `extra-${i}.jpg`,
            criadoEm: c.relogio.agora(),
          },
        ],
      });
      await c.enviar();
    }
    expect(c.enviador.enviados).toHaveLength(0);

    c.relogio.avancar(30 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(1);
  });

  test("destino desligado: não faz nada e o lote fica como está", async () => {
    const c = await montar("desligado");
    await c.abrirLote();
    c.relogio.avancar(120 * MINUTO);
    expect(await c.enviar()).toEqual({
      lotesEnviados: 0,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    });
    expect(c.repositorio.lotes[0].estado).toBe("aberto");
  });

  test("prazo vencido: não começa lote novo", async () => {
    const c = await montar();
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.enviar({ prazoEm: c.relogio.agora() });
    expect(c.enviador.enviados).toHaveLength(0);
    expect(PRAZO_MS).toBe(45_000);
  });
});

describe("enviarLotesVencidos: destino e preferência", () => {
  test("destino associado: manda para o associado, com os e-mails dele", async () => {
    const c = await montar("associado");
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.enviador.enviados[0].destino).toBe("associado");
    expect(c.registro.registros[0].destino).toBe("associado");
  });

  test("destino associado, associado inativo: descarta, sem e-mail", async () => {
    const c = await montar("associado");
    await c.abrirLote();
    c.leitor.mapa.get("assoc-1")!.ativo = false;
    c.relogio.avancar(60 * MINUTO);
    const r = await c.enviar();
    expect(r.lotesDescartados).toBe(1);
    expect(c.enviador.enviados).toHaveLength(0);
    expect([...c.repositorio.motivosDeDescarte.values()]).toEqual([
      "associado-inativo",
    ]);
  });

  test("destino associado, sem e-mail: descarta", async () => {
    const c = await montar("associado");
    await c.abrirLote();
    c.leitor.mapa.get("assoc-1")!.emails = ["", "  "];
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(0);
    expect([...c.repositorio.motivosDeDescarte.values()]).toEqual([
      "sem-destinatario",
    ]);
  });

  test("destino equipe, associado inativo: também descarta", async () => {
    const c = await montar("equipe");
    await c.abrirLote();
    c.leitor.mapa.get("assoc-1")!.ativo = false;
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(0);
    expect([...c.repositorio.motivosDeDescarte.values()]).toEqual([
      "associado-inativo",
    ]);
  });

  test("a equipe desligou com o lote aberto: descarta no fechamento, sem e-mail", async () => {
    const c = await montar();
    await c.abrirLote();
    await c.preferencias.gravar("assoc-1", false, "admin-1", T0);
    c.relogio.avancar(60 * MINUTO);
    const r = await c.enviar();
    expect(r.lotesDescartados).toBe(1);
    expect(c.enviador.enviados).toHaveLength(0);
    expect(c.repositorio.lotes[0].estado).toBe("descartado");
    expect([...c.repositorio.motivosDeDescarte.values()]).toEqual([
      "desligado",
    ]);
  });
});

describe("enviarLotesVencidos: o que o associado vê", () => {
  test("só os arquivos visíveis entram no aviso", async () => {
    const c = await montar();
    await c.abrirLote(3);
    c.visibilidade.invisiveis.add("f2");
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados[0].aviso.lojas[0]).toMatchObject({
      arquivos: 2,
      nomesDeArquivos: ["IMG_1.jpg", "IMG_3.jpg"],
    });
  });

  test("nenhum visível: descarta como sem-arquivos", async () => {
    const c = await montar();
    await c.abrirLote(2);
    c.visibilidade.invisiveis.add("f1").add("f2");
    c.relogio.avancar(60 * MINUTO);
    const r = await c.enviar();
    expect(r.lotesDescartados).toBe(1);
    expect(c.enviador.enviados).toHaveLength(0);
    expect([...c.repositorio.motivosDeDescarte.values()]).toEqual([
      "sem-arquivos",
    ]);
  });
});

describe("enviarLotesVencidos: falhas e nova tentativa", () => {
  test("a falha devolve o lote com 15, 30 e 60 minutos de espera", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);

    for (const [i, espera] of [15, 30, 60, 60].entries()) {
      const r = await c.enviar();
      expect(r.falhas, `tentativa ${i + 1}`).toBe(1);
      const lote = c.repositorio.lotes[0];
      expect(lote.estado).toBe("aberto");
      expect(lote.proximaTentativaEm).toEqual(
        new Date(c.relogio.agora().getTime() + espera * MINUTO),
      );
      // Antes da hora, nada acontece.
      c.relogio.avancar(espera * MINUTO - 1);
      expect(await c.enviar()).toMatchObject({ falhas: 0 });
      c.relogio.avancar(1);
    }
  });

  test("cinco falhas: o lote falhou de vez", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    for (let i = 0; i < 5; i++) {
      await c.enviar();
      c.relogio.avancar(60 * MINUTO);
    }
    expect(c.repositorio.lotes[0].estado).toBe("falhou");
    expect(c.repositorio.lotes[0].tentativas).toBe(5);
    expect(c.repositorio.lotes[0].proximaTentativaEm).toBeNull();
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(0);
  });

  test("sucesso depois de duas falhas: um e-mail só", async () => {
    const c = await montar();
    c.enviador.falhasRestantes = 2;
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    c.relogio.avancar(15 * MINUTO);
    await c.enviar();
    c.relogio.avancar(30 * MINUTO);
    const r = await c.enviar();
    expect(r.lotesEnviados).toBe(1);
    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.repositorio.lotes[0].estado).toBe("enviado");
    expect(c.registro.registros).toHaveLength(1);
  });

  test("o log da falha leva só o nome do erro, sem e-mail nem arquivo", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    const linha = String(c.log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toMatchObject({
      evento: "aviso-automatico-falhou",
      erro: "Error",
    });
    expect(linha).not.toContain("contato@exemplo.com");
    expect(linha).not.toContain("IMG_");
    expect(linha).not.toContain("e-mail fora do ar");
  });
});

describe("enviarLotesVencidos: concorrência e incerteza", () => {
  test("duas execuções ao mesmo tempo: um e-mail só", async () => {
    const c = await montar();
    await c.abrirLote(4);
    c.relogio.avancar(60 * MINUTO);

    await Promise.all([c.enviar(), c.enviar()]);

    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.repositorio.lotes[0].estado).toBe("enviado");
  });

  test("lote reservado e ainda dentro da validade: ninguém mexe", async () => {
    const c = await montar();
    const lote = await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.repositorio.reservarParaEnvio(lote.id, c.relogio.agora(), {
      validadeMs: VALIDADE_DA_RESERVA_MS,
      regra: REGRA,
    });
    c.relogio.avancar(VALIDADE_DA_RESERVA_MS - 1);
    expect(await c.enviar()).toMatchObject({
      lotesEnviados: 0,
      lotesIncertos: 0,
    });
    expect(c.repositorio.lotes[0].estado).toBe("reservado");
  });

  test("a execução morreu ANTES de chamar o enviador: a reserva vencida volta a aberto e o lote sai, sem incerto", async () => {
    const c = await montar();
    const lote = await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.repositorio.reservarParaEnvio(lote.id, c.relogio.agora(), {
      validadeMs: VALIDADE_DA_RESERVA_MS,
      regra: REGRA,
    });
    c.relogio.avancar(VALIDADE_DA_RESERVA_MS);

    const r = await c.enviar();

    expect(r).toMatchObject({ lotesIncertos: 0, lotesEnviados: 1, falhas: 0 });
    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.repositorio.lotes[0].estado).toBe("enviado");
    // A reserva perdida não contou como tentativa de e-mail.
    expect(c.repositorio.lotes[0].tentativas).toBe(1);
  });

  test("a execução morreu DEPOIS de chamar o enviador: enviando vencido vira incerto, sem reenvio", async () => {
    const c = await montar();
    const lote = await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.repositorio.reservarParaEnvio(lote.id, c.relogio.agora(), {
      validadeMs: VALIDADE_DA_RESERVA_MS,
      regra: REGRA,
    });
    await c.repositorio.marcarEnviando(
      lote.id,
      c.relogio.agora(),
      VALIDADE_DA_RESERVA_MS,
    );
    c.relogio.avancar(VALIDADE_DA_RESERVA_MS);

    const r = await c.enviar();

    expect(r).toMatchObject({ lotesIncertos: 1, lotesEnviados: 0 });
    expect(c.repositorio.lotes[0].estado).toBe("incerto");
    expect(c.enviador.enviados).toHaveLength(0);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(0);
  });

  test("não deu para marcar como enviado: tenta 3 vezes e vira incerto, sem reenvio", async () => {
    const c = await montar();
    c.repositorio.falharAoMarcarEnviado = true;
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);

    const r = await c.enviar();

    expect(c.repositorio.chamadasDeMarcarEnviado).toBe(3);
    expect(r).toMatchObject({ lotesIncertos: 1, lotesEnviados: 0, falhas: 0 });
    expect(c.repositorio.lotes[0].estado).toBe("incerto");
    expect(c.enviador.enviados).toHaveLength(1);
    c.relogio.avancar(120 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(1);
  });

  test("falha ao registrar o envio (#14) não desfaz o envio", async () => {
    const c = await montar();
    c.registro.registrarAutomatico = async () => {
      throw new Error("lista fora do ar");
    };
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);

    const r = await c.enviar();

    expect(r.lotesEnviados).toBe(1);
    expect(c.repositorio.lotes[0].estado).toBe("enviado");
    expect(String(c.log.mock.calls[0][0])).toContain(
      "aviso-automatico-registro-falhou",
    );
  });
});

describe("destinatariosDoAviso", () => {
  const base = { id: "a", nome: "A", ativo: true, lojas: [] };

  test("associado ativo: os e-mails limpos, sem repetir", () => {
    expect(
      destinatariosDoAviso({
        ...base,
        emails: [" Contato@Exemplo.com ", "contato@exemplo.com", "", "x@y.com"],
      }),
    ).toEqual(["Contato@Exemplo.com", "x@y.com"]);
  });

  test("inativo ou sem e-mail: ninguém", () => {
    expect(
      destinatariosDoAviso({ ...base, ativo: false, emails: ["a@b.com"] }),
    ).toEqual([]);
    expect(destinatariosDoAviso({ ...base, emails: [] })).toEqual([]);
  });
});

describe("enviarLotesVencidos: envio incerto e corridas", () => {
  test("EnvioIncerto: vira incerto na hora, sem nova tentativa", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    c.enviador.erroAoFalhar = new EnvioIncerto("tempo esgotado");
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);

    const r = await c.enviar();

    expect(r).toMatchObject({ lotesIncertos: 1, falhas: 0, lotesEnviados: 0 });
    expect(c.repositorio.lotes[0].estado).toBe("incerto");
    c.relogio.avancar(300 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(0);
    expect(c.registro.registros).toEqual([]);
  });

  test("erro comum do enviador continua sendo falha com nova tentativa", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    const r = await c.enviar();
    expect(r).toMatchObject({ falhas: 1, lotesIncertos: 0 });
    expect(c.repositorio.lotes[0].estado).toBe("aberto");
  });

  test("corrida: A falha depois que B já marcou incerto, e o lote continua incerto", async () => {
    const c = await montar();
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    c.enviador.falharSempre = true;
    // Durante o envio de A, a reserva vence e B (outra execução) marca incerto.
    c.enviador.aoEnviar = async () => {
      c.enviador.aoEnviar = undefined;
      c.relogio.avancar(VALIDADE_DA_RESERVA_MS);
      await c.enviar();
    };

    await c.enviar();

    expect(c.repositorio.lotes[0].estado).toBe("incerto");
    expect(c.enviador.enviados).toHaveLength(0);
    c.enviador.falharSempre = false;
    c.relogio.avancar(300 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(0);
  });

  test("o log do erro que não é Error não leva o conteúdo", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    c.enviador.erroAoFalhar = "boom";
    await c.abrirLote();
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    const linha = String(c.log.mock.calls[0][0]);
    expect(linha).not.toContain("boom");
    expect(JSON.parse(linha)).toMatchObject({ erro: "string" });
  });
});

describe("enviarLotesVencidos: prazo dentro do lote", () => {
  test("prazo estoura no meio do lote: devolve a aberto sem contar tentativa nem enviar", async () => {
    const c = await montar();
    await c.abrirLote(50);
    c.relogio.avancar(60 * MINUTO);
    // Cada consulta de visibilidade leva 1 s; o prazo é de 10 s.
    c.visibilidade.aoConsultar = () => c.relogio.avancar(1000);
    const prazoEm = new Date(c.relogio.agora().getTime() + 10_000);

    const r = await c.enviar({ prazoEm });

    expect(c.enviador.enviados).toHaveLength(0);
    expect(r).toEqual({
      lotesEnviados: 0,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    });
    expect(c.repositorio.lotes[0].estado).toBe("aberto");
    expect(c.repositorio.lotes[0].tentativas).toBe(0);

    // Na execução seguinte, com prazo folgado, o lote sai.
    c.visibilidade.aoConsultar = undefined;
    await c.enviar();
    expect(c.enviador.enviados).toHaveLength(1);
  });
});

describe("enviarLotesVencidos: robustez", () => {
  test("marcação que lança num lote não aborta os demais", async () => {
    const c = await montar();
    await c.abrirLote(1);
    c.leitor.mapa.set("assoc-2", {
      id: "assoc-2",
      nome: "Outra",
      ativo: true,
      emails: ["o@exemplo.com"],
      lojas: [{ id: "loja-2", nome: "Outra loja" }],
    });
    await c.repositorio.adicionarAoLote({
      associadoId: "assoc-2",
      vistoEm: T0,
      arquivos: [
        {
          driveId: "drive-1",
          itemId: "z1",
          lojaId: "loja-2",
          nome: "z.jpg",
          criadoEm: T0,
        },
      ],
    });
    c.relogio.avancar(60 * MINUTO);
    // O primeiro lote falha com EnvioIncerto e a marcação de incerto lança.
    const marcar = c.repositorio.marcarIncerto;
    c.repositorio.marcarIncerto = async () => {
      throw new Error("banco fora: senha=1");
    };
    c.enviador.erroAoFalhar = new EnvioIncerto("x");
    c.enviador.falhasRestantes = 1;

    const r = await c.enviar();

    c.repositorio.marcarIncerto = marcar;
    expect(c.enviador.enviados).toHaveLength(1); // o segundo lote saiu
    expect(r.lotesEnviados).toBe(1);
    const linhas = c.log.mock.calls.map((x) => String(x[0])).join("\n");
    expect(linhas).not.toContain("senha");
  });

  test("esperaDaTentativa não gera data inválida com tentativa estranha", () => {
    const min = 60_000;
    expect(esperaDaTentativa(1)).toBe(15 * min);
    expect(esperaDaTentativa(4)).toBe(60 * min);
    expect(esperaDaTentativa(5)).toBeNull();
    expect(esperaDaTentativa(0)).toBe(15 * min);
    expect(esperaDaTentativa(-3)).toBe(15 * min);
    expect(esperaDaTentativa(Number.NaN)).toBe(15 * min);
    expect(esperaDaTentativa(2.7)).toBe(30 * min);
    expect(esperaDaTentativa(99)).toBeNull();
  });
});

describe("enviarLotesVencidos: o aviso montado", () => {
  test("associado com duas lojas: um lote, uma chamada, duas lojas", async () => {
    const c = await montar();
    c.leitor.mapa.get("assoc-1")!.lojas.push({ id: "loja-2", nome: "Filial" });
    await c.abrirLote(1);
    await c.repositorio.adicionarAoLote({
      associadoId: "assoc-1",
      vistoEm: T0,
      arquivos: [
        {
          driveId: "drive-1",
          itemId: "g1",
          lojaId: "loja-2",
          nome: "g1.jpg",
          criadoEm: T0,
        },
      ],
    });
    c.relogio.avancar(60 * MINUTO);

    await c.enviar();

    expect(c.enviador.enviados).toHaveLength(1);
    expect(
      c.enviador.enviados[0].aviso.lojas.map((l) => [l.nome, l.arquivos]),
    ).toEqual([
      ["Jumalti Caxias", 1],
      ["Filial", 1],
    ]);
  });

  test("loja que o associado não tem mais: nome genérico, não o do associado", async () => {
    const c = await montar();
    c.leitor.mapa.get("assoc-1")!.lojas = [];
    await c.abrirLote(1);
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados[0].aviso.lojas[0].nome).toBe("Loja");
  });

  test("nomes de arquivo perigosos são limpos antes de ir para o aviso", async () => {
    const c = await montar();
    await c.repositorio.adicionarAoLote({
      associadoId: "assoc-1",
      vistoEm: T0,
      arquivos: [
        {
          driveId: "drive-1",
          itemId: "p1",
          lojaId: "loja-1",
          nome: "fatura\u202Egpj.exe",
          criadoEm: T0,
        },
      ],
    });
    c.relogio.avancar(60 * MINUTO);
    await c.enviar();
    expect(c.enviador.enviados[0].aviso.lojas[0].nomesDeArquivos).toEqual([
      "faturagpj.exe",
    ]);
  });
});

describe("limparNomeDeArquivo", () => {
  test("remove controles e marcas de direção do Unicode", () => {
    expect(
      limparNomeDeArquivo("a\u202Eb\u2066c\u2069d\u200Ee\u200Ff\u0007g\n"),
    ).toBe("abcdefg");
  });

  test("corta nome longo em 120 caracteres com reticências", () => {
    const longo = "x".repeat(300);
    const r = limparNomeDeArquivo(longo);
    expect(r).toHaveLength(120);
    expect(r.endsWith("…")).toBe(true);
    expect(limparNomeDeArquivo("x".repeat(120))).toBe("x".repeat(120));
  });
});
