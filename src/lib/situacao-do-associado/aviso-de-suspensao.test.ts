import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import { agendarAvisoDeSuspensao } from "@/lib/situacao-do-associado/agendar-aviso";
import {
  ASSUNTO_DO_AVISO,
  INTERVALO_DO_AVISO_MS,
  MAX_DESTINATARIOS,
  TEXTO_DO_AVISO,
  avisarSuspensao,
} from "@/lib/situacao-do-associado/aviso-de-suspensao";
import {
  criarAvisosEmMemoria,
  criarEmailsEmMemoria,
} from "@/testes/situacao-do-associado-em-memoria";

const T0 = new Date("2026-12-10T12:00:00Z");

function montar(emails: Record<string, string[]> = {}) {
  const avisos = criarAvisosEmMemoria();
  const cadastro = criarEmailsEmMemoria({
    "assoc-a": ["dono@loja.com.br", "gerente@loja.com.br"],
    "assoc-b": ["b@x.com"],
    ...emails,
  });
  const enviados: { para: string[]; assunto: string; texto: string }[] = [];
  let agora = T0;
  let falharEnvio = false;
  const deps = {
    avisos,
    cadastro,
    agora: () => agora,
    enviar: async (m: (typeof enviados)[number]) => {
      if (falharEnvio) throw new Error("smtp fora do ar");
      enviados.push(m);
    },
  };
  return {
    avisos,
    cadastro,
    enviados,
    deps,
    passar: (ms: number) => (agora = new Date(agora.getTime() + ms)),
    quebrarEnvio: () => (falharEnvio = true),
  };
}

describe("avisarSuspensao", () => {
  test("envia o texto fixo aos e-mails do cadastro", async () => {
    const { deps, enviados } = montar();
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("enviado");
    expect(enviados).toEqual([
      {
        para: ["dono@loja.com.br", "gerente@loja.com.br"],
        assunto: ASSUNTO_DO_AVISO,
        texto: TEXTO_DO_AVISO,
      },
    ]);
  });

  test("o limite: um por associado a cada 24 h", async () => {
    const { deps, enviados, passar } = montar();
    await avisarSuspensao(deps, "assoc-a");
    passar(INTERVALO_DO_AVISO_MS - 1);
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("limitado");
    expect(enviados).toHaveLength(1);
    passar(1);
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("enviado");
    expect(enviados).toHaveLength(2);
  });

  test("o limite é por associado", async () => {
    const { deps, enviados } = montar();
    await avisarSuspensao(deps, "assoc-a");
    expect(await avisarSuspensao(deps, "assoc-b")).toBe("enviado");
    expect(enviados).toHaveLength(2);
  });

  test("concorrência: vários avisos ao mesmo tempo mandam um e-mail só", async () => {
    const { deps, enviados } = montar();
    const r = await Promise.all(
      Array.from({ length: 20 }, () => avisarSuspensao(deps, "assoc-a")),
    );
    expect(r.filter((x) => x === "enviado")).toHaveLength(1);
    expect(r.filter((x) => x === "limitado")).toHaveLength(19);
    expect(enviados).toHaveLength(1);
  });

  test("um último envio no futuro (o relógio voltou) não bloqueia para sempre", async () => {
    const { deps, enviados, avisos } = montar();
    avisos.ultimos.set("assoc-a", new Date(T0.getTime() + 3 * 86_400_000));
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("enviado");
    expect(enviados).toHaveLength(1);
  });

  test("o texto não leva motivo, nome nem CNPJ", () => {
    const tudo = `${ASSUNTO_DO_AVISO} ${TEXTO_DO_AVISO}`;
    expect(tudo).not.toMatch(/mensalidade|motivo|\d{2}\.?\d{3}\.?\d{3}/i);
    expect(TEXTO_DO_AVISO).toContain("suspenso");
    expect(TEXTO_DO_AVISO).toContain("equipe de PDV");
  });

  test("o e-mail enviado, serializado, não leva id, nome nem CNPJ", async () => {
    const { deps, enviados, cadastro } = montar();
    cadastro.emails.set("assoc-a", ["dono@loja.com.br"]);
    await avisarSuspensao(deps, "assoc-a");
    const { assunto, texto } = enviados[0];
    const serializado = JSON.stringify({ assunto, texto });
    expect(serializado).not.toContain("assoc-a");
    expect(serializado).not.toMatch(/Drogaria|CNPJ|\d{2}\.?\d{3}\.?\d{3}/i);
    expect(serializado).not.toMatch(/mensalidade|motivo/i);
  });

  test("falha fechada: sem reservar o envio, não envia e não lança", async () => {
    const { deps, enviados, avisos } = montar();
    avisos.falhar = true;
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("falhou");
    expect(enviados).toHaveLength(0);
  });

  test("falha fechada: sem ler o cadastro, não envia e não lança", async () => {
    const { deps, enviados, cadastro } = montar();
    cadastro.falhar = true;
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("falhou");
    expect(enviados).toHaveLength(0);
  });

  test("falha no envio não lança, e o intervalo continua valendo", async () => {
    const { deps, quebrarEnvio } = montar();
    quebrarEnvio();
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("falhou");
    expect(await avisarSuspensao(deps, "assoc-a")).toBe("limitado");
  });

  test("sem e-mail cadastrado não envia nem reserva", async () => {
    const { deps, avisos } = montar({ "assoc-c": [] });
    expect(await avisarSuspensao(deps, "assoc-c")).toBe("sem-destinatarios");
    expect(avisos.ultimos.size).toBe(0);
  });

  test("associadoId com formato inválido não consulta nada", async () => {
    const { deps, enviados, avisos } = montar();
    expect(await avisarSuspensao(deps, "a\nb")).toBe("falhou");
    expect(enviados).toHaveLength(0);
    expect(avisos.ultimos.size).toBe(0);
  });
});

