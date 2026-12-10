# Card #11: área do associado

Depois de entrar, o associado vê **a loja dele**: os relatórios, o estudo de mercado e as fotos e os vídeos de antes e depois, lidos das pastas do SharePoint. Os arquivos abrem pelas rotas protegidas do [card #12](12-acesso-protegido-arquivos.md); o portal nunca manda o link do SharePoint para a página.

## O que foi feito

- `/loja` leva à primeira loja do associado (por nome). `/loja/[lojaId]` mostra a loja (`TelaDaLoja`).
- O `lojaId` é o **id interno da loja** no portal, não o id da pasta do SharePoint.
- Quem tem duas lojas ou mais vê "Trocar loja".
- Os arquivos vêm com `url` = `/arquivos/<id>/ver` (rota do #12). O visualizador decide como mostrar cada tipo (abaixo).
- O botão "Enviar fotos e vídeos" só aparece quando a página recebe `enviarHref`. Hoje as páginas não passam, até a tela de envio real (#20).

## Regras de segurança (testadas em `carregar.test.ts`)

- O associado vem **só da sessão**. Nada da URL, de cabeçalho ou de formulário diz quem é o associado.
- O `lojaId` da URL é só um pedido: a loja é procurada **entre as lojas do associado da sessão**. A pasta lida é a `pasta` dessa loja, nunca algo da URL.
- Loja de outro associado e loja que não existe dão o **mesmo resultado** (`loja-nao-encontrada`, 404). O leitor do SharePoint nem é chamado com a pasta de outro.
- O id de uma pasta do SharePoint na URL não vale como id de loja.
- Sessão de admin ou com forma inválida (sem `associadoId` em texto) não chega ao banco: `nao-e-associado`, 404.
- Falha da sessão ou do banco **sobe** e cai no `src/app/loja/error.tsx` ("Tentar de novo"). Falha do SharePoint não: a tela abre com o aviso de erro, e o log leva só o nome do erro (nunca URL, token ou mensagem).
- Nenhuma string `https://` nem "sharepoint" vai nas props da tela. Só `id`, `nome` da loja e as rotas relativas `/arquivos/<id>/ver`.
- A pasta "Interno" nunca vira seção. O critério é o mesmo do #12 (`src/lib/acesso-a-arquivos/interno.ts`): "Interno", "Interno.", "\_Interno" e "Ｉｎｔｅｒｎｏ" ficam escondidas; "Internos" e "Interno 2" aparecem.

## Respostas e estados

| Situação                                         | O que acontece                                         |
| ------------------------------------------------ | ------------------------------------------------------ |
| Sem sessão                                       | Redireciona para `/entrar`                             |
| Admin (setor) em `/loja`                         | 404 por enquanto (decisão a confirmar)                 |
| Loja de outro associado ou inexistente           | 404 (`notFound()`)                                     |
| Associado sem lojas ligadas                      | Tela "Nenhuma loja ligada ao seu cadastro"             |
| Cards #4, #5/#8 ou #6/#10 ainda não ligados      | Tela "Sua área ainda não está disponível" (não quebra) |
| SharePoint fora do ar                            | Loja aberta com o aviso e "Tentar de novo", sem seções |
| Sessão ou banco fora do ar                       | `error.tsx` da `/loja`                                 |
| Seção sem arquivos                               | Estado vazio com o texto da seção                      |
| PDF (ou outro não mídia) dentro de "Fotos antes" | Aparece em lista abaixo da grade, no mesmo cartão      |

## Seções (decisão do Rodrigo, fechada)

Fica a decisão de 18/11 que já estava no código e na documentação (seção 7): **Relatórios** (arquivos soltos na raiz da pasta da loja), **Estudo de mercado**, **Fotos e vídeos: antes** e **Fotos e vídeos: depois**, mais as pastas extras no fim, com o próprio nome. O texto do card #11 ("Fotos antes, Fotos depois, Estudos, Documentos") foi **substituído** por essa decisão, a pedido do Rodrigo. O critério "Jumalti vê as três seções e o PDF da assessoria" é atendido com o PDF em "Relatórios".

Os nomes das pastas são comparados sem acentos, caixa, pontuação nem espaços repetidos, e **por igualdade**:

| Seção                  | Nomes aceitos (exemplos)                                 |
| ---------------------- | -------------------------------------------------------- |
| Estudo de mercado      | `Estudos`, `Estudo`, `Estudo de mercado`                 |
| Fotos e vídeos: antes  | `Fotos antes`, `Fotos-Antes`, `FOTOS_ANTES`, `Antes`     |
| Fotos e vídeos: depois | `Fotos Depois`, `Fotos  depois`, `Depois`                |
| Seção própria, no fim  | `Fotos antes 2`, `Antes e depois`, `Promoção de Outubro` |

Uma pasta física chamada `Relatórios` (ou `Relatório`) cai na seção Relatórios, junto com os arquivos soltos da raiz. Variantes da mesma seção se juntam numa só, e um arquivo com o mesmo id aparece uma vez só. Uma pasta com nome só de pontuação não vira a raiz.

Regras da leitura (`src/lib/area-do-associado/preparar-pastas.ts`):

- Ignora `~$*` (temporário do Office), `Thumbs.db`, `.DS_Store`, `desktop.ini` e nomes que começam com ponto.
- Só o 1º nível de cada pasta. **Subpasta dentro de subpasta é ignorada** (limite conhecido).
- Fotos e vídeos ficam por nome, em ordem natural (`Foto 2` antes de `Foto 10`). Documentos, do mais recente para o mais antigo.
- Ids repetidos de seções extras ganham sufixo (`-2`).
- **As quatro seções aparecem sempre**, mesmo que a pasta não exista no SharePoint, com o texto de "vazia" de cada uma. Assim a Jumalti sempre vê as seções. **Decisão do coordenador, a confirmar pelo Rodrigo.**
- Uma `atualizadoEm` inválida não derruba a ordenação (cai para o fim, por nome).

## Como cada arquivo é mostrado

`modoDeExibicao(nome)` (`src/lib/loja.ts`), sem diferenciar maiúsculas:

| Tipo                           | Como aparece                                                          |
| ------------------------------ | --------------------------------------------------------------------- |
| jpg, jpeg, png, webp, gif      | `<img>` com `/arquivos/<id>/ver`                                      |
| heic, heif                     | `<img>` com `/arquivos/<id>/miniatura?tamanho=grande` (JPEG do Graph) |
| mp4, mov, m4v, webm, avi, 3gp  | `<video controls playsinline preload="metadata">` com `/ver`          |
| pdf                            | Link "Abrir" em outra aba (`target="_blank" rel="noopener"`)          |
| planilha, outros, sem extensão | Link "Baixar" (`/baixar`)                                             |

O visualizador (`<dialog>` nativo):

- troca com as setas do teclado (`passoDaTecla`) e arrastando (`passoDoArraste`: 50 px ou mais, mais horizontal que vertical, ignora dois dedos);
- a área da mídia tem `touch-pan-y`, para a rolagem vertical continuar com o navegador;
- se a foto ou o vídeo não carregar (`onError`), mostra "Não foi possível mostrar este arquivo aqui." e o link **Baixar**;
- fechado, o diálogo não renderiza `<img>` nem `<video>`: a página não dispara nenhum `/ver` até a pessoa abrir uma foto. O vídeo é recriado a cada troca (`key`);
- um arraste que começa num botão ou link (as setas da tela) é ignorado;
- com o visualizador aberto, a página de trás não rola (regra já existente no `globals.css`).

Na grade, o vídeo mostra a miniatura do Graph com o play por cima; se a miniatura falhar, fica só o play.

## Decisões adotadas (a confirmar pelo Rodrigo)

1. Rota `/loja` (redireciona à primeira loja) e `/loja/[lojaId]` com id interno da loja.
2. Admin em `/loja`: 404 por enquanto.
3. `enviarHref` opcional: o botão some até a tela de envio real (#20).
4. HEIC e HEIF pela miniatura grande; vídeo e foto comuns por `/ver`; "Baixar" como saída quando não carrega.
5. Aliases de nomes de pasta (acima) e subpasta dentro de subpasta ignorada.
6. As quatro seções sempre presentes (acima), mesmo com a pasta ausente.
7. A porta `LojasDoAssociado` (com o nome da loja) entra no contrato do #5/#8.

## Contrato para os outros cards

- **#4 (Graph):** implementar `LeitorDeConteudo.listarPastasDaLoja(pasta, sinal)` (`src/lib/area-do-associado/portas.ts`): as pastas da loja (só o 1º nível; a raiz com `nome` vazio), cada arquivo com o **id real do item no Graph**, `nome` e `atualizadoEm`. Respeitar o `AbortSignal`; lançar erro sem URL nem token na mensagem. A tela dá 15 s à leitura.
- **#5/#8 (banco):** implementar `LojasDoAssociado.lojasDoAssociado(associadoId)` com `id` interno, `nome` e a `PastaLigada` (`itemId` + `driveId`). Mesma fonte do `VinculoDePastas` do #12.
- **#6/#10 (sessão):** o `LeitorDeSessao.ler(request)` recebe um `Request`. Num Server Component não há `Request`, então a página monta `new Request("http://portal.local/", { headers: await headers() })`, com os cookies nos cabeçalhos. O #10 precisa ler a sessão dali. "Sair" da `BarraDaLoja` continua indo para `/entrar` até o #10.
- **#17 (zip):** `LeitorDeConteudo` tem a mesma forma de `FonteDeArquivos.listarPastasDaLoja` do #17. Unificar as duas portas, e também `DependenciasNaoConfiguradas`, quando os cards estiverem na `main`.

A ligação é só em `src/lib/area-do-associado/dependencias.ts`; hoje as fábricas lançam `DependenciasNaoConfiguradas`. Os dublês em `src/testes/area-do-associado-em-memoria.ts` servem só aos testes.

## Ao fazer o merge

- **Ordem sugerida: #12 → #17 → #11 → #20.**
- `ESCONDIDAS` continua exportada em `loja.ts` (sem uso na tela, que usa `ehInterno`), porque o #17 a usa em `formatoDeIdDeSecaoValido`.
- O sufixo `-2` dos ids de seções extras (`idsUnicos`) não é reconhecido pelo zip do #17. É raro (pastas diferentes com o mesmo id); pendência.
- Os apelidos novos (`Antes`, `Depois`, `Estudo`, `Relatórios`, variantes de pontuação) não são conhecidos pelo envio do #20 (`src/lib/envios/secoes.ts`). Unificar depois.
- Havia dois critérios de tipo: `tipoDoArquivo`/`acaoDoArquivo` (ícone e rótulo das listas) e `modoDeExibicao` (grade e visualizador). Agora a ação do `ItemDeArquivo` também usa `modoDeExibicao`: HEIC e HEIF soltos numa lista são baixados; PDF, foto comum e vídeo abrem em outra aba. O ícone e o rótulo seguem `tipoDoArquivo`.

## Riscos aceitos

- **Seek no vídeo (Range/206).** Depende de o `downloadUrl` do SharePoint atender `Range`. Precisa de verificação manual com `.mp4`.
- **Custo no Graph.** Cada abertura de `/ver` custa uma chamada pelo item e até 10 pelos ancestrais (#12). Avaliar cache no #4.
- **`downloadUrl` vale cerca de 1 hora.** Vídeo longo parado e retomado depois pode falhar; o "Baixar" é a saída.
- **PDF pode baixar em vez de abrir**, conforme o SharePoint (TODO do #12).
- **HEIC e MOV:** HEIC depende da miniatura grande do Graph; MOV nem todo navegador toca (cai no "Baixar").
- **Pastas aninhadas** são ignoradas.
- **Data inválida em `atualizadoEm`** não derruba a ordenação, mas `formatarData` lançaria ao exibir. O Graph sempre manda data válida; fica o registro.
- **Gestos** (arraste, `touch-pan-y`) não têm teste de navegador, só das funções puras.

## Bloqueios por critério de aceite

| Critério                                | Estado                                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| Jumalti vê as três seções e o PDF       | Lógica e telas prontas e testadas (PDF em "Relatórios"); falta o Graph (#4) e o banco (#5/#8) |
| `.mp4` toca no computador e no celular  | Código pronto; **falta verificação manual** (abaixo)                                          |
| Layout em 360 px                        | Reaproveita o layout existente; **falta conferir** no navegador                               |
| Nenhuma loja de outro associado aparece | Garantido no servidor e testado (`carregar.test.ts`)                                          |
| Sessão real                             | Falta #6/#10: hoje a página mostra "ainda não disponível"                                     |

## Verificação manual (checklist)

- [ ] `.mp4` toca e avança (seek) no Chrome do computador, no Safari do iPhone e no Chrome do Android.
- [ ] Largura de 360 px sem rolagem horizontal, na tela da loja e no visualizador.
- [ ] Nomes de arquivo muito longos quebram a linha, sem cortar nem estourar.
- [ ] Uma pasta com 15 fotos: "Ver todas (15)", o visualizador e as setas.
- [ ] Foto HEIC aparece no visualizador; MOV que não toca mostra o "Baixar".
- [ ] PDF "Abrir" abre noutra aba (ou baixa, se o SharePoint mandar).
- [ ] Arraste para o lado troca a foto, e a rolagem vertical continua funcionando.
- [ ] Dois associados em abas diferentes: nenhum vê a loja do outro (URL trocada à mão dá 404).
