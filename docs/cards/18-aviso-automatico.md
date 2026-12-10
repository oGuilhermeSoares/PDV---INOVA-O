# Card #18: aviso automático de arquivo novo (PR A, o núcleo)

> Card: [#18](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/18) · Depende de: #4 (Graph), #5/#22 (listas), #7 (tela do associado), #9/#21 (e-mail) e #12 (acesso protegido)

Quando a equipe sobe arquivo novo na pasta da loja, o portal junta tudo num **único aviso** por associado, que sai depois de um tempo sem novidade. A equipe liga e desliga o aviso por associado.

Este PR é o **núcleo, sem e-mail**: a lógica, as portas, os dublês de teste, a rota de cron, o interruptor da tela do associado e a documentação. Os modelos de e-mail ficam para o PR B (depois do merge do #21), e as ligações reais com o Graph, as listas e o login ficam nos cards dos quais este depende. **O card não fecha com este PR** (`Refs #18`): só fecha com a ligação real.

## O que já está pronto

| Peça                 | Arquivo                                                                                                                                                                                                             | O que faz                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portas               | [`src/lib/aviso-automatico/portas.ts`](../../src/lib/aviso-automatico/portas.ts)                                                                                                                                    | Os contratos com o Graph (#4), as listas (#5/#22), o e-mail (#9/#21), o acesso (#12) e o histórico de avisos (#14). Inclui `DependenciasNaoConfiguradas` e `ResyncNecessario` |
| Regra do lote        | [`src/lib/aviso-automatico/lote.ts`](../../src/lib/aviso-automatico/lote.ts)                                                                                                                                        | `decidirFechamento` (silêncio ou espera máxima) e `quandoSai` (a próxima execução do cron)                                                                                    |
| O que é arquivo novo | [`src/lib/aviso-automatico/arquivo-novo.ts`](../../src/lib/aviso-automatico/arquivo-novo.ts)                                                                                                                        | `classificarMudanca` (`novo`, `apagado`, `renomeado`, `ignorar`), `ehArquivoDeSistema` e `ehPastaInterna`                                                                     |
| Detecção             | [`src/lib/aviso-automatico/detectar.ts`](../../src/lib/aviso-automatico/detectar.ts)                                                                                                                                | Lê o delta de cada drive, acha a loja pelas pastas-pai, põe os novos no lote e só então avança o cursor (compare-and-set). Trata `ResyncNecessario`                           |
| Envio dos lotes      | [`src/lib/aviso-automatico/enviar-lotes.ts`](../../src/lib/aviso-automatico/enviar-lotes.ts)                                                                                                                        | Reserva o lote, confere preferência, associado e visibilidade, envia, marca e registra. Nova tentativa com espera, e lote `incerto` quando não dá para saber se o e-mail saiu |
| Uma execução do cron | [`src/lib/aviso-automatico/verificar-novidades.ts`](../../src/lib/aviso-automatico/verificar-novidades.ts)                                                                                                          | Detecta e depois envia, com um prazo de 45 s. Devolve só contagens                                                                                                            |
| Rota de cron         | [`src/lib/aviso-automatico/rota-de-verificacao.ts`](../../src/lib/aviso-automatico/rota-de-verificacao.ts) e [`src/app/api/cron/verificar-novidades/route.ts`](../../src/app/api/cron/verificar-novidades/route.ts) | `GET`, protegida por `CRON_SECRET`, `maxDuration = 60`                                                                                                                        |
| Autorização do cron  | [`src/lib/cron/autorizar-cron.ts`](../../src/lib/cron/autorizar-cron.ts)                                                                                                                                            | `segredoConfere` e `tokenDoCabecalho`, **cópia byte a byte** do `rota-de-limpeza.ts` do #16 (unificar depois do merge)                                                        |
| Dependências         | [`src/lib/aviso-automatico/dependencias.ts`](../../src/lib/aviso-automatico/dependencias.ts)                                                                                                                        | Fábricas que lançam `DependenciasNaoConfiguradas` até os outros cards, e `lerConfiguracaoDoAviso`                                                                             |
| Interruptor (lógica) | [`src/lib/aviso-automatico/preferencia.ts`](../../src/lib/aviso-automatico/preferencia.ts) e [`src/app/admin/aviso-automatico/acoes.ts`](../../src/app/admin/aviso-automatico/acoes.ts)                             | `criarAcaoDeInterruptor` (401, 503, 400, 500) e a server action `alterarAvisoAutomatico`                                                                                      |
| Interruptor (tela)   | [`src/components/aviso-automatico/InterruptorDoAviso.tsx`](../../src/components/aviso-automatico/InterruptorDoAviso.tsx)                                                                                            | `button` com `role="switch"`. Guia em [InterruptorDoAviso](../design-system/componentes/InterruptorDoAviso.md)                                                                |
| Dublês de teste      | [`src/testes/aviso-automatico-em-memoria.ts`](../../src/testes/aviso-automatico-em-memoria.ts)                                                                                                                      | Detector roteirizável, repositório com CAS e reserva (lease) de verdade, preferências, associados, pastas, visibilidade, enviador que falha e relógio                         |
| Suíte de contrato    | [`src/testes/contrato-do-repositorio-de-avisos.ts`](../../src/testes/contrato-do-repositorio-de-avisos.ts)                                                                                                          | `testarContratoDoRepositorio(criar)`: o que o repositório real (#5/#22) precisa cumprir (CAS, lease por lote, transições condicionais, unicidade)                             |
| Regra de `Interno`   | [`src/lib/acesso-a-arquivos/interno.ts`](../../src/lib/acesso-a-arquivos/interno.ts)                                                                                                                                | Cópia byte a byte do #11/#12, no mesmo caminho, para o merge resolver sozinho                                                                                                 |
| Prévia               | `/previa/aviso-automatico-ligado` e variações                                                                                                                                                                       | O interruptor em cinco estados: ligado, desligado, com pendente, erro e indisponível. Só em desenvolvimento                                                                   |

## Como funciona

1. **Cron a cada 15 minutos** (`*/15 * * * *`) chama `GET /api/cron/verificar-novidades` com `Authorization: Bearer <CRON_SECRET>`. Sem webhook. Cada execução tem 45 s, em duas fases: primeiro o **envio** dos lotes vencidos (até 15 s), depois a **detecção** (o resto). Assim uma leitura lenta do Graph nunca deixa um lote vencido sem sair. Com mais de um drive, o prazo da detecção é dividido entre eles, e cada drive faz no máximo 10 chamadas por execução.
2. **Um cursor por drive.** O cursor é o link do delta do Graph (opaco; nunca vai para log nem para a tela) mais a hora em que foi gravado. Na **primeira execução** o portal só pega o "agora" do drive (`token=latest`) e não avisa de nada que já existia.
3. **O que conta como arquivo novo.** Só o arquivo **criado** (`createdDateTime` depois do último delta, com 10 minutos de margem para o relógio). Não avisam: arquivo editado, arquivo renomeado fora do lote, arquivo movido para dentro da pasta (o `createdDateTime` é antigo), pasta, arquivo de sistema (`~$*`, `.~lock.*`, `Thumbs.db`, `desktop.ini`, `.DS_Store`, `._*`, `*.tmp`), arquivo enviado pelo associado (`criadoPorApp`, #20) e qualquer coisa dentro de `Interno`, em qualquer nível. Subpasta da loja conta. Arquivo apagado ou movido para fora (ou para `Interno`) sai do lote; arquivo renomeado dentro do lote troca o nome.
4. **Lote.** Um lote aberto por associado, com as lojas dele juntas no mesmo e-mail. `ultimoEm` é a hora em que o **cron viu** o último arquivo. O arquivo que já entrou num lote não entra de novo (idempotente por drive e item).
5. **Fechamento.** O lote fecha no que vier primeiro: **60 minutos de silêncio** desde o último arquivo ou **8 horas de espera máxima** desde o primeiro. Estar exatamente no limite fecha. Como o cron roda de 15 em 15 minutos, o aviso sai na execução seguinte ao limite (`quandoSai`). Sem janela de horário (veja "Ideias futuras").
6. **Cursor só depois de gravar.** O cursor avança **depois** que o lote foi gravado. Se a execução cair no meio, a próxima lê a mesma página e a idempotência evita duplicar. Se a outra execução avançou antes (CAS perdido), esta para sem erro, e só quem ganhou conta os `novos`. Página incompleta guarda o `proximoLink` e a mesma data, para a próxima execução continuar; se o prazo acabar no meio de uma página, o cursor nem avança. **O link do cursor é validado** antes de ser usado e antes de ser guardado: precisa ser `https://graph.microsoft.com/v1.0/drives/{driveId}/...`, sem usuário, senha nem porta. Link fora disso (um cursor adulterado no armazenamento poderia mandar o token do Graph para outro host) nunca é usado: o portal registra `aviso-automatico-cursor-invalido` (sem o link) e enumera o drive de novo, como no resync.
7. **Link expirado (HTTP 410).** O detector lança `ResyncNecessario`; o portal enumera o drive todo e filtra por `criadoEm` maior ou igual à hora do último delta menos a margem.
8. **No fechamento** o portal relê: a preferência do associado (desligado vira lote descartado), se o associado continua ativo, e se **cada arquivo ainda é visível** para ele (`Visibilidade`, regra do #12). Nenhum visível descarta o lote como `sem-arquivos`.
9. **Destino.** `AVISO_AUTOMATICO_DESTINO`: `equipe` (o padrão) manda o aviso para a equipe, com o link para `/admin/associados/{id}`, e serve para a equipe validar o texto e os horários; `associado` manda ao associado (associado inativo ou sem e-mail descarta o lote); `desligado` desliga tudo, e a rota responde `200 {"ativo":false}` sem ler o drive.
10. **Nova tentativa.** Falhou o envio, o lote volta a "aberto" com espera de **15, 30, 60 e 60 minutos**; a **5ª falha** encerra o lote como `falhou`. Sucesso depois de falhas manda um e-mail só.
11. **At-most-once e `incerto`.** Quem reserva o lote (escrita condicional, reserva de 10 minutos guardada **por lote**) é quem envia, então duas execuções ao mesmo tempo mandam um e-mail só. O lote passa por **`reservado`** (ninguém chamou o enviador ainda) e só vira **`enviando`** logo antes da chamada. Reserva vencida em `reservado` volta a `aberto` sem contar falha (nenhum e-mail saiu). `enviando` vencido, o enviador lançar **`EnvioIncerto`** (tempo esgotado depois de aceito, resposta perdida) ou o portal não conseguir marcar `enviado` (3 tentativas) levam o lote a **`incerto`**, que **não é reenviado**: a equipe confirma. Qualquer outro erro do enviador significa "não saiu, com certeza" e segue a regra de nova tentativa. As marcações são condicionais ao estado esperado: se a reserva venceu e outra execução marcou `incerto`, a falha tardia da primeira não desfaz isso. Duplicar e-mail custa mais confiança do que perder um aviso que a equipe pode conferir.
12. **Resposta e log** só levam contagens (`novos`, `lotesEnviados`, `lotesDescartados`, `lotesIncertos`, `falhas`) e o nome do erro. Nunca nome de arquivo, e-mail inteiro, link do delta ou token.

## Variáveis de ambiente

| Variável                                 | Para que serve                                                | Padrão   |
| ---------------------------------------- | ------------------------------------------------------------- | -------- |
| `AVISO_AUTOMATICO_DESTINO`               | `associado`, `equipe` ou `desligado`                          | `equipe` |
| `AVISO_AUTOMATICO_SILENCIO_MINUTOS`      | Minutos sem arquivo novo antes de avisar. Inteiro de 5 a 1440 | 60       |
| `AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS` | Espera máxima desde o primeiro arquivo. Inteiro de 60 a 2880  | 480      |
| `CRON_SECRET`                            | Segredo das rotas de cron. 32 caracteres ou mais, sem espaço  | nenhum   |

Todas são opcionais no schema (`src/lib/env-schema.ts` e `.env.example`). Os minutos só aceitam inteiro decimal (`"1e3"` e `"0x3C"` são recusados). Sem `CRON_SECRET`, a rota responde 503. Espera máxima menor que o silêncio deixa a rota em 503 (a regra seria torta). O trecho de `CRON_SECRET` é idêntico ao do #16 (schema, `.env.example` e teste), mas **o merge VAI dar conflito** em `env-schema.ts`, `.env.example` e `env-schema.test.ts`, porque os dois PRs acrescentam no fim dos três arquivos: resolva **mantendo os dois blocos** e um só `CRON_SECRET`. `REGISTRO_ACESSOS_MESES` não é deste card.

## Ligar e desligar por associado

O padrão é **ligado**: sem registro de preferência, o associado recebe o aviso. A equipe desliga na tela do associado, com o `InterruptorDoAviso`, que grava quem alterou e quando. Desligar com lote aberto **descarta o lote no fechamento**. Religar só vale para arquivos que chegarem depois: o que chegou com o aviso desligado não volta.

Como encaixar na tela do #7 (este PR não toca nela):

```tsx
import { InterruptorDoAviso } from "@/components/aviso-automatico/InterruptorDoAviso";
import { alterarAvisoAutomatico } from "@/app/admin/aviso-automatico/acoes";

<InterruptorDoAviso
  associadoId={associado.id}
  ligado={preferencia?.ligado ?? true}
  alteradoEm={preferencia?.alteradoEm.toISOString() ?? null}
  alteradoPor={nomeDeQuemAlterou}
  pendente={pendente} // { arquivos, avisoEm } a partir de loteAbertoDe e quandoSai
  ultimoAviso={ultimoAviso}
  acao={alterarAvisoAutomatico}
/>;
```

`pendente` vem de `loteAbertoDe(associadoId)` (porta opcional) e da `decidirFechamento`, com `quandoSai(fechaEm)` como `avisoEm`. A server action responde 401 sem sessão, 503 enquanto o #5/#6 não existem (a tela mostra o erro) e nunca grava com entrada inválida.

## Modelo de dados sugerido (para o #5/#22)

Listas do SharePoint, escritas pelo #22 com **escrita condicional por eTag** (é o que dá o compare-and-set e a reserva):

| Lista                | Campos                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `PreferenciaDeAviso` | `associadoId`, `ligado`, `alteradoEm`, `alteradoPor`                                                                           |
| `CursorDeNovidades`  | `driveId`, `link`, `atualizadoEm` (CAS pelo `link` esperado)                                                                   |
| `LoteDeAviso`        | `id`, `associadoId`, `estado`, `primeiroEm`, `ultimoEm`, `tentativas`, `proximaTentativaEm`, `reservadoEm`, `motivoDoDescarte` |
| `ArquivoDoLote`      | `loteId`, `driveId`, `itemId`, `lojaId`, `nome`, `criadoEm` (único por `driveId` + `itemId`, em qualquer lote)                 |

Estados do lote: `aberto` (com `proximaTentativaEm` preenchida = esperando nova tentativa), `reservado`, `enviando`, `enviado`, `falhou`, `descartado` e `incerto`. `reservarParaEnvio` só reserva lote `aberto` **e ainda vencido**, não conta tentativa e guarda `reservadoAte` no lote; `marcarEnviando` soma 1 em `tentativas`. As marcações (`marcarEnviando`, `marcarEnviado`, `devolverComFalha`, `marcarIncerto`, `liberarReserva`, `marcarDescartado`) são condicionais ao estado esperado e devolvem `boolean`. `removerDoLote` que esvazia o lote o descarta (`sem-arquivos`). **O #5/#22 deve rodar `testarContratoDoRepositorio`** (`src/testes/contrato-do-repositorio-de-avisos.ts`) contra a implementação real; o dublê em memória já roda (`src/testes/aviso-automatico-em-memoria.test.ts`). `itensEmLotesAbertos` faz uma consulta por página para a detecção só mexer no que está em lote.

## Contratos com os outros cards

- **#4 (Graph):** `DetectorDeMudancas.buscarMudancas(driveId, link, { iniciar, maxPaginas })`. `iniciar` pega o link de agora (`token=latest`); `link: null` sem `iniciar` enumera o drive. Respeitar 429 e `Retry-After`; HTTP 410 vira `ResyncNecessario`; o link é opaco e fica só no servidor. **O adaptador DEVE recusar link fora de `https://graph.microsoft.com/v1.0/drives/{driveId}/`, nunca mandar o `Authorization` do Graph para outro host e descartar `remoteItem` e itens de outro drive.** `Visibilidade.ancestraisDe` devolve a cadeia do item até a raiz, **começando nele**.
- **#5/#22 (listas):** `RepositorioDeAvisos`, `PreferenciasDeAviso` e `PastasDasLojas`, com o modelo acima.
- **#7 (admin):** `LeitorDeAssociados.paraAviso` (nome, ativo, e-mails, lojas) e o encaixe do interruptor.
- **#9/#21 (e-mail, PR B):** `EnviadorDeAvisos.avisarAssociado` e `avisarEquipe`, com os modelos sobre `src/lib/email`. **Lançam** quando o e-mail falha. O PR B depende do merge do #21.
- **#12 (acesso):** `Visibilidade.associadoVeOItem` com `conferirAcessoAoItem` e **sessão fixa** do associado do lote.
- **#14 (avisar associado):** `AvisoEnviado` com `origem: manual | automatico` e chave `lote:{id}` (`RegistroDeAvisosEnviados.registrarAutomatico`).
- **#6 (login):** `LeitorDeSessaoDoAdmin.ler()` devolve `{ adminId, nome }` e `null` para sem sessão **e para sessão de associado**. O `nome` (de exibição) é o que vai para `alteradoPor` e aparece na tela, não o id.
- **#9/#21 (PR B):** o enviador lança `EnvioIncerto` quando o e-mail pode ter saído (tempo esgotado, resposta perdida) e qualquer outro erro quando não saiu com certeza. O modelo de e-mail **sempre escapa HTML** (o nome do arquivo já chega sem controles e marcas de direção do Unicode, cortado em 120 caracteres).
- **#13 (publicar):** o cron só roda em produção. O `vercel.json` **não é criado aqui**: quem for mergeado primeiro (ou o #13) cria com os **dois** crons, o do #16 (diário, `/api/cron/limpar-acessos`) e o do #18 (`*/15 * * * *`, `/api/cron/verificar-novidades`). `/api/cron/*` precisa ficar **fora de qualquer proxy de login** (`src/proxy.ts`).

## Decisões fechadas pelo Rodrigo

1. Mecanismo: delta periódico por cron (`*/15 * * * *`), um cursor por drive. Sem webhook.
2. Destino inicial: a equipe (`equipe`), com link para `/admin/associados/{id}`. A troca para `associado` é por variável de ambiente, depois que a equipe validar.
3. Padrão por associado: ligado. A equipe desliga.
4. Tempos: 60 minutos de silêncio e 8 horas de espera máxima, configuráveis. Sem janela de horário.
5. E-mail incerto (caiu depois de enviar e antes de marcar): não reenvia. O lote vira `incerto` e a equipe confirma.

## Decisões a confirmar pelo Rodrigo

- Só o arquivo **criado** conta; subpastas contam; `Interno` (qualquer nível), arquivos de sistema e arquivos enviados pelo associado (#20) não.
- Um lote e um e-mail por associado, com as lojas dele juntas.
- Contrato com o #14: `origem: manual | automatico` e chave `lote:{id}`.
- Associado inativo descarta o lote também no destino `equipe`.
- **Religar vale pela data:** arquivo criado enquanto o aviso estava desligado não entra depois que a equipe religa (compara `criadoEm` com o `alteradoEm` da preferência ligada).
- Loja que o associado não tem mais cai no nome genérico "Loja" no aviso.
- A regra de `Interno` é a do #12 (`acesso-a-arquivos/interno.ts`, copiada byte a byte): `Interno.`, `_Interno`, `Inter\u200Bno` e `Ｉｎｔｅｒｎｏ` também escondem, e a pasta ligada que se chama `Interno` também.
- Lote que fica sem arquivos (apagados ou movidos) é descartado na hora; o próximo arquivo abre lote novo, com `primeiroEm` novo.
- `vercel.json` não é criado neste PR (veja acima).
- Espera máxima menor que o silêncio deixa a rota em 503, em vez de corrigir sozinha.

## O que falta

| Item                                                                         | Depende de |
| ---------------------------------------------------------------------------- | ---------- |
| `DetectorDeMudancas` real (delta por drive, 429, 410) e a cadeia de pastas   | #4         |
| Listas: cursor, lote, arquivos do lote, preferência, pastas das lojas        | #5/#22     |
| `LeitorDeAssociados` e o interruptor na tela do associado                    | #6 e #7    |
| Modelos de e-mail (associado e equipe) e o `EnviadorDeAvisos` real: **PR B** | #9 e #21   |
| `Visibilidade.associadoVeOItem` real                                         | #12        |
| `RegistroDeAvisosEnviados` e o histórico                                     | #14        |
| `vercel.json` com os dois crons e as variáveis em produção                   | #13        |
| Tela da equipe para os lotes `incerto` (confirmar) e `falhou`                | #7         |

### Pendências técnicas (validar com a conta real)

- O delta na **raiz do drive** devolve só o que mudou nas pastas das lojas, ou o drive inteiro?
- O `createdDateTime` do arquivo que o **sincronizador** (OneDrive) cria é o da criação local ou o do upload?
- O `createdBy.application.id` aparece no upload do #20 (é o que separa o arquivo do associado do da equipe)?
- O plano da hospedagem aceita cron de 15 em 15 minutos (na Vercel, o Pro aceita)?

### Ideias futuras

- Janela de horário para o aviso sair (por exemplo, só em horário comercial).

## Riscos

- **Delta só na raiz do drive:** se o Graph não aceitar o delta em pasta, ele devolve tudo e o filtro por pasta da loja é feito no portal (já é). Em drive grande, a primeira página pode ser pesada.
- **Estado em lista do SharePoint:** sem transação, o CAS e a reserva dependem da escrita condicional por eTag. Se o #22 não garantir, duas execuções podem enviar duas vezes.
- **Falso novo:** a margem de 10 minutos pode contar como novo um arquivo antigo editado logo depois da criação; um arquivo só entra uma vez num lote, então o pior caso é um aviso a mais.
- **Lote que cruza a espera máxima:** um arquivo que chega depois da espera máxima abre um lote novo e um segundo e-mail no mesmo dia.
- **Movido para dentro:** arquivo antigo movido para a pasta da loja não avisa (o `createdDateTime` é antigo). É a regra escolhida, mas a equipe pode estranhar.
- **Prazo de 45 s:** com muitas páginas, a execução para antes do fim e continua na próxima (o cursor guarda o ponto). O aviso pode atrasar 15 minutos.
- **Arquivo movido entre lojas ou associados:** depois de "novo", ele continua no lote do primeiro associado. A reconferência de visibilidade no fechamento o barra se o associado deixou de ver.
- **`registrarAutomatico` que falha só registra no log:** o e-mail já saiu. O #14 deve reconciliar lotes `enviado` sem registro de `AvisoEnviado`.
- **Erro permanente no preparo** (por exemplo, o leitor de associados sempre falhando): o lote volta a `aberto` e tenta de novo a cada execução, sem espera, até alguém corrigir. Não duplica e-mail, mas gera log a cada 15 minutos.
- **Cursor adulterado:** validado antes de usar e de guardar (veja "Como funciona", item 6). O adaptador do #4 repete a mesma regra.

## Critérios de aceite e testes

| Critério                                                                                 | Estado | Onde está testado                                                                                |
| ---------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------ |
| 10 fotos em 3 execuções (4+3+3) e 61 minutos depois: um aviso com 10 arquivos            | Feito  | `verificar-novidades.test.ts` ("10 fotos em 3 execuções")                                        |
| Nada sai antes de 60 minutos; novidade reinicia; a espera máxima força; limites exatos   | Feito  | `lote.test.ts`, `enviar-lotes.test.ts`, `verificar-novidades.test.ts`                            |
| A equipe liga e desliga por associado; padrão ligado                                     | Feito  | `preferencia.test.ts`, `InterruptorDoAviso.test.tsx`, `detectar.test.ts`, `enviar-lotes.test.ts` |
| Desligar com lote aberto descarta; religar só vale para novos                            | Feito  | `verificar-novidades.test.ts`, `enviar-lotes.test.ts`                                            |
| Novo ou não (criado, editado, renomeado, movido, pasta, subpasta, Interno, sistema, app) | Feito  | `arquivo-novo.test.ts`, `detectar.test.ts`                                                       |
| Cursor: primeira execução, só depois de gravar, CAS perdido, resync, página incompleta   | Feito  | `detectar.test.ts`                                                                               |
| Concorrência e incerteza                                                                 | Feito  | `enviar-lotes.test.ts`, `verificar-novidades.test.ts`                                            |
| Nova tentativa e falha de vez                                                            | Feito  | `enviar-lotes.test.ts`                                                                           |
| Destino equipe, associado e desligado                                                    | Feito  | `enviar-lotes.test.ts`, `rota-de-verificacao.test.ts`                                            |
| Rota: 503, 401, 200, `no-store` e sem vazamento                                          | Feito  | `rota-de-verificacao.test.ts`                                                                    |
| `CRON_SECRET` e as variáveis do aviso                                                    | Feito  | `autorizar-cron.test.ts`, `env-schema.test.ts`, `dependencias.test.ts`                           |
| E-mail de verdade para o associado e para a equipe                                       | Falta  | PR B, depois do #21                                                                              |
| Ligação com o Graph, as listas e o login                                                 | Falta  | #4, #5/#22, #6, #7                                                                               |

## Ordem de merge

#16 (traz o `CRON_SECRET` e a rota de limpeza) → #4, #5/#22, #7, #9 e #12, conforme ficarem prontos → **#18 PR A** (este) → #21 → **#18 PR B** (modelos de e-mail). O PR A pode ser mergeado antes do #16, mas **haverá conflito** nos três arquivos de env (veja "Variáveis de ambiente"): mantenha os dois blocos.

## Como testar

```bash
npm run lint
npm run typecheck
npm test
npm run build   # precisa de DATABASE_URL e APP_URL (veja o .env.example)
```

Para ver o interruptor: `npm run dev` e abra `/previa` (grupo "Entrada da equipe"). Para chamar a rota, com o ambiente configurado e as dependências ligadas: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/verificar-novidades`. Hoje, sem as dependências, ela responde 503.
