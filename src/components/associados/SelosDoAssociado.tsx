import { StatusBadge } from "@/components/ui/StatusBadge";
import type { ResumoDoAssociado } from "@/lib/cadastro/portas";

type Dados = Pick<ResumoDoAssociado, "ativo" | "pastaLigada" | "emails">;

/** "Pasta ligada" ou "Sem pasta" (card #8). */
export function SeloDaPasta({ pastaLigada }: Pick<Dados, "pastaLigada">) {
  return pastaLigada ? (
    <StatusBadge grupo="resolvido">Pasta ligada</StatusBadge>
  ) : (
    <StatusBadge grupo="aguardando">Sem pasta</StatusBadge>
  );
}

/** Sem e-mail, o associado não consegue receber o código de login. */
export function SeloDoEmail({ emails }: Pick<Dados, "emails">) {
  return emails.length > 0 ? (
    <StatusBadge grupo="resolvido">E-mail cadastrado</StatusBadge>
  ) : (
    <StatusBadge grupo="recusado">Sem e-mail</StatusBadge>
  );
}

export function SeloDaSituacao({ ativo }: Pick<Dados, "ativo">) {
  return ativo ? (
    <StatusBadge grupo="resolvido">Ativo</StatusBadge>
  ) : (
    <StatusBadge grupo="cancelado">Desativado</StatusBadge>
  );
}
