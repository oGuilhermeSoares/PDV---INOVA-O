import { beforeEach, describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

const carregar = vi.fn();
vi.mock("@/lib/area-do-associado/da-pagina", () => ({
  carregarParaAPagina: (...args: unknown[]) => carregar(...args),
}));

// redirect e notFound do Next lançam; aqui lançam um texto reconhecível.
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    throw new Error(`REDIRECT:${destino}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ refresh: () => {} }),
}));

const Loja = (await import("@/app/loja/page")).default;
const paginaLoja = await import("@/app/loja/page");
const paginaDaLoja = await import("@/app/loja/[lojaId]/page");

const loja = {
  id: "loja-1",
  nome: "Drogaria Jumalti",
  pasta: { itemId: "sp-1", driveId: "d" },
};

beforeEach(() => carregar.mockReset());

describe("páginas da loja", () => {
  test("as duas são dinâmicas", () => {
    expect(paginaLoja.dynamic).toBe("force-dynamic");
    expect(paginaDaLoja.dynamic).toBe("force-dynamic");
  });

  test("/loja sem sessão vai para /entrar", async () => {
    carregar.mockResolvedValue({ tipo: "sem-sessao" });
    await expect(Loja()).rejects.toThrow("REDIRECT:/entrar");
  });

  test("/loja leva à primeira loja", async () => {
    carregar.mockResolvedValue({
      tipo: "ok",
      loja,
      lojas: [loja],
      secoes: [],
      erro: false,
    });
    await expect(Loja()).rejects.toThrow("REDIRECT:/loja/loja-1");
  });

  test.each(["nao-e-associado", "loja-nao-encontrada"])(
    "/loja com %s dá 404",
    async (tipo) => {
      carregar.mockResolvedValue({ tipo });
      await expect(Loja()).rejects.toThrow("NOT_FOUND");
    },
  );

  test("/loja/[lojaId] com loja de outro associado dá 404 e pede só o id da URL", async () => {
    carregar.mockResolvedValue({ tipo: "loja-nao-encontrada" });
    await expect(
      paginaDaLoja.default({ params: Promise.resolve({ lojaId: "de-outro" }) }),
    ).rejects.toThrow("NOT_FOUND");
    expect(carregar).toHaveBeenCalledWith("de-outro");
  });

  test("/loja/[lojaId] sem sessão vai para /entrar", async () => {
    carregar.mockResolvedValue({ tipo: "sem-sessao" });
    await expect(
      paginaDaLoja.default({ params: Promise.resolve({ lojaId: "x" }) }),
    ).rejects.toThrow("REDIRECT:/entrar");
  });

  test("/loja/[lojaId] ok monta a tela só com id e nome da loja", async () => {
    carregar.mockResolvedValue({
      tipo: "ok",
      loja,
      lojas: [loja],
      secoes: [],
      erro: false,
    });
    const elemento = await paginaDaLoja.default({
      params: Promise.resolve({ lojaId: "loja-1" }),
    });
    const props = (elemento as { props: { loja: unknown } }).props;
    expect(props.loja).toEqual({ id: "loja-1", nome: "Drogaria Jumalti" });
  });
});
