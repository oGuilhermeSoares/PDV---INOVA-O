# Card #12: acesso protegido aos arquivos

Todo arquivo da loja (relatório, estudo, foto, vídeo) é aberto, baixado ou mostrado em miniatura por uma **rota do portal**, que confere a sessão e se o arquivo é mesmo daquele associado antes de entregar. O link do SharePoint (`downloadUrl` do Graph) nunca aparece no HTML: só vai no cabeçalho `Location` de um redirecionamento, depois da checagem. O setor (admin) usa as mesmas rotas.

## Como funciona um pedido

1. A tela monta o link com `urlDoArquivo(id, acao)` (`src/lib/acesso-a-arquivos/urls.ts`): `/arquivos/<id>/ver`, `/arquivos/<id>/baixar` ou `/arquivos/<id>/miniatura?tamanho=media`. O link leva só o id do item, nunca um endereço do SharePoint.
2. A rota (`src/app/arquivos/[itemId]/{ver,baixar,miniatura}/route.ts`) só liga as dependências; a lógica fica em `src/lib/acesso-a-arquivos/rotas.ts`.
3. Na miniatura, o `tamanho` é conferido primeiro: um valor desconhecido dá 400, com ou sem sessão.
4. `conferirAcessoAoItem` (`conferir-acesso.ts`) decide:
   1. o id precisa ter o formato de um id do Graph (`[A-Za-z0-9!._-]{1,256}`, e não só pontos);
   2. lê a sessão. Sem sessão, devolve `sem-sessao`. Sessão que não é `admin` nem `associado` com `associadoId` em texto nega, sem consultar o vínculo;
   3. busca o item no drive configurado (`SHAREPOINT_DRIVE_ID`). Item que não existe, de outro drive, pasta, apagado ou sem pai nega;
   4. busca os ancestrais (no máximo 10 níveis). A lista precisa começar no pai do arquivo e ficar toda no mesmo drive; senão, nega;
   5. aplica a regra de pertencimento (abaixo) para o associado ou para o admin.
5. A rota responde:
   - **permitido** em `ver`/`baixar`: 302 para o `downloadUrl`. Se o link faltar ou não for `https`, 502;
   - **permitido** em `miniatura`: os bytes da miniatura, lidos pelo portal (veja abaixo);
   - **sem sessão**: numa navegação, 302 para `/entrar?voltar=/arquivos/<id>/<acao>`; num subrecurso (`img`, `video`) e sempre na miniatura, 401;
   - **negado**: 404 "Arquivo não encontrado.", e um log só com ação, motivo, id (se tiver formato válido) e tipo de sessão.
6. Erro do Graph (ou imprevisto) dá 502, com só o nome do erro no log. Dependências não ligadas dão 503.

Hoje as três rotas respondem **503**: as fábricas de `dependencias.ts` lançam `DependenciasNaoConfiguradas` até os cards #4, #5/#8 e #6/#10 existirem.

### Rotas e respostas

| Rota                                                              | O que faz                                    |
| ----------------------------------------------------------------- | -------------------------------------------- |
| `GET /arquivos/[itemId]/ver`                                      | Abre o arquivo (302 ao link do Graph)        |
| `GET /arquivos/[itemId]/baixar`                                   | Baixa o arquivo (hoje, o mesmo 302 do `ver`) |
| `GET /arquivos/[itemId]/miniatura?tamanho=pequena\|media\|grande` | Miniatura de foto ou vídeo (padrão `media`)  |

O `HEAD` é atendido pelo mesmo handler do `GET` (Next 16) e dá o mesmo veredito.

| Status | Quando                                                                                                                                                                                             |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 302    | `ver` e `baixar` autorizados (para o link do Graph), ou navegação sem sessão (para `/entrar?voltar=`)                                                                                              |
| 200    | Miniatura autorizada, com os bytes                                                                                                                                                                 |
| 400    | Só `tamanho` de miniatura inválido                                                                                                                                                                 |
| 401    | Sem sessão num subrecurso (`img`, `video`) e sempre na miniatura                                                                                                                                   |
| 404    | Tudo o que é "não é seu" ou "não existe", com resposta idêntica: id malformado, item de outro associado, de outro drive, pasta, apagado, em "Interno", fora das pastas ligadas, item sem miniatura |
| 502    | Falha do Graph; link do Graph ausente ou que não é `https`; miniatura recusada por tipo, tamanho ou tempo                                                                                          |
| 503    | Dependências não configuradas                                                                                                                                                                      |

Cabeçalhos:

