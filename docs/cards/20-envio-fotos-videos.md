# Card #20: o associado envia fotos e vídeos pelo portal

O arquivo sai do navegador e vai **direto para o SharePoint**, pela sessão de envio do Graph (`createUploadSession`). Nenhum byte do arquivo passa pelo servidor do portal.

## Como funciona

1. **Iniciar** (`POST /arquivos/lojas/[lojaId]/envios`): o navegador manda `{secao, nome, tamanho, tipo}`. O servidor confere a sessão e a loja, valida nome, tipo e tamanho, acha a pasta da seção (nunca cria), pede a sessão ao Graph com `conflictBehavior: rename` e devolve `{uploadUrl, token, nomeFinal, tamanhoDaParte}`. O navegador nunca manda itemId, caminho nem driveId.
2. **Partes**: o navegador manda o arquivo em partes de 10 MiB (múltiplo de 320 KiB) para a `uploadUrl`, com `Content-Range`, sem `Authorization`. Se a rede cai, consulta `GET uploadUrl` (`nextExpectedRanges`) e retoma sem reenviar o que já chegou.
3. **Concluir** (`.../envios/concluir`): o navegador manda `{token, itemId}`. O servidor confere o token (HMAC, válido até 12 h ou até a sessão do Graph vencer), o associado e a loja, e o item no SharePoint: pasta pai, tamanho, extensão, data de criação e os primeiros bytes (assinatura). O que não confere é recusado; só é apagado se foi o próprio app que criou o item e o nome é o do token. Arquivo criado por outra pessoa nunca é apagado. Registra o arquivo (idempotente) e devolve `{envioId, nome}`.
4. **Fechar** (`.../envios/fechar`): `{envioIds}` (até 50). Um aviso para a equipe com os arquivos do próprio associado ainda não avisados. Repetir não reenvia. Se o aviso falha, responde ok com `avisado: false` e dá para tentar de novo.

Código: servidor em `src/lib/envios/`, navegador em `src/lib/envio-cliente/` (hook `useEnvioAoPortal`), rotas em `src/app/arquivos/lojas/[lojaId]/envios/`, dublês de teste em `src/testes/envios-em-memoria.ts`.

Defesas:

- Confere `Sec-Fetch-Site`/`Origin` (POST de outro site dá 403), corpo de até 16 KB, `Cache-Control: private, no-store`, e logs só com o nome do erro, a loja e a seção (nunca `uploadUrl`, token ou mensagem do Graph).
- **Só se apaga o que o app criou.** O concluir apaga um arquivo recusado apenas se `ItemConferido.criadoPorApp` for verdadeiro **e** o nome for o `nomeFinal` do token ou uma variação de rename (`foto 1.jpg`, `foto (1).jpg`). Qualquer outro caso é recusado sem apagar, com outra mensagem ("recusado" x "recusado e removido"). Isso fecha a PoC do security: o token vale desde o `iat`, e a equipe pode criar arquivos na pasta depois dele; dois concluir com o mesmo token não apagam nada.
- **O token só serve a um item, em qualquer desfecho** (`reivindicarToken`): sucesso, recusa ou apagamento. Repetir o mesmo item continua idempotente.
- Item que não existe, item de outra pasta e item anterior ao token dão a mesma resposta (409): o concluir não vira oráculo dos ids do SharePoint. O `itemId` só aceita `[A-Za-z0-9!._-]{1,256}`.
- O token vale o menor entre 12 h e a validade da sessão do Graph (`expiraEm`).
- `uploadUrl`: o servidor só devolve, e o navegador só usa, endereço `https` com host `*.sharepoint.com` e sem usuário na URL.
- Tetos por associado: 200 inícios, 300 conclusões e 100 fechamentos por hora (chaves `envio:`, `concluir:` e `fechar:`).
- Nomes: além dos caracteres proibidos do SharePoint, saem os invisíveis e os de direção do texto (U+200B-200F, U+202A-202E, U+2066-2069, U+FEFF).
- Tipos: uma fonte só (`src/lib/envios/nome-de-envio.ts`), usada pela tela e pelo servidor. O MIME só barra o claramente de outro tipo (`text/html`, `application/x-msdownload`...); vazio e `application/octet-stream` passam em qualquer extensão da lista. A defesa real é a assinatura dos bytes no concluir.

