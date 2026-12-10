import { describe, expect, test } from "vitest";

import type { RegraDoLote } from "@/lib/aviso-automatico/lote";
import {
  chaveDoItem,
  type ArquivoNovo,
  type EstadoDoLote,
  type LoteDeAviso,
  type RepositorioDeAvisos,
} from "@/lib/aviso-automatico/portas";

// A suíte de contrato do `RepositorioDeAvisos` (card #18). O dublê em memória
// roda contra ela, e o #5/#22 DEVE rodá-la contra a implementação real
// (listas do SharePoint com escrita condicional por eTag).

export type FabricaDoRepositorio = () => Promise<{
  repositorio: RepositorioDeAvisos;
  /** O estado de um lote, em qualquer estado (inclusive os finais). */
  estadoDe(loteId: string): Promise<EstadoDoLote | null>;
  /** Todos os lotes do associado, em qualquer estado. */
  lotesDe(associadoId: string): Promise<LoteDeAviso[]>;
}>;

const MIN = 60_000;
const T0 = new Date("2026-12-02T12:00:00Z");
const depois = (minutos: number) => new Date(T0.getTime() + minutos * MIN);
const REGRA: RegraDoLote = { silencioMs: 60 * MIN, esperaMaximaMs: 480 * MIN };
const VALIDADE = 10 * MIN;

const arquivo = (itemId: string, extra: Partial<ArquivoNovo> = {}) => ({
  driveId: "d1",
  itemId,
  lojaId: "l1",
  nome: `${itemId}.jpg`,
  criadoEm: T0,
  ...extra,
});

