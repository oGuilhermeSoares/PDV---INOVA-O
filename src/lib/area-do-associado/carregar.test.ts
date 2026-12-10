import { afterEach, describe, expect, test, vi } from "vitest";

import type { DependenciasDaArea } from "@/lib/area-do-associado/portas";
import type { PastaDaLoja } from "@/lib/loja";
import { criarLeitorDeSessaoEmMemoria } from "@/testes/acesso-a-arquivos-em-memoria";
import {
  criarLeitorDeConteudoEmMemoria,
  criarLojasEmMemoria,
} from "@/testes/area-do-associado-em-memoria";
import { pedido } from "@/testes/acesso-a-arquivos-em-memoria";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

const { carregarAreaDoAssociado } =
  await import("@/lib/area-do-associado/carregar");

const DRIVE = "drive";
const arq = (id: string, nome: string) => ({
  id,
  nome,
  atualizadoEm: "2026-10-28T12:00:00Z",
});

const pastasA: PastaDaLoja[] = [
  {
    nome: "",
    arquivos: [arq("a-pdf", "Assessoria GC - Jumauti Ltda (1).pdf")],
  },
  { nome: "Estudos", arquivos: [arq("a-estudo", "BRICK.pdf")] },
  { nome: "Fotos antes", arquivos: [arq("a-antes", "Foto 1.jpg")] },
  { nome: "Fotos Depois", arquivos: [arq("a-depois", "Foto 2.jpg")] },
  { nome: "Interno", arquivos: [arq("a-interno", "Rascunho.docx")] },
];
const pastasB: PastaDaLoja[] = [
  { nome: "", arquivos: [arq("b-pdf", "Segredo da B.pdf")] },
];

function montar() {
  const sessao = criarLeitorDeSessaoEmMemoria();
  const lojas = criarLojasEmMemoria({
    "assoc-a": [
      {
        id: "loja-a2",
        nome: "Zeta",
        pasta: { itemId: "sp-a2", driveId: DRIVE },
      },
      { id: "loja-a", nome: "Alfa", pasta: { itemId: "sp-a", driveId: DRIVE } },
    ],
    "assoc-b": [
      { id: "loja-b", nome: "Beta", pasta: { itemId: "sp-b", driveId: DRIVE } },
    ],
    "assoc-sem": [],
  });
  const conteudo = criarLeitorDeConteudoEmMemoria({
    "sp-a": pastasA,
    "sp-a2": [],
    "sp-b": pastasB,
  });
  const deps: DependenciasDaArea = { sessao, lojas, conteudo };
  return { deps, sessao, lojas, conteudo };
}

const silencio = () => {};