- **Toda resposta JSON** (400, 401, 404, 502, 503): `Cache-Control: private, no-store` e `X-Content-Type-Options: nosniff`.
- **302**: os mesmos, mais `Referrer-Policy: no-referrer` e `X-Robots-Tag: noindex`. O 302 é montado à mão, porque `NextResponse.redirect` responde 307.
- **Miniatura (200)**: `Content-Type` da lista, `Content-Length`, `Cache-Control: private, max-age=600`, `Vary: Cookie`, `Content-Disposition: inline`, `Content-Security-Policy: default-src 'none'; sandbox` e `nosniff`.

## Regra de pertencimento

A comparação é sempre **por id e por drive**, nunca por nome ou caminho. Qualquer dúvida nega (falha fechada).

**Associado.** Sobe pelos ancestrais, do pai do arquivo para cima:

- se passa por uma pasta chamada "Interno" antes de chegar à pasta da loja, nega (motivo `interno`). Isso vale também para uma pasta ligada que se chame "Interno";
- se chega à raiz das lojas (`SHAREPOINT_PASTA_LOJAS_ID`) sem passar por uma pasta ligada a ele, nega;
- se acha uma pasta ligada a ele (mesmo id e mesmo drive), só permite se essa pasta estiver **estritamente dentro** da raiz das lojas. Um vínculo com a raiz, ou acima dela, nunca abre todas as lojas.

Exemplos (o cenário dos testes, em `src/testes/acesso-a-arquivos-em-memoria.ts`):

```
pasta-lojas
  loja-a: a-relatorio.pdf, a-foto.jpg, Interno/a-segredo.docx
  loja-b: b-relatorio.pdf
fora-da-raiz/fora.pdf
```

| Quem pede | Arquivo                                                       | Resultado                                    |
| --------- | ------------------------------------------------------------- | -------------------------------------------- |
| A         | `a-relatorio.pdf`                                             | 302                                          |
| A         | `b-relatorio.pdf`                                             | 404, igual a um arquivo que não existe       |
| A         | `Interno/a-segredo.docx`                                      | 404 (também numa subpasta de "Interno")      |
| Admin     | `Interno/a-segredo.docx`                                      | 302: o admin vê "Interno"                    |
| Admin     | `fora-da-raiz/fora.pdf`                                       | 404: o admin só vê o que está dentro da raiz |
| A         | pasta ligada de outro drive, ou raiz das lojas em outro drive | 404                                          |

