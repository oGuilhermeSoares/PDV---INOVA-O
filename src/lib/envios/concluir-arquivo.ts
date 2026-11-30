import "server-only";

import { TAMANHO_MAXIMO } from "@/lib/envios/limites";
import {
  assinaturaConfere,
  extensaoDe,
  nomeDeEnvioConfere,
} from "@/lib/envios/nome-de-envio";
import type { DependenciasDoEnvio, ItemConferido } from "@/lib/envios/portas";
import { verificarToken } from "@/lib/envios/token";

// Fecha o envio de um arquivo: o navegador diz que terminou e qual item o
// Graph criou (ou, se a resposta da última parte se perdeu, não diz, e o
// servidor procura). O servidor não acredita: confere o token e o item no
// SharePoint. O que o app criou e não confere é apagado; o que NÃO foi o app
// que criou nunca é apagado, mesmo que não confira.

/** Relógios do Graph e do portal podem divergir um pouco. */
const FOLGA_DO_RELOGIO_SEGUNDOS = 5 * 60;
/** Bytes lidos para a assinatura: o MOV e o HEIC precisam de 12. */
const BYTES_DA_ASSINATURA = 16;

/** O teto de conclusões por associado: um envio de 200 arquivos, com retentativas. */
export const CONCLUIR_POR_HORA = 300;
const JANELA_DO_LIMITE_MS = 60 * 60 * 1000;

export type EntradaDoConcluir = { token: string; itemId?: string };

export type ResultadoDoConcluir =
  | { tipo: "ok"; envioId: string; nome: string }
  | { tipo: "sem-sessao" }
  | { tipo: "nao-encontrado" }
  | { tipo: "limite"; tentarDeNovoEmMs: number }
  | { tipo: "token-invalido" }
  | { tipo: "token-expirado" }
  | { tipo: "item-nao-encontrado" }
  | { tipo: "item-usado" }
  | { tipo: "nao-confirmado"; mensagem: string }
  | { tipo: "arquivo-recusado"; mensagem: string; removido: boolean };

export const MENSAGEM_NAO_CONFIRMADO =
  "Não deu para confirmar se o arquivo chegou. Confira na pasta antes de enviar de novo.";

const RECUSADO_E_REMOVIDO: ResultadoDoConcluir = {
  tipo: "arquivo-recusado",
  mensagem:
    "O arquivo enviado não confere com o que foi pedido e foi removido.",
  removido: true,
};
const RECUSADO_SEM_REMOVER: ResultadoDoConcluir = {
  tipo: "arquivo-recusado",
  mensagem:
    "O arquivo enviado não confere com o que foi pedido. Avise a equipe de PDV.",
  removido: false,
};

