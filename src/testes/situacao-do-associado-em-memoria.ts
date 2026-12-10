import type {
  EmailsDoAssociado,
  MudancaDeSituacao,
  RegistroDeAvisos,
  RegistroDeSituacao,
  SituacaoDoAssociado,
} from "@/lib/situacao-do-associado/portas";

// Dublês em memória da situação do associado (card #26), só para os testes. As
// versões de verdade vêm dos cards #5, #7 e #10.

export type SituacaoEmMemoria = SituacaoDoAssociado &
  RegistroDeSituacao & {
    /** Faz `estaAtivo` lançar. */
    falhar: boolean;
    /** Faz `aplicarMudanca` lançar no meio: nada fica gravado (transação). */
    falharAoAplicar: boolean;
    /** Quem não está na lista é ativo (desde que esteja no cadastro). */
    desativados: Set<string>;
    /**
     * O cadastro conhecido. Quem não está nele não existe: `estaAtivo` devolve
     * `false` (falha fechada) e `aplicarMudanca` devolve `associado-inexistente`.
     * `null`: todo id é conhecido (para testes que não cuidam do cadastro).
     */
    cadastrados: Set<string> | null;
    historico: MudancaDeSituacao[];
    consultas: string[];
  };

export function criarSituacaoEmMemoria(
  desativados: string[] = [],
  cadastrados?: string[],
): SituacaoEmMemoria {
  const conhecido = (id: string) => !s.cadastrados || s.cadastrados.has(id);
  const s: SituacaoEmMemoria = {
    falhar: false,
    falharAoAplicar: false,
    desativados: new Set(desativados),
    cadastrados: cadastrados ? new Set(cadastrados) : null,
    historico: [],
    consultas: [],
    async estaAtivo(associadoId) {
      s.consultas.push(associadoId);
      if (s.falhar) throw new Error("banco fora do ar");
      return conhecido(associadoId) && !s.desativados.has(associadoId);
    },
    async aplicarMudanca(mudanca) {
      // Deixa as chamadas concorrentes se intercalarem; a seção abaixo é
      // síncrona, como a transação com `UPDATE ... WHERE ativo <> $novo`.
      await Promise.resolve();
      if (!conhecido(mudanca.associadoId)) return "associado-inexistente";
      const ativoAgora = !s.desativados.has(mudanca.associadoId);
      if (ativoAgora === mudanca.ativo) return "sem-mudanca";
      // "Transação": falhou no meio, nada é gravado.
      if (s.falharAoAplicar) throw new Error("banco fora do ar");
      s.historico.push(mudanca);
      if (mudanca.ativo) s.desativados.delete(mudanca.associadoId);
      else s.desativados.add(mudanca.associadoId);
      return "aplicada";
    },
    async listar(associadoId) {
      return s.historico.filter((m) => m.associadoId === associadoId).reverse();
    },
  };
  return s;
}

export type AvisosEmMemoria = RegistroDeAvisos & {
  ultimos: Map<string, Date>;
  falhar: boolean;
};

export function criarAvisosEmMemoria(): AvisosEmMemoria {
  const a: AvisosEmMemoria = {
    ultimos: new Map(),
    falhar: false,
    async reservarEnvio(associadoId, agora, intervaloMs) {
      // Deixa as chamadas concorrentes se intercalarem; a seção abaixo é
      // síncrona, como o upsert condicional atômico do banco.
      await Promise.resolve();
      if (a.falhar) throw new Error("banco fora do ar");
      const ultimo = a.ultimos.get(associadoId);
      const liberado =
        !ultimo ||
        ultimo.getTime() > agora.getTime() ||
        ultimo.getTime() <= agora.getTime() - intervaloMs;
      if (!liberado) return false;
      a.ultimos.set(associadoId, agora);
      return true;
    },
  };
  return a;
}

export type CadastroDeEmailsEmMemoria = EmailsDoAssociado & {
  falhar: boolean;
  emails: Map<string, string[]>;
};

export function criarEmailsEmMemoria(
  emails: Record<string, string[]> = {},
): CadastroDeEmailsEmMemoria {
  const c: CadastroDeEmailsEmMemoria = {
    falhar: false,
    emails: new Map(Object.entries(emails)),
    async emailsDe(associadoId) {
      if (c.falhar) throw new Error("banco fora do ar");
      return c.emails.get(associadoId) ?? [];
    },
  };
  return c;
}
