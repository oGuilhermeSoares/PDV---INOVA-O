// As portas da situação do associado (card #26): ativo ou suspenso. A regra
// não conhece o banco: tudo vem por estas portas, que os cards #5 (banco),
// #7 (cadastro) e #10 (login) implementam. Hoje as fábricas de
// `dependencias.ts` lançam `DependenciasNaoConfiguradas`.
//
// A suspensão vale para o associado inteiro (todas as lojas e CNPJs dele) e
// reaproveita o `ativo` do #7. Nada é apagado: reativar devolve tudo.

export { DependenciasNaoConfiguradas } from "@/lib/dependencias-nao-configuradas";

export const MOTIVOS_DA_SUSPENSAO = ["mensalidade", "outro"] as const;
export type MotivoDaSuspensao = (typeof MOTIVOS_DA_SUSPENSAO)[number];

/**
 * Card #7: o `ativo` do associado. Só `true` libera: um id que não existe no
 * cadastro devolve `false` (falha fechada). Lança se o banco falhar (quem
 * chama nega).
 */
export type SituacaoDoAssociado = {
  estaAtivo(associadoId: string): Promise<boolean>;
};

/** Uma mudança de situação: quem, quando e por quê. Só se insere, nunca se edita. */
export type MudancaDeSituacao = {
  associadoId: string;
  /** O valor novo: `false` desativa, `true` reativa. */
  ativo: boolean;
  /** Obrigatório ao desativar; `null` ao reativar. */
  motivo: MotivoDaSuspensao | null;
  observacao: string | null;
  adminId: string;
  em: Date;
};

export type ResultadoDaAplicacao =
  | "aplicada"
  /** O associado já estava nessa situação: nada foi gravado. */
  | "sem-mudanca"
  | "associado-inexistente";

/**
 * Cards #5 e #7: o histórico (só inserção) e o `ativo` do associado mudam
 * **juntos**, numa operação única da porta.
 *
 * CONTRATO OBRIGATÓRIO de `aplicarMudanca`:
 * - Roda numa transação única: se qualquer passo falhar, nada é gravado e a
 *   operação lança.
 * - É condicionada ao valor atual, de forma atômica:
 *   `UPDATE associado SET ativo = $novo WHERE id = $id AND ativo <> $novo` e o
 *   `INSERT` da linha do histórico **só se uma linha mudou**. Duas mudanças
 *   simultâneas iguais gravam uma linha só (a outra devolve `sem-mudanca`).
 * - Associado que não existe devolve `associado-inexistente`, sem gravar nada.
 */
export type RegistroDeSituacao = {
  aplicarMudanca(mudanca: MudancaDeSituacao): Promise<ResultadoDaAplicacao>;
  /** Da mais recente para a mais antiga. */
  listar(associadoId: string): Promise<MudancaDeSituacao[]>;
};

/**
 * Card #10: onde guardar o último aviso de suspensão enviado por associado.
 *
 * CONTRATO OBRIGATÓRIO de `reservarEnvio`: um upsert condicional **atômico**,
 * que decide e marca no mesmo passo:
 *
 *   INSERT INTO aviso_de_suspensao (associado_id, enviado_em) VALUES ($id, $agora)
 *   ON CONFLICT (associado_id) DO UPDATE SET enviado_em = $agora
 *   WHERE aviso_de_suspensao.enviado_em <= $agora - $intervalo
 *      OR aviso_de_suspensao.enviado_em > $agora
 *
 * Devolve `true` só se esta chamada inseriu ou atualizou a linha (ou seja,
 * ganhou a reserva e pode enviar). Um último envio no futuro (o relógio voltou)
 * conta como liberado. Chamadas concorrentes: só uma devolve `true`. Lança se
 * o banco falhar (quem chama não envia).
 */
export type RegistroDeAvisos = {
  reservarEnvio(
    associadoId: string,
    agora: Date,
    intervaloMs: number,
  ): Promise<boolean>;
};

/** Card #7: os e-mails cadastrados do associado (a fonte é o cadastro, nunca a tela de login). */
export type EmailsDoAssociado = {
  emailsDe(associadoId: string): Promise<string[]>;
};
