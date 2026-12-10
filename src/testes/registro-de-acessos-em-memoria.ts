import type {
  AcaoSobreArquivo,
  EntradaDeArquivo,
  EntradaDeLogin,
  GravadorDeAcessos,
  LeitorDeAcessos,
  LimpadorDeAcessos,
  RegistroDeAcesso,
} from "@/lib/registro-de-acessos/portas";

// Dublê em memória do registro de acessos (card #16), só para os testes. A
// versão de verdade vem do card #5.

export type RegistroEmMemoria = GravadorDeAcessos &
  LeitorDeAcessos &
  LimpadorDeAcessos & {
    /** Tudo o que foi gravado, na ordem. */
    logins: (EntradaDeLogin & { id: string })[];
    arquivos: (EntradaDeArquivo & { id: string })[];
    /** Faz todas as chamadas lançarem. */
    falhar: boolean;
    /** Faz `gravarArquivo` e `gravarLogin` nunca terminarem. */
    pendente: boolean;
    /** Quantas vezes `ultimoAcessoPorAssociado` foi chamado. */
    chamadasDoUltimoAcesso: number;
  };

export function criarRegistroEmMemoria(): RegistroEmMemoria {
  let proximo = 1;
  const novoId = () => `reg-${proximo++}`;
  const r: RegistroEmMemoria = {
    logins: [],
    arquivos: [],
    falhar: false,
    pendente: false,
    chamadasDoUltimoAcesso: 0,

    async gravarLogin(entrada) {
      if (r.falhar) throw new Error("banco fora do ar");
      if (r.pendente) return new Promise<void>(() => {});
      r.logins.push({ ...entrada, id: novoId() });
    },
    async gravarArquivo(entrada) {
      if (r.falhar) throw new Error("banco fora do ar");
      if (r.pendente) return new Promise<void>(() => {});
      r.arquivos.push({ ...entrada, id: novoId() });
    },
    async existeArquivoDesde(
      associadoId: string,
      itemId: string,
      acao: AcaoSobreArquivo,
      desde: Date,
    ) {
      if (r.falhar) throw new Error("banco fora do ar");
      return r.arquivos.some(
        (a) =>
          a.associadoId === associadoId &&
          a.itemId === itemId &&
          a.acao === acao &&
          a.em.getTime() >= desde.getTime(),
      );
    },

    async ultimoAcessoPorAssociado(ids) {
      r.chamadasDoUltimoAcesso++;
      if (r.falhar) throw new Error("banco fora do ar");
      const resultado: Record<string, Date | null> = {};
      for (const id of ids) {
        const datas = [
          ...r.logins.filter((l) => l.associadoId === id).map((l) => l.em),
          ...r.arquivos.filter((a) => a.associadoId === id).map((a) => a.em),
        ];
        resultado[id] = datas.length
          ? new Date(Math.max(...datas.map((d) => d.getTime())))
          : null;
      }
      return resultado;
    },
    async historico(associadoId, limite) {
      if (r.falhar) throw new Error("banco fora do ar");
      const todos: RegistroDeAcesso[] = [
        ...r.logins
          .filter((l) => l.associadoId === associadoId)
          .map((l) => ({
            tipo: "login" as const,
            id: l.id,
            em: l.em,
            cnpjUsado: l.cnpjUsado,
          })),
        ...r.arquivos
          .filter((a) => a.associadoId === associadoId)
          .map((a) => ({
            tipo: "arquivo" as const,
            id: a.id,
            em: a.em,
            itemId: a.itemId,
            nome: a.nome,
            acao: a.acao,
            ...(a.lojaId ? { lojaId: a.lojaId } : {}),
          })),
      ];
      return todos
        .sort((x, y) => y.em.getTime() - x.em.getTime())
        .slice(0, limite);
    },

    async apagarAnterioresA(data) {
      if (r.falhar) throw new Error("banco fora do ar");
      const antes = r.logins.length + r.arquivos.length;
      r.logins = r.logins.filter((l) => l.em.getTime() >= data.getTime());
      r.arquivos = r.arquivos.filter((a) => a.em.getTime() >= data.getTime());
      return antes - r.logins.length - r.arquivos.length;
    },
  };
  return r;
}

/**
 * Um `agendar` de teste: guarda as tarefas e deixa o teste esperar por todas
 * (o `after` do Next roda a tarefa depois da resposta).
 */
export function criarAgendadorDeTeste() {
  const tarefas: Promise<void>[] = [];
  return {
    agendar(tarefa: () => Promise<void>) {
      tarefas.push(tarefa());
    },
    /** Quantas tarefas foram agendadas. */
    get total() {
      return tarefas.length;
    },
    async esperar() {
      await Promise.all(tarefas);
    },
  };
}
