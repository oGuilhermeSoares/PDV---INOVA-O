import type { UltimoAcessoFormatado } from "@/lib/registro-de-acessos/ultimo-acesso";

/**
 * A célula "Último acesso" da lista de associados no admin (card #16): a data
 * e, embaixo, o tempo relativo; ou "Nunca acessou". `valor` vem de
 * `carregarUltimosAcessos`; sem ele (leitura indisponível), mostra um traço, em
 * vez de dizer que nunca acessou.
 */
export function UltimoAcesso({
  valor,
}: {
  valor: UltimoAcessoFormatado | undefined;
}) {
  if (!valor) {
    return (
      <span className="text-gray-600">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Último acesso indisponível</span>
      </span>
    );
  }
  if (valor.nunca || valor.iso === null) {
    return <span className="text-gray-600">{valor.texto}</span>;
  }
  return (
    <>
      <time dateTime={valor.iso} className="text-gray-900 tabular-nums">
        {valor.texto}
      </time>
      {valor.relativo && (
        <span className="text-apoio block text-gray-600">{valor.relativo}</span>
      )}
    </>
  );
}