export function testarContratoDoRepositorio(criar: FabricaDoRepositorio) {
  /** Um lote aberto de `a1` com os itens dados, visto em T0. */
  async function comLote(itens: string[] = ["x1"], associadoId = "a1") {
    const c = await criar();
    await c.repositorio.adicionarAoLote({
      associadoId,
      vistoEm: T0,
      arquivos: itens.map((i) => arquivo(i)),
    });
    const [lote] = await c.lotesDe(associadoId);
    return { ...c, lote };
  }
  const reservar = (
    c: { repositorio: RepositorioDeAvisos },
    id: string,
    minutos = 60,
    validadeMs = VALIDADE,
  ) =>
    c.repositorio.reservarParaEnvio(id, depois(minutos), {
      validadeMs,
      regra: REGRA,
    });

  describe("contrato do repositório de avisos", () => {
    test("cursor: compare-and-set", async () => {
      const { repositorio } = await criar();
      expect(await repositorio.lerCursor("d1")).toBeNull();
      const novo = { link: "l1", atualizadoEm: T0 };
      expect(await repositorio.avancarCursor("d1", "errado", novo)).toBe(false);
      expect(await repositorio.avancarCursor("d1", null, novo)).toBe(true);
      expect(await repositorio.avancarCursor("d1", null, novo)).toBe(false);
      expect(await repositorio.lerCursor("d1")).toEqual(novo);
      expect(
        await repositorio.avancarCursor("d1", "l1", {
          link: "l2",
          atualizadoEm: depois(1),
        }),
      ).toBe(true);
      expect((await repositorio.lerCursor("d1"))?.link).toBe("l2");
    });

    test("adicionarAoLote: abre um lote por associado e só mexe em ultimoEm se entrou algo", async () => {
      const { repositorio, lotesDe } = await criar();
      await repositorio.adicionarAoLote({
        associadoId: "a1",
        vistoEm: T0,
        arquivos: [arquivo("x1"), arquivo("x2", { lojaId: "l2" })],
      });
      await repositorio.adicionarAoLote({
        associadoId: "a1",
        vistoEm: depois(15),
        arquivos: [arquivo("x1")], // repetido
      });
      let [lote] = await lotesDe("a1");
      expect(lote).toMatchObject({
        estado: "aberto",
        primeiroEm: T0,
        ultimoEm: T0,
        tentativas: 0,
      });
      expect(lote.arquivos.map((a) => a.itemId)).toEqual(["x1", "x2"]);

      await repositorio.adicionarAoLote({
        associadoId: "a1",
        vistoEm: depois(30),
        arquivos: [arquivo("x3")],
      });
      [lote] = await lotesDe("a1");
      expect(lote.ultimoEm).toEqual(depois(30));
      expect((await lotesDe("a1")).length).toBe(1);
    });

    test("unicidade (driveId, itemId) vale em todos os lotes, até nos enviados", async () => {
      const c = await comLote(["x1"]);
      await reservar(c, c.lote.id);
      await c.repositorio.marcarEnviando(c.lote.id, depois(60), VALIDADE);
      await c.repositorio.marcarEnviado(c.lote.id, depois(61));
      await c.repositorio.adicionarAoLote({
        associadoId: "a1",
        vistoEm: depois(70),
        arquivos: [arquivo("x1")],
      });
      expect(await c.lotesDe("a1")).toHaveLength(1);
      expect(await c.estadoDe(c.lote.id)).toBe("enviado");
    });

    test("itensEmLotesAbertos devolve só o que está em lote aberto", async () => {
      const c = await comLote(["x1", "x2"]);
      const achados = await c.repositorio.itensEmLotesAbertos([
        { driveId: "d1", itemId: "x1" },
        { driveId: "d1", itemId: "nao-existe" },
        { driveId: "outro", itemId: "x2" },
      ]);
      expect([...achados]).toEqual([chaveDoItem("d1", "x1")]);
    });

    test("removerDoLote e renomearNoLote; lote esvaziado é descartado na hora", async () => {
      const c = await comLote(["x1", "x2"]);
      await c.repositorio.renomearNoLote("d1", "x1", "novo.jpg");
      await c.repositorio.removerDoLote("d1", "x2");
      let [lote] = await c.lotesDe("a1");
      expect(lote.arquivos.map((a) => a.nome)).toEqual(["novo.jpg"]);

      await c.repositorio.removerDoLote("d1", "x1");
      expect(await c.estadoDe(c.lote.id)).toBe("descartado");

      // O próximo arquivo abre lote novo, com `primeiroEm` novo.
      await c.repositorio.adicionarAoLote({
        associadoId: "a1",
        vistoEm: depois(500),
        arquivos: [arquivo("x9")],
      });
      const lotes = await c.lotesDe("a1");
      expect(lotes).toHaveLength(2);
      [, lote] = lotes;
      expect(lote).toMatchObject({ estado: "aberto", primeiroEm: depois(500) });
    });

    test("lotesVencidos: aberto só depois do silêncio; espera máxima; nova tentativa", async () => {
      const c = await comLote(["x1"]);
      const ids = async (min: number) =>
        (await c.repositorio.lotesVencidos(depois(min), REGRA)).map(
          (l) => l.id,
        );
      expect(await ids(59)).toEqual([]);
      expect(await ids(60)).toEqual([c.lote.id]);

      // Com tentativa agendada, vale a hora da tentativa, não o silêncio.
      await reservar(c, c.lote.id);
      await c.repositorio.marcarEnviando(c.lote.id, depois(60), VALIDADE);
      await c.repositorio.devolverComFalha(c.lote.id, depois(75));
      expect(await ids(74)).toEqual([]);
      expect(await ids(75)).toEqual([c.lote.id]);
    });

    test("lotesVencidos: reservado e enviando só quando a reserva vence", async () => {
      const c = await comLote(["x1"]);
      await reservar(c, c.lote.id, 60);
      const ids = async (min: number) =>
        (await c.repositorio.lotesVencidos(depois(min), REGRA)).map(
          (l) => l.id,
        );
      expect(await ids(69)).toEqual([]);
      expect(await ids(70)).toEqual([c.lote.id]);

      await c.repositorio.marcarEnviando(c.lote.id, depois(65), VALIDADE);
      expect(await ids(74)).toEqual([]);
      expect(await ids(75)).toEqual([c.lote.id]);
    });

    test("a validade da reserva é de cada lote, não global", async () => {
      const a = await comLote(["x1"], "a1");
      await a.repositorio.adicionarAoLote({
        associadoId: "a2",
        vistoEm: T0,
        arquivos: [arquivo("y1")],
      });
      const [loteB] = await a.lotesDe("a2");
      await reservar(a, a.lote.id, 60, 5 * MIN);
      await reservar(a, loteB.id, 60, 30 * MIN);
      const ids = async (min: number) =>
        (await a.repositorio.lotesVencidos(depois(min), REGRA))
          .filter((l) => l.estado === "reservado")
          .map((l) => l.id);
      expect(await ids(66)).toEqual([a.lote.id]);
      expect((await ids(91)).sort()).toEqual([a.lote.id, loteB.id].sort());
    });

    test("reservarParaEnvio: só lote aberto E vencido, e só um chamador leva", async () => {
      const c = await comLote(["x1"]);
      expect(await reservar(c, c.lote.id, 59)).toBeNull(); // ainda não venceu
      const [r1, r2] = await Promise.all([
        reservar(c, c.lote.id),
        reservar(c, c.lote.id),
      ]);
      expect([r1, r2].filter(Boolean)).toHaveLength(1);
      expect(await c.estadoDe(c.lote.id)).toBe("reservado");
      expect((r1 ?? r2)?.tentativas).toBe(0); // reservar não conta tentativa
      expect(await reservar(c, c.lote.id)).toBeNull();
    });

    test("transições são condicionais ao estado esperado", async () => {
      const c = await comLote(["x1"]);
      const id = c.lote.id;
      const r = c.repositorio;

      // aberto: nada além de reservar/descartar vale
      expect(await r.marcarEnviando(id, depois(60), VALIDADE)).toBe(false);
      expect(await r.marcarEnviado(id, depois(60))).toBe(false);
      expect(await r.devolverComFalha(id, null)).toBe(false);
      expect(await r.marcarIncerto(id)).toBe(false);
      expect(await r.liberarReserva(id)).toBe(false);

      await reservar(c, id);
      // reservado: não é enviado/falho/incerto
      expect(await r.marcarEnviado(id, depois(61))).toBe(false);
      expect(await r.devolverComFalha(id, null)).toBe(false);
      expect(await r.marcarIncerto(id)).toBe(false);
      expect(await r.marcarEnviando(id, depois(60), VALIDADE)).toBe(true);
      expect(await r.marcarEnviando(id, depois(60), VALIDADE)).toBe(false);

      // enviando: não descarta nem libera
      expect(await r.marcarDescartado(id, "desligado")).toBe(false);
      expect(await r.liberarReserva(id)).toBe(false);
      expect(await c.estadoDe(id)).toBe("enviando");
      expect((await c.lotesDe("a1"))[0].tentativas).toBe(1);

      expect(await r.marcarIncerto(id)).toBe(true);
      // incerto é final: nada mais mexe
      expect(await r.devolverComFalha(id, null)).toBe(false);
      expect(await r.marcarEnviado(id, depois(62))).toBe(false);
      expect(await r.marcarIncerto(id)).toBe(false);
      expect(await c.estadoDe(id)).toBe("incerto");
    });

    test("liberarReserva volta a aberto sem contar tentativa; descartar vale em aberto e reservado", async () => {
      const c = await comLote(["x1"]);
      await reservar(c, c.lote.id);
      expect(await c.repositorio.liberarReserva(c.lote.id)).toBe(true);
      expect(await c.estadoDe(c.lote.id)).toBe("aberto");
      expect((await c.lotesDe("a1"))[0].tentativas).toBe(0);

      await reservar(c, c.lote.id);
      expect(await c.repositorio.marcarDescartado(c.lote.id, "desligado")).toBe(
        true,
      );
      expect(await c.estadoDe(c.lote.id)).toBe("descartado");
      expect(await c.repositorio.marcarDescartado(c.lote.id, "desligado")).toBe(
        false,
      );
    });

    test("devolverComFalha: com hora volta a aberto; sem hora falhou de vez", async () => {
      const c = await comLote(["x1"]);
      await reservar(c, c.lote.id);
      await c.repositorio.marcarEnviando(c.lote.id, depois(60), VALIDADE);
      expect(await c.repositorio.devolverComFalha(c.lote.id, depois(75))).toBe(
        true,
      );
      expect(await c.estadoDe(c.lote.id)).toBe("aberto");
      await reservar(c, c.lote.id, 75);
      await c.repositorio.marcarEnviando(c.lote.id, depois(75), VALIDADE);
      expect(await c.repositorio.devolverComFalha(c.lote.id, null)).toBe(true);
      expect(await c.estadoDe(c.lote.id)).toBe("falhou");
      expect((await c.lotesDe("a1"))[0].tentativas).toBe(2);
    });
  });
}