describe("destinatários", () => {
  test("trim, sem vazios, sem duplicados, sem CR/LF e sem endereço inválido", async () => {
    const { deps, enviados } = montar({
      "assoc-c": [
        "  dono@loja.com.br  ",
        "",
        "   ",
        "DONO@loja.com.br",
        "dono@loja.com.br",
        "injeta@x.com\r\nBcc: alguem@x.com",
        "com espaço@x.com",
        "sem-arroba",
        "sem@ponto",
        "ok@outra.com",
      ],
    });
    expect(await avisarSuspensao(deps, "assoc-c")).toBe("enviado");
    expect(enviados[0].para).toEqual(["dono@loja.com.br", "ok@outra.com"]);
  });

  test(`no máximo ${MAX_DESTINATARIOS} destinatários`, async () => {
    const { deps, enviados } = montar({
      "assoc-c": Array.from({ length: 12 }, (_, i) => `p${i}@x.com`),
    });
    await avisarSuspensao(deps, "assoc-c");
    expect(enviados[0].para).toEqual(
      ["p0", "p1", "p2", "p3", "p4"].map((p) => `${p}@x.com`),
    );
  });

  test("só entradas inválidas: sem destinatários", async () => {
    const { deps, enviados } = montar({ "assoc-c": ["a\nb@x.com", "", " "] });
    expect(await avisarSuspensao(deps, "assoc-c")).toBe("sem-destinatarios");
    expect(enviados).toHaveLength(0);
  });
});

describe("agendarAvisoDeSuspensao", () => {
  test("não envia na hora: só agenda, e a tarefa envia depois", async () => {
    const { deps, enviados } = montar();
    const tarefas: (() => Promise<void>)[] = [];
    agendarAvisoDeSuspensao(deps, "assoc-a", (t) => tarefas.push(t));
    expect(tarefas).toHaveLength(1);
    expect(enviados).toHaveLength(0);
    await tarefas[0]();
    expect(enviados).toHaveLength(1);
  });

  test("a tarefa nunca rejeita, mesmo com tudo fora do ar", async () => {
    const { deps, avisos, cadastro } = montar();
    avisos.falhar = true;
    cadastro.falhar = true;
    const tarefas: (() => Promise<void>)[] = [];
    agendarAvisoDeSuspensao(deps, "assoc-a", (t) => tarefas.push(t));
    await expect(tarefas[0]()).resolves.toBeUndefined();
  });

  test("sem escopo de requisição (o agendador lança), roda do mesmo jeito", async () => {
    const { deps, enviados } = montar();
    agendarAvisoDeSuspensao(deps, "assoc-b", () => {
      throw new Error("fora de uma requisição");
    });
    await vi.waitFor(() => expect(enviados).toHaveLength(1));
  });
});