### Falhas de rede e travamentos

- Cada `PUT` tem prazo (`xhr.timeout`) proporcional ao tamanho, no mínimo 60 s (50 KB/s); `GET` de retomada 15 s. Estourar o prazo conta como queda de rede e entra na nova tentativa.
- O `DELETE` do cancelamento tem prazo de 5 s e **não é esperado**: a tela não trava.
- O `concluir` tenta até 3 vezes em queda de rede, 5xx e 429 (é idempotente). Os outros status são definitivos.
- **Última parte aceita e resposta perdida:** quando o `GET` de retomada responde 404/410 depois de todos os bytes terem sido enviados, o envio não recomeça. O navegador chama o concluir **sem `itemId`**; o servidor procura na pasta do token um item criado pelo app depois do `iat`, com o tamanho do token e nome igual ao `nomeFinal` ou à variação de rename. Se achar exatamente um, registra; se não, recusa com "Não deu para confirmar se o arquivo chegou. Confira na pasta antes de enviar de novo." Limite conhecido: dois envios do mesmo arquivo (mesmo nome e tamanho) deixam a busca ambígua, e o associado vê essa mensagem.
- **Reserva do aviso com validade (lease):** a reserva guarda `avisandoDesde` e vence em 5 minutos (`VALIDADE_DA_RESERVA_MS`, com o relógio injetável). Se a função morre entre reservar e marcar, ou se `liberarReserva` falha (logado só com o nome do erro), o envio volta à fila quando o lease vence. Trade-off: se `marcarAvisados` falha **depois** de o e-mail sair, a reserva não é liberada (liberar duplicaria o e-mail na hora); o erro é registrado e, se alguém fechar de novo depois dos 5 minutos, o aviso pode sair em duplicata. Duplicar um e-mail custa menos do que perder o aviso.
- **Um item, um token:** `reivindicarToken` recusa um `itemId` já ligado a outro `jti` (resposta 409, "Este arquivo já pertence a outro envio"), e a busca sem `itemId` descarta os itens que já são de outro token. Assim, o reenvio do mesmo arquivo em poucos minutos, com o segundo upload sem terminar, não confirma o arquivo do primeiro como se fosse o segundo.
- **Prazo do portal:** o `iniciar` e o `concluir` combinam o sinal da pessoa com `AbortSignal.timeout(30 s)`. Estourar o prazo é falha passageira (status 0, e o `concluir` tenta de novo); cancelar continua sendo `AbortError`.
- **Assinatura HEIC:** a marca depois de `ftyp` separa HEIC (`heic`, `heix`, `hevc`, `hevx`, `heim`, `heis`, `mif1`, `msf1`) de MP4/MOV: um `.mp4` renomeado para `.heic` é recusado, e um HEIC com nome de vídeo também. Para MP4 e MOV não há lista de marcas boas (há marcas demais, como `isom`, `mp42`, `avc1`, `3gp4`, `qt  `): só se recusa a marca de HEIC, para nunca apagar um vídeo legítimo.
- **Aviso à equipe sem perda:** o hook só esquece os ids quando a resposta do fechar é `avisado: true` ou `quantidade: 0`. Com `avisado: false` e arquivos na fila, mantém para o próximo fechar. No servidor, o fechar reserva os ids de forma atômica (`reservarParaAviso`), avisa só os reservados, e devolve a reserva (`liberarReserva`) se o aviso falhar.
- A tela aborta a rodada ao desmontar o `FormularioDeEnvio`. O `useEnvioAoPortal` só deve ser ligado a uma página quando o #10 (sessão) existir: até lá, a página de verdade segue usando a simulação da prévia.

## Bloqueios por critério de aceite

Os cards #3, #4, #5, #9 e #10 não existem; o aviso à equipe do #21 está escrito, mas só sai quando o #9 (e-mail) existir. O envio usa **portas** (`src/lib/envios/portas.ts`) e as fábricas de `dependencias.ts` lançam `DependenciasNaoConfiguradas`: as três rotas respondem **503** até serem ligadas. A variável `ENVIO_SEGREDO` (mínimo 32 caracteres) também precisa estar preenchida.

