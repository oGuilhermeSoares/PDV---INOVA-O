import {
  MOTIVOS_DA_SUSPENSAO,
  type MotivoDaSuspensao,
  type MudancaDeSituacao,
  type RegistroDeSituacao,
} from "@/lib/situacao-do-associado/portas";

// A lógica pura de desativar e reativar um associado (card #26). O #7 chama
// `mudarSituacao` na ação do admin, com a `SessaoDeAdmin` que o leitor de
// sessão do admin (#6) criou. O #7 NÃO pode gravar o `ativo` por conta própria:
// toda mudança passa por aqui, e a gravação é a operação única
// `RegistroDeSituacao.aplicarMudanca`. Nada é apagado: reativar devolve o
// acesso, sem aviso retroativo.

export const MAX_OBSERVACAO = 300;

/** O formato de `associadoId` e `adminId` (o mesmo dos ids do #18). */
export const FORMATO_DE_ID = /^[A-Za-z0-9_-]{1,64}$/;

declare const marcaDaSessaoDeAdmin: unique symbol;

/**
 * Quem está mudando a situação. É um tipo marcado (branded): não se monta um
 * por acaso a partir de um formulário. A única forma de criar é
 * `sessaoDeAdmin`, e só o leitor de sessão do admin (#6) pode chamá-la, com o
 * id da sessão validada no servidor. Nunca com um valor vindo do navegador.
 */
export type SessaoDeAdmin = {
  readonly adminId: string;
  readonly [marcaDaSessaoDeAdmin]: true;
};

/** Contrato: só o leitor de sessão do admin (#6) chama, depois de validar a sessão. */
export function sessaoDeAdmin(adminId: string): SessaoDeAdmin {
  return { adminId } as SessaoDeAdmin;
}

/** Os dados que o formulário do admin traz. Nada aqui diz quem é o admin. */
export type EntradaDaMudanca = {
  associadoId: string;
  /** O valor novo: `false` desativa, `true` reativa. */
  ativo: boolean;
  /** Obrigatório ao desativar. Ao reativar é ignorado. */
  motivo?: string | null;
  observacao?: string | null;
};

export type CampoInvalido =
  "associadoId" | "adminId" | "ativo" | "motivo" | "observacao";

export type ResultadoDaMudanca =
  | { tipo: "ok"; mudanca: MudancaDeSituacao }
  /** Já estava assim: nada foi gravado. */
  | { tipo: "sem-mudanca" }
  /** O associado não existe no cadastro: nada foi gravado. */
  | { tipo: "associado-inexistente" }
  | { tipo: "invalido"; campo: CampoInvalido; mensagem: string };

/**
 * Proibidos: todo `\p{C}` (controle, formato, surrogate solto, uso privado),
 * incluindo quebras de linha, DEL, NEL e os bidi (U+202A–202E, U+2066–2069),
 * mais o separador de linha e o de parágrafo. Exceção: o ZWJ (U+200D), que
 * cola os emojis compostos. Os seletores de variação (U+FE0E e U+FE0F) não
 * são `\p{C}`, então já passam.
 */
const PROIBIDOS = /(?!‍)\p{C}|[\p{Zl}\p{Zp}]/u;

const invalido = (
  campo: CampoInvalido,
  mensagem: string,
): ResultadoDaMudanca => ({ tipo: "invalido", campo, mensagem });

export function idValido(valor: unknown): valor is string {
  return typeof valor === "string" && FORMATO_DE_ID.test(valor);
}

export function motivoValido(valor: unknown): valor is MotivoDaSuspensao {
  return (
    typeof valor === "string" &&
    (MOTIVOS_DA_SUSPENSAO as readonly string[]).includes(valor)
  );
}

/**
 * Texto aparado, sem caracteres de controle nem quebras de linha, com no
 * máximo `MAX_OBSERVACAO` unidades UTF-16 (`String.length`): um emoji comum vale
 * 2, e um composto vale mais.
 */
export function normalizarObservacao(
  valor: unknown,
): { ok: true; valor: string | null } | { ok: false } {
  if (valor === undefined || valor === null) return { ok: true, valor: null };
  if (typeof valor !== "string") return { ok: false };
  const texto = valor.trim();
  if (texto === "") return { ok: true, valor: null };
  if (texto.length > MAX_OBSERVACAO || PROIBIDOS.test(texto)) {
    return { ok: false };
  }
  return { ok: true, valor: texto };
}

export async function mudarSituacao(
  deps: {
    registro: RegistroDeSituacao;
    agora?: () => Date;
  },
  admin: SessaoDeAdmin,
  entrada: EntradaDaMudanca,
): Promise<ResultadoDaMudanca> {
  // O valor pode ter sido forjado por um `as`: confere o formato mesmo assim.
  // Sem aparar: um id com espaço ou quebra de linha é recusado, não corrigido.
  const adminId: unknown = admin?.adminId;
  if (!idValido(adminId)) {
    return invalido("adminId", "Só a equipe logada pode mudar a situação.");
  }
  if (!idValido(entrada.associadoId)) {
    return invalido("associadoId", "Associado inválido.");
  }
  if (typeof entrada.ativo !== "boolean") {
    return invalido("ativo", "Situação inválida.");
  }

  let motivo: MotivoDaSuspensao | null = null;
  if (!entrada.ativo) {
    if (!motivoValido(entrada.motivo)) {
      return invalido("motivo", "Escolha o motivo da suspensão.");
    }
    motivo = entrada.motivo;
  }
  const obs = normalizarObservacao(entrada.observacao);
  if (!obs.ok) {
    return invalido(
      "observacao",
      `A observação aceita até ${MAX_OBSERVACAO} caracteres, só texto e sem quebras de linha.`,
    );
  }

  const mudanca: MudancaDeSituacao = {
    associadoId: entrada.associadoId,
    ativo: entrada.ativo,
    motivo,
    observacao: obs.valor,
    adminId,
    em: (deps.agora ?? (() => new Date()))(),
  };
  // Uma só operação, transacional e condicionada ao valor atual: a idempotência
  // e a corrida de duas mudanças iguais ficam resolvidas na porta. Se lançar,
  // nada foi gravado.
  const resultado = await deps.registro.aplicarMudanca(mudanca);
  if (resultado === "aplicada") return { tipo: "ok", mudanca };
  if (resultado === "sem-mudanca") return { tipo: "sem-mudanca" };
  return { tipo: "associado-inexistente" };
}
