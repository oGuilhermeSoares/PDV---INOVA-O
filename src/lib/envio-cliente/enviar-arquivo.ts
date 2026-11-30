import type { Destino, EnviarArquivo } from "@/lib/envio";
import {
  ErroDoPortal,
  type ClienteDoPortal,
} from "@/lib/envio-cliente/cliente-do-portal";
import {
  ErroDeEnvio,
  ErroDeRede,
  SessaoExpirada,
  enviarEmPartes as enviarEmPartesPadrao,
} from "@/lib/envio-cliente/enviar-em-partes";

// O envio de um arquivo, do começo ao fim, e a conta dos envios que esperam o
// aviso à equipe. Sem React: o hook `useEnvioAoPortal` só guarda uma instância.

export type DependenciasDoEnvioCliente = {
  cliente: ClienteDoPortal;
  enviarEmPartes?: typeof enviarEmPartesPadrao;
};

type Opcoes = Parameters<EnviarArquivo>[2];

/** O fechar aceita até 50 ids por chamada. */
const IDS_POR_FECHAR = 50;
/** Até o portal confirmar o arquivo, a barra não chega ao fim. */
const TETO_ANTES_DE_CONCLUIR = 0.99;

/**
 * Pede a sessão ao portal, manda as partes e pede a conferência. Se a sessão
 * expira no meio, recomeça uma vez com um novo "iniciar". Devolve o `envioId`.
 */
export async function enviarArquivoAoPortal(
  arquivo: File,
  destino: Destino,
  { aoProgredir, sinal }: Opcoes,
  deps: DependenciasDoEnvioCliente,
): Promise<string> {
  const enviarEmPartes = deps.enviarEmPartes ?? enviarEmPartesPadrao;
  const pedido = {
    secao: destino.momento,
    nome: arquivo.name,
    tamanho: arquivo.size,
    tipo: arquivo.type,
  };

  let maior = 0;
  const progredir = (fracao: number) => {
    const f = Math.min(fracao, TETO_ANTES_DE_CONCLUIR);
    if (f > maior) {
      maior = f;
      aoProgredir(f);
    }
  };

  for (let recomecos = 0; ; recomecos++) {
    const sessao = await deps.cliente.iniciar(destino.lojaId, pedido, sinal);
    try {
      const { itemId } = await enviarEmPartes({
        uploadUrl: sessao.uploadUrl,
        arquivo,
        tamanhoDaParte: sessao.tamanhoDaParte,
        aoProgredir: progredir,
        sinal,
      });
      const { envioId } = await deps.cliente.concluir(
        destino.lojaId,
        // Sem `itemId`, a resposta da última parte se perdeu: o portal procura.
        { token: sessao.token, ...(itemId ? { itemId } : {}) },
        sinal,
      );
      aoProgredir(1);
      return envioId;
    } catch (erro) {
      if (erro instanceof SessaoExpirada && recomecos === 0) continue;
      throw erro;
    }
  }
}

/** Só o nome do erro vai ao log: nunca mensagem, URL nem token. */
function nomeDoErro(erro: unknown): string {
  return erro instanceof Error ? erro.name : typeof erro;
}

/** A frase em português para o associado; nunca traz URL, token nem texto do Graph. */
function mensagemParaAPessoa(erro: unknown): string {
  if (erro instanceof ErroDoPortal) return erro.message;
  if (erro instanceof SessaoExpirada) {
    return "O envio expirou. Tente de novo.";
  }
  if (erro instanceof ErroDeRede || erro instanceof ErroDeEnvio) {
    return "Não foi enviado. A conexão caiu no meio do envio.";
  }
  return "Não foi possível enviar agora. Tente de novo.";
}

/**
 * `enviar` e `fechar`, com os `envioId` guardados por loja até o aviso. O
 * `fechar` nunca lança: a falha fica registrada e os ids esperam o próximo.
 */
export function criarEnvioAoPortal(deps: DependenciasDoEnvioCliente): {
  enviar: EnviarArquivo;
  fechar: (destino: Destino) => Promise<void>;
} {
  const pendentes = new Map<string, string[]>();

  const enviar: EnviarArquivo = async (arquivo, destino, opcoes) => {
    let envioId: string;
    try {
      envioId = await enviarArquivoAoPortal(arquivo, destino, opcoes, deps);
    } catch (erro) {
      // Cancelamento sobe como está; o resto vira um `Error` simples, cuja
      // mensagem a tela mostra ao associado.
      if (opcoes.sinal.aborted) throw erro;
      throw new Error(mensagemParaAPessoa(erro));
    }
    pendentes.set(destino.lojaId, [
      ...(pendentes.get(destino.lojaId) ?? []),
      envioId,
    ]);
  };

  const fechar = async (destino: Destino): Promise<void> => {
    const ids = [...(pendentes.get(destino.lojaId) ?? [])];
    for (let i = 0; i < ids.length; i += IDS_POR_FECHAR) {
      const bloco = ids.slice(i, i + IDS_POR_FECHAR);
      try {
        const r = await deps.cliente.fechar(destino.lojaId, bloco);
        // O aviso não saiu (avisado:false com arquivos na fila): os ids ficam
        // para o próximo fechar, que tenta de novo.
        if (!r.avisado && r.quantidade > 0) return;
      } catch (erro) {
        console.warn(
          "[envio] não foi possível fechar o lote:",
          nomeDoErro(erro),
        );
        return;
      }
      // Tira só os que foram: o que chegou enquanto isso fica para depois.
      const resto = (pendentes.get(destino.lojaId) ?? []).filter(
        (id) => !bloco.includes(id),
      );
      if (resto.length > 0) pendentes.set(destino.lojaId, resto);
      else pendentes.delete(destino.lojaId);
    }
  };

  return { enviar, fechar };
}
