/**
 * Faltam os cards que ligam um módulo ao resto do portal (#4, #5, #6, #7 e
 * #10): quem chama responde 503 ou nega (falha fechada). Fica num módulo
 * neutro para que nenhum módulo dependa das portas de outro só por causa dele.
 */
export class DependenciasNaoConfiguradas extends Error {
  constructor() {
    super("Acesso aos arquivos não configurado (#4, #5, #6 e #10).");
    this.name = "DependenciasNaoConfiguradas";
  }
}