| Critério                                      | Estado                                                          |
| --------------------------------------------- | --------------------------------------------------------------- |
| Validação de tipo, tamanho, nome e assinatura | Feito e testado                                                 |
| Sessão de envio na pasta da loja do associado | Lógica feita; falta o Graph (#3/#4)                             |
| Nunca sobrescrever (renomeia)                 | Pedido com `rename` feito; falta conferir no Graph real         |
| Só a loja do próprio associado                | Lógica feita; falta a sessão e a permissão (#10/#12)            |
| Registro de cada arquivo                      | Porta feita; falta o armazenamento (#5)                         |
| Aviso único à equipe                          | Feito no #21 (lança se o e-mail falha); falta o e-mail (#9)     |
| Limite de taxa                                | Porta feita; falta o armazenamento compartilhado (junto do #10) |
| Teste de CORS no Graph                        | Pendente: veja o roteiro abaixo                                 |

## Decisões pendentes

- **Pasta de destino (Camila):** hoje `antes` vai para "Fotos antes" e `depois` para "Fotos Depois". A tabela está em `src/lib/envios/secoes.ts`; se a decisão for uma pasta "Enviadas pelo associado", é só trocar ali.
- **Limite de 1 GB** por arquivo (pergunta 5).
- **Parte de 10 MiB** e **concorrência 3** (definida pela tela): valores a confirmar com o teste real.
- **Tetos de rate limit:** 200 inícios por hora por associado. O armazenamento compartilhado entre instâncias vem junto do #10.
- **`ChecagemDeAcesso`:** o #17 tem a sua. Unificar quando o #10 existir.
- **Registro por arquivo ou agregado:** aqui cada arquivo tem um registro; o #21 pensa no lote. Alinhar.
- **"Banco" ou "listas do SharePoint" (#22):** define onde o repositório grava.
- **MIME:** vazio ou `application/octet-stream` é aceito em todas as extensões permitidas; só um tipo claramente de outra coisa (ex.: `text/html`) é recusado. A defesa real é a assinatura dos bytes no concluir.
- **Dois avisos no fechar:** se o mesmo fechar trouxer envios de `antes` e `depois`, vão dois avisos (um por seção). Mais de 50 arquivos viram mais de um aviso.
- **Nome da pasta `antes`/`depois`:** `secoes.ts` tem a tabela única (`PASTA_DA_SECAO` sai dela), mas `loja.ts` ainda tem a sua (`CONHECIDAS`). Unificar fica para depois do merge do #17.
- **Retry do concluir depois de recusa com remoção (LOW-D):** se o concluir recusa e apaga o arquivo e o navegador repete a chamada (por exemplo, a resposta se perdeu), o servidor já não acha o item e mostra "O arquivo não chegou ao destino" em vez de "recusado". O arquivo foi mesmo removido; só a mensagem é menos precisa.
- **Última parte aceita e o GET de retomada também falha (LOW-E):** nesse caso o navegador não consegue provar que a sessão acabou, reenvia a mesma parte, recebe 404 do Graph e recomeça com um novo iniciar. Pode ficar uma cópia renomeada na pasta. É residual: exige duas falhas seguidas.
- **Token assinado, não cifrado:** o navegador consegue ler os ids internos (drive e pasta) dentro dele, mas não alterá-los.

## Pendências e decisões de arquitetura

**(a) Arquivo órfão (decisão do time).** Nada obriga o navegador a chamar o concluir: um cliente malicioso (ou uma aba fechada) pode gravar bytes na pasta da loja pela `uploadUrl` e nunca confirmar. O arquivo fica visível para a equipe sem ter passado pela conferência de tipo e de assinatura. Opções: (1) **quarentena**: a sessão grava numa pasta de entrada e o concluir **move** o arquivo para a pasta final depois de conferir; (2) **varredura de órfãos**: um job periódico que confere ou apaga o que chegou e não foi registrado. Precisa de decisão antes de ligar o Graph de verdade.

**(b) Ordem de merge e alinhamentos.** Ordem: #17 → #20 → #21. Ao mergear: unificar `DependenciasNaoConfiguradas` e `ChecagemDeAcesso` com os do #17 (hoje há uma de cada em `src/lib/envios/portas.ts`); conferir o `vitest.config.mts` do #21 (o alias de `server-only` é o mesmo do #17); decidir entre registro por arquivo (aqui) e agregado por lote (#21).

**(c) Contratos para os outros cards.**

- **#4 (Graph):** `encodeURIComponent` em todo segmento de caminho; preencher `ItemConferido.criadoPorApp` comparando `createdBy.application.id` com o client id do app; validar a `uploadUrl` antes de devolver (o servidor já valida, mas a fábrica não deve confiar); implementar `procurarItemDoEnvio` (itens da pasta criados desde `desde`, com o tamanho dado) e `linkDaPasta` (`webUrl`).
- **#5 (registro):** unique em `jti` **e unique em `itemId`** (`reivindicarToken` é um INSERT que falha na colisão, e devolve `item-ja-usado` se o item já está ligado a outro token); unique em (`driveId`, `itemId`) no registro; `registrar` só repete para o mesmo `associadoId`; fechar atômico com UPDATE condicional devolvendo só as linhas que ele mudou, com **lease**: `WHERE avisado = false AND (avisando_desde IS NULL OR avisando_desde < agora - 5 min)` (`reservarParaAviso`), e `listarNaoAvisados` com o mesmo critério.
- **#10 (login):** limitador de taxa compartilhado entre instâncias (hoje é uma porta sem implementação).
- **#21 (e-mail):** escapar o HTML dos nomes dos arquivos no aviso, e receber `DadosDoAviso` como está em `portas.ts`.

## Roteiro do teste rápido de CORS

Objetivo: confirmar que o navegador consegue dar `PUT`, `GET` e `DELETE` na `uploadUrl` do Graph vindo de outra origem, antes de ligar o resto.

**O que precisa existir**

- Um token delegado com `Files.ReadWrite` (ou `Files.ReadWrite.All`), obtido no **Graph Explorer**.
- Uma pasta de teste no SharePoint.
- Uma página HTML descartável, **fora do repositório**, aberta em `http://localhost` (qualquer origem serve).

**Passos**

1. No Graph Explorer, `POST /drives/{drive-id}/items/{pasta-id}:/teste-cors.jpg:/createUploadSession` com corpo `{"item": {"@microsoft.graph.conflictBehavior": "rename"}}`. Copie a `uploadUrl` (não commite, não cole em chat).
2. Na página descartável, escolha um arquivo de uns 700 KB e envie, com `XMLHttpRequest`, uma parte de 327680 bytes: `PUT uploadUrl` com `Content-Range: bytes 0-327679/<total>`. Depois a parte final.
3. Repita com `GET uploadUrl` no meio, e com `DELETE uploadUrl` numa sessão nova.

**O que verificar**

- O `PUT`, o `GET` e o `DELETE` não são bloqueados por CORS (aba Rede do navegador, sem erro de preflight).
- Sem cabeçalho `Authorization` (a `uploadUrl` já autoriza).
- O `PUT` parcial responde 202 com `nextExpectedRanges`; o último responde 200/201 com o `driveItem` (campo `id`).
- Enviar o mesmo nome duas vezes gera dois itens ("teste-cors 1.jpg").
- `DELETE` na sessão responde 204.
- O `driveItem` final traz `parentReference.id`, `size` e `createdDateTime`, que o servidor usa no concluir.
- A resposta final traz `createdBy.application.id` (o app que criou), que vira `criadoPorApp`.
- O SharePoint **impõe o `fileSize` da sessão**: mandar mais ou menos bytes do que o combinado deve falhar.
- A `uploadUrl` é sempre `https://*.sharepoint.com/...` (o portal recusa qualquer outra).
- Um `GET` na sessão depois de concluída responde 404 (o desenho da última parte depende disso).

Se o CORS bloquear, o desenho precisa mudar (envio passando pelo servidor): avise antes de ligar o #3 e o #4.
