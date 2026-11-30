// O id de um item do SharePoint (Graph) usa só estes caracteres. Nada de `:`,
// `/`, espaço ou `%`, que virariam caminho ou outro item numa URL do Graph.
const FORMATO = /^[A-Za-z0-9!._-]{1,256}$/;

/** O texto tem o formato de um id de item do Graph? Não diz se o item existe. */
export function itemIdValido(valor: unknown): valor is string {
  // Só pontos ("." e "..") é caminho relativo, não id: nunca vai a uma URL.
  return (
    typeof valor === "string" && FORMATO.test(valor) && !/^\.+$/.test(valor)
  );
}
