// Como o aviso automático aparece para a equipe: horário de Brasília, igual ao
// resto do admin. Recebe ISO porque os dados passam do servidor ao navegador.

const FUSO = "America/Sao_Paulo";
/** Data ilegível não derruba a tela. */
const SEM_DATA = "—";

function partes(iso: string): Record<string, string> | null {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;
  const formato = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return Object.fromEntries(
    formato.formatToParts(data).map((p) => [p.type, p.value]),
  );
}

/** "09/12/2026 08:10" */
export function formatarDataEHora(iso: string): string {
  const p = partes(iso);
  if (!p) return SEM_DATA;
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** "14:10" */
export function formatarHora(iso: string): string {
  const p = partes(iso);
  if (!p) return SEM_DATA;
  return `${p.hour}:${p.minute}`;
}

/** "3 arquivos novos aguardando; o aviso sai por volta das 14:10." */
export function textoDoPendente(pendente: {
  arquivos: number;
  avisoEm: string;
}): string {
  const n = pendente.arquivos;
  const quantos = n === 1 ? "1 arquivo novo" : `${n} arquivos novos`;
  const hora = formatarHora(pendente.avisoEm);
  if (hora === SEM_DATA) return `${quantos} aguardando.`;
  return `${quantos} aguardando; o aviso sai por volta das ${hora}.`;
}