describe("carregarAreaDoAssociado", () => {
  afterEach(() => vi.restoreAllMocks());

  test("sem sessão", async () => {
    const { deps, lojas, conteudo } = montar();
    const r = await carregarAreaDoAssociado(deps, pedido("/loja"), undefined);
    expect(r).toEqual({ tipo: "sem-sessao" });
    expect(lojas.consultas).toEqual([]);
    expect(conteudo.chamadas).toEqual([]);
  });

  test("admin não é associado (por enquanto: 404)", async () => {
    const { deps, lojas, conteudo } = montar();
    const r = await carregarAreaDoAssociado(deps, pedido("/loja", "admin"));
    expect(r).toEqual({ tipo: "nao-e-associado" });
    expect(lojas.consultas).toEqual([]);
    expect(conteudo.chamadas).toEqual([]);
  });

  test.each([
    { tipo: "associado" },
    { tipo: "associado", associadoId: "" },
    { tipo: "associado", associadoId: 7 },
    { tipo: "estranho" },
  ])("sessão com forma inválida (%j) não consulta nada", async (forma) => {
    const { deps, sessao, lojas, conteudo } = montar();
    vi.spyOn(sessao, "ler").mockResolvedValue(forma as never);
    const r = await carregarAreaDoAssociado(deps, pedido("/loja", "x"));
    expect(r.tipo).toBe("nao-e-associado");
    expect(lojas.consultas).toEqual([]);
    expect(conteudo.chamadas).toEqual([]);
  });

  test("associado sem lojas", async () => {
    const { deps } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja", "associado:assoc-sem"),
    );
    expect(r).toEqual({ tipo: "sem-lojas" });
  });

  test("sem lojaId: a primeira loja por nome, com as seções da loja", async () => {
    const { deps, conteudo } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja", "associado:assoc-a"),
    );
    if (r.tipo !== "ok") throw new Error(`esperava ok, veio ${r.tipo}`);
    expect(r.loja.id).toBe("loja-a");
    expect(r.erro).toBe(false);
    expect(r.lojas.map((l) => l.id)).toEqual(["loja-a", "loja-a2"]);
    expect(r.secoes.map((s) => s.id)).toEqual([
      "relatorios",
      "estudo",
      "antes",
      "depois",
    ]);
    expect(r.secoes[0].arquivos[0].nome).toBe(
      "Assessoria GC - Jumauti Ltda (1).pdf",
    );
    expect(conteudo.chamadas).toEqual([{ itemId: "sp-a", driveId: DRIVE }]);
  });

  test("a pasta Interno nunca chega às seções", async () => {
    const { deps } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja", "associado:assoc-a"),
    );
    if (r.tipo !== "ok") throw new Error("esperava ok");
    const ids = r.secoes.flatMap((s) => s.arquivos.map((a) => a.id));
    expect(ids).not.toContain("a-interno");
  });

  test("com duas lojas, a escolhida pela URL; o seletor lista as duas", async () => {
    const { deps, conteudo } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja/loja-a2", "associado:assoc-a"),
      "loja-a2",
    );
    if (r.tipo !== "ok") throw new Error("esperava ok");
    expect(r.loja.id).toBe("loja-a2");
    expect(r.lojas).toHaveLength(2);
    expect(conteudo.chamadas).toEqual([{ itemId: "sp-a2", driveId: DRIVE }]);
  });

  test("SEGURANÇA: o id da loja de B, com a sessão de A, não encontra e não lê a pasta de B", async () => {
    const { deps, conteudo } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja/loja-b", "associado:assoc-a"),
      "loja-b",
    );
    expect(r).toEqual({ tipo: "loja-nao-encontrada" });
    expect(conteudo.chamadas).toEqual([]);
  });

  test("SEGURANÇA: a loja de outro associado e a inexistente dão o mesmo resultado", async () => {
    const { deps } = montar();
    const sessao = pedido("/loja", "associado:assoc-a");
    const deB = await carregarAreaDoAssociado(deps, sessao, "loja-b");
    const naoExiste = await carregarAreaDoAssociado(deps, sessao, "nao-existe");
    expect(deB).toEqual(naoExiste);
  });

  test("SEGURANÇA: o id da pasta do SharePoint na URL não vale como id de loja", async () => {
    const { deps, conteudo } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja/sp-b", "associado:assoc-a"),
      "sp-b",
    );
    expect(r.tipo).toBe("loja-nao-encontrada");
    expect(conteudo.chamadas).toEqual([]);
  });

  test("SEGURANÇA: o associado vem só da sessão; B vê só o dele", async () => {
    const { deps, lojas } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja?associado=assoc-a", "associado:assoc-b", {
        "x-associado": "assoc-a",
      }),
    );
    if (r.tipo !== "ok") throw new Error("esperava ok");
    expect(lojas.consultas).toEqual(["assoc-b"]);
    expect(r.lojas.map((l) => l.id)).toEqual(["loja-b"]);
    const arquivos = r.secoes.flatMap((s) => s.arquivos.map((a) => a.id));
    expect(arquivos).toEqual(["b-pdf"]);
  });

  test("sessão que lança: o erro sobe (error.tsx)", async () => {
    const { deps, sessao } = montar();
    sessao.falhar = true;
    await expect(
      carregarAreaDoAssociado(deps, pedido("/loja", "associado:assoc-a")),
    ).rejects.toThrow("sessão fora do ar");
  });

  test("banco que lança: o erro sobe (error.tsx)", async () => {
    const { deps, lojas } = montar();
    lojas.falhar = true;
    await expect(
      carregarAreaDoAssociado(deps, pedido("/loja", "associado:assoc-a")),
    ).rejects.toThrow("banco fora do ar");
  });

  test("leitor de conteúdo que lança: ok com erro, sem seções, e o log só tem o nome do erro", async () => {
    const { deps, conteudo } = montar();
    const aviso = vi.spyOn(console, "warn").mockImplementation(silencio);
    conteudo.falhar = new TypeError(
      "https://graph.example/segredo?tempauth=SEGREDO-123",
    );
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja", "associado:assoc-a"),
    );
    if (r.tipo !== "ok") throw new Error("esperava ok");
    expect(r.erro).toBe(true);
    expect(r.secoes).toEqual([]);
    expect(r.lojas).toHaveLength(2);
    const log = aviso.mock.calls.flat().join(" ");
    expect(log).toContain("TypeError");
    expect(log).not.toContain("SEGREDO");
    expect(log).not.toContain("https://");
  });

  test("nenhum link do SharePoint ou do Graph nas props: só rotas protegidas relativas", async () => {
    const { deps } = montar();
    const r = await carregarAreaDoAssociado(
      deps,
      pedido("/loja", "associado:assoc-a"),
    );
    if (r.tipo !== "ok") throw new Error("esperava ok");
    const json = JSON.stringify(r);
    expect(json).not.toContain("https://");
    expect(json.toLowerCase()).not.toContain("sharepoint");
    const urls = r.secoes.flatMap((s) => s.arquivos.map((a) => a.url));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url).toMatch(/^\/arquivos\/[^/]+\/ver$/);
  });
});
