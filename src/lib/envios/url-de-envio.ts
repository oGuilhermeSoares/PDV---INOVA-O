// A `uploadUrl` do Graph já leva a autorização no próprio endereço. Por isso o
// servidor só a repassa, e o navegador só a usa, se for https do SharePoint:
// um endereço trocado levaria os bytes do associado para outro lugar.

export function uploadUrlValida(valor: string): boolean {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.hostname.endsWith(".sharepoint.com") &&
    url.username === "" &&
    url.password === ""
  );
}