export async function concluirArquivo(
  deps: DependenciasDoEnvio,
  req: Request,
  lojaId: string,
  entrada: EntradaDoConcluir,
): Promise<ResultadoDoConcluir> {
  const loja = await deps.checagem.lojaDoUsuario(req, lojaId);
  if (loja === "sem-sessao") return { tipo: "sem-sessao" };
  if (loja === null) return { tipo: "nao-encontrado" };

  const limite = await deps.limitador.tentar(
    `concluir:${loja.associadoId}`,
    CONCLUIR_POR_HORA,
    JANELA_DO_LIMITE_MS,
  );
  if (!limite.ok) {
    return { tipo: "limite", tentarDeNovoEmMs: limite.tentarDeNovoEmMs };
  }

  const agora = (deps.agora ?? (() => new Date()))();
  const token = verificarToken(entrada.token, deps.segredo, agora);
  if (!token.ok) {
    return {
      tipo: token.motivo === "expirado" ? "token-expirado" : "token-invalido",
    };
  }
  const t = token.payload;
  // Um token só vale para quem o pediu e para a loja da rota.
  if (t.associadoId !== loja.associadoId || t.lojaId !== loja.id) {
    return { tipo: "token-invalido" };
  }

  const desde = new Date((t.iat - FOLGA_DO_RELOGIO_SEGUNDOS) * 1000);
  // O que pode ser deste envio: está na pasta do token e nasceu depois dele.
  const ehDaPastaDesdeOToken = (item: ItemConferido) => {
    const criadoEm = Date.parse(item.criadoEm);
    return (
      item.pastaPaiId === t.pastaItemId &&
      Number.isFinite(criadoEm) &&
      criadoEm >= desde.getTime()
    );
  };

  let item: ItemConferido | null;
  if (entrada.itemId) {
    item = await deps.armazenamento.conferirItem(t.driveId, entrada.itemId);
  } else {
    // A resposta da última parte se perdeu: acha o único item do app com o
    // tamanho e o nome do token. Na dúvida, não adivinha.
    const achados = (
      await deps.armazenamento.procurarItemDoEnvio(t.driveId, t.pastaItemId, {
        nome: t.nomeFinal,
        tamanho: t.tamanho,
        desde,
      })
    ).filter(
      (i) =>
        i.criadoPorApp &&
        i.tamanho === t.tamanho &&
        nomeDeEnvioConfere(t.nomeFinal, i.nome),
    );
    // O que já pertence a outro envio não é candidato: sem isso, um segundo
    // upload que não terminou "achava" o arquivo do primeiro.
    const deOutro = new Set(
      await deps.repositorio.itensDeOutroToken(
        t.jti,
        achados.map((i) => i.id),
      ),
    );
    const candidatos = achados.filter((i) => !deOutro.has(i.id));
    if (candidatos.length !== 1) {
      return { tipo: "nao-confirmado", mensagem: MENSAGEM_NAO_CONFIRMADO };
    }
    item = candidatos[0];
  }

  // Item que não existe e item que não é desta pasta ou deste momento dão a
  // mesma resposta: não vira oráculo dos ids do SharePoint. Nada é apagado.
  if (!item || !ehDaPastaDesdeOToken(item)) {
    return { tipo: "item-nao-encontrado" };
  }

  // A partir daqui o token está gasto, seja qual for o desfecho: nunca serve
  // para um segundo item.
  const uso = await deps.repositorio.reivindicarToken(t.jti, item.id);
  if (uso === "usado-por-outro") return { tipo: "token-invalido" };
  // O arquivo é de outro envio: não é nosso para aceitar nem para apagar.
  if (uso === "item-ja-usado") return { tipo: "item-usado" };

  // Só o que o app criou, com o nome que o token pediu, é "nosso".
  const ehNosso =
    item.criadoPorApp && nomeDeEnvioConfere(t.nomeFinal, item.nome);
  const confere =
    ehNosso &&
    item.tamanho === t.tamanho &&
    item.tamanho <= TAMANHO_MAXIMO &&
    extensaoDe(item.nome) === t.ext &&
    assinaturaConfere(
      t.ext,
      await deps.armazenamento.lerInicio(
        t.driveId,
        item.id,
        BYTES_DA_ASSINATURA,
      ),
    );

  if (!confere) {
    if (!ehNosso) return RECUSADO_SEM_REMOVER;
    try {
      await deps.armazenamento.apagarItem(t.driveId, item.id);
    } catch (erro) {
      // Só o nome do erro: a mensagem do Graph pode trazer URL ou token.
      console.error(
        "[envio] não foi possível apagar o arquivo recusado:",
        erro instanceof Error ? erro.name : typeof erro,
        { lojaId: loja.id, secao: t.secao },
      );
      return RECUSADO_SEM_REMOVER;
    }
    return RECUSADO_E_REMOVIDO;
  }

  const registro = await deps.repositorio.registrar({
    associadoId: loja.associadoId,
    lojaId: loja.id,
    secao: t.secao,
    driveId: t.driveId,
    pastaItemId: t.pastaItemId,
    itemId: item.id,
    nome: item.nome,
    tamanhoBytes: item.tamanho,
    jti: t.jti,
    enviadoEm: agora,
  });
  if (registro.tipo === "conflito") return { tipo: "token-invalido" };
  return { tipo: "ok", envioId: registro.envioId, nome: item.nome };
}