**"Interno" pelo nome.** A comparação tira acentos, caixa, caracteres invisíveis, formas de largura total e tudo o que não é letra nem número. Por isso `Interno.`, `_Interno`, `(Interno)`, `Inter no`, `INTERNO`, `Ínterno` e `Ｉｎｔｅｒｎｏ` contam como "Interno". Já `Internos`, `Interno (2)`, `Interno 2` e `Externo` **não** contam e aparecem para o associado (decisão registrada em teste, a confirmar com o negócio). Homóglifos cirílicos (`Іnterno`) passam: é risco aceito, e a saída é marcar a pasta restrita por id (#5/#8).

Uma pasta "Interno" **acima** da pasta ligada (ou acima da raiz das lojas) não afeta.

**Admin.** Vê qualquer arquivo que tenha a raiz das lojas entre os ancestrais, no drive configurado, inclusive "Interno".

## Miniatura

O portal pede a miniatura ao Graph e repassa os bytes (o link da miniatura no Graph também é opaco). Os tamanhos `pequena`, `media` e `grande` viram `small`, `medium` e `large`. Só passam `image/jpeg`, `image/png`, `image/webp` e `image/gif`, até **2 MiB contados pelos bytes lidos** (sem confiar no `Content-Length`), com prazo de **8 s**. O prazo vale mesmo que o armazenamento ignore o `AbortSignal`, e o corpo do Graph é fechado em qualquer saída. Item sem miniatura dá 404; miniatura recusada dá 502.

## Telas

- `ItemDeArquivo`: o PDF abre em `/arquivos/<id>/ver`; a planilha baixa em `/arquivos/<id>/baixar`.
- `GradeDeFotos`: a foto usa `/arquivos/<id>/miniatura?tamanho=media`. O vídeo continua com o ícone de play, sem miniatura.
- `Visualizador`: foto e vídeo abrem em `/arquivos/<id>/ver`.
- Sem `url` (na prévia), nada aponta para `/arquivos/`: a grade mostra o ícone e o visualizador mostra "Este arquivo ainda não está disponível.". O tipo `ArquivoDaLoja` não mudou.

## Decisões adotadas (a confirmar pelo Rodrigo)

O código segue a recomendação do architect em cada uma:

1. **Ver e baixar fazem o mesmo 302.** Falta confirmar no tenant se um PDF abre no navegador ou baixa. Se baixar, o plano B é um proxy de bytes inline só para PDF (está como `TODO(#12)` em `rotas.ts`).
2. **O admin vê "Interno"** e tudo o que está dentro da raiz das lojas.
3. **Admin sem sessão vai para `/entrar`**, a mesma tela do associado (e não `/admin/entrar`).
4. **O associado nunca vê "Interno".**
5. **Tamanhos e cache da miniatura:** `pequena`/`media`/`grande`, com cache privado de 10 minutos.
6. **O limitador de taxa fica no #10.**

## Contrato para os outros cards

- **#4 (Graph):**
  - implementar `ArmazenamentoDeLeitura` (`portas.ts`): `obterItem`, `ancestrais` (da pasta mais próxima até a raiz, começando no pai do arquivo e com o `driveId` de cada uma) e `baixarMiniatura` (repassando o `AbortSignal`);
  - lançar erro sem URL nem token na mensagem, e devolver `null` quando o item não existe;
  - restringir o host do `Location` ao tenant e recusar `usuario:senha@` (hoje o portal só confere `https`);
  - avaliar cache, porque cada pedido custa 1 chamada pelo item e até 10 pelos ancestrais.
- **#5/#8 (pastas ligadas):** implementar `VinculoDePastas.pastasDoAssociado` com o `driveId` de cada pasta, e marcar a pasta restrita **por id** no banco, em vez de depender do nome "Interno".
- **#6/#10 (sessão):** implementar `LeitorDeSessao.ler`, devolvendo `{ tipo: "admin" }` ou `{ tipo: "associado", associadoId }`, ou `null` sem sessão. O login deve validar o `voltar` com `voltarSeguro` (`login.ts`), que só aceita `/arquivos/<id>/ver` e `/baixar`. O limitador de taxa também fica no #10.
- **#11 (área do associado):** `ArquivoDaLoja.url` **nunca** pode receber o link do Graph, porque ele iria nas props do componente de cliente (payload RSC). `ArquivoDaLoja.id` precisa ser o id real do item no Graph. Vale avaliar trocar `url` por um booleano.

A ligação é só em `src/lib/acesso-a-arquivos/dependencias.ts`. Os dublês de `src/testes/acesso-a-arquivos-em-memoria.ts` servem só aos testes.

## Riscos aceitos

- O `downloadUrl` vale cerca de 1 hora e não pode ser revogado. Quando o arquivo abre inline, ele fica no histórico do navegador. O plano B (proxy de PDF) resolveria.
- Dá para enumerar ids pelo tempo de resposta. Fica para o limitador de taxa do #10.
- A miniatura fica no cache do navegador por 10 minutos.
- "Interno" é decidido pelo nome, e homóglifos passam.
- O `download=""` do link de planilha não vale num redirecionamento para outro domínio: quem decide entre abrir e baixar é o SharePoint.

## Bloqueios por critério de aceite

| Critério                                    | Estado                                                              |
| ------------------------------------------- | ------------------------------------------------------------------- |
| Rotas para ver, baixar e miniatura          | Feito e testado                                                     |
| Confere sessão e pertencimento à pasta      | Lógica feita e testada; falta a sessão (#6/#10) e o vínculo (#5/#8) |
| 302 ao `downloadUrl` ou repassa a miniatura | Feito; falta o Graph (#4)                                           |
| `downloadUrl` nunca no HTML                 | Feito e testado nas telas e nas respostas                           |
| Admin usa as mesmas rotas                   | Feito e testado                                                     |
| A com item de B dá 404                      | Feito e testado (resposta idêntica à de um item que não existe)     |
| Sem sessão vai ao login                     | Feito e testado (navegação; subrecurso recebe 401)                  |
| Testes de pertencimento                     | 363 testes passando no projeto                                      |

Até os cards #4, #5/#8 e #6/#10 ligarem as portas, as três rotas respondem 503. Também precisam estar preenchidas `SHAREPOINT_DRIVE_ID` e `SHAREPOINT_PASTA_LOJAS_ID`.

## Ao fazer o merge

- Pode haver um conflito pequeno com o #17 em `src/components/loja/Loja.test.tsx`. Com o #20 não há sobreposição: as rotas dele ficam em `/arquivos/lojas/[lojaId]/...`.
- `DependenciasNaoConfiguradas` existe também no #17 e no #20. Unificar quando os três estiverem na `main`.
