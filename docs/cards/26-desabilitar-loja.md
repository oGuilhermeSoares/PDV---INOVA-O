# Card #26: desabilitar loja quando o associado não renova a mensalidade

> Card: [#26](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/26) · Depende de: #12 e #16 · Empilhado no PR do #16 · O #7 ainda não está na `main`: este card entrega o núcleo e os contratos

A equipe pode **suspender um associado** que não renovou a mensalidade. Enquanto estiver suspenso, ele não vê, não baixa nem recebe miniatura de nenhum arquivo. Nada é apagado: ao reabilitar, tudo volta.

## Decisões do dono

1. **O associado inteiro.** A suspensão vale para todas as lojas e CNPJs dele. Reaproveita o `ativo` do #7; não há segunda flag.
2. **Login do suspenso.** A tela responde exatamente como para um CNPJ desconhecido (nada revela a suspensão). Os e-mails cadastrados recebem uma mensagem fixa: "O acesso da sua loja ao Portal PDV está suspenso. Fale com a equipe de PDV." No máximo **1 por associado a cada 24 h**. O texto não leva motivo, nome nem CNPJ.
3. **Quem desabilita.** A equipe, manualmente, com motivo (`mensalidade` ou `outro`) e observação opcional. O registro guarda quem, quando e o motivo. Não há vencimento automático.
4. **Material.** Nada é apagado. O acesso fica bloqueado, e ao reabilitar tudo volta, sem aviso retroativo. O #18 já descarta lotes de inativos.

## O que já está pronto

| Peça                | Arquivo                                                                                                                                                           | O que faz                                                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portas              | [`src/lib/situacao-do-associado/portas.ts`](../../src/lib/situacao-do-associado/portas.ts)                                                                        | `SituacaoDoAssociado`, `RegistroDeSituacao` (`aplicarMudanca`, transacional), `RegistroDeAvisos` (`reservarEnvio`, atômico), `EmailsDoAssociado`: **contrato** |
| Fábricas            | [`dependencias.ts`](../../src/lib/situacao-do-associado/dependencias.ts)                                                                                          | Lançam `DependenciasNaoConfiguradas` até os cards #5, #7 e #10                                                                                                 |
| Helper único        | [`exigir-ativo.ts`](../../src/lib/situacao-do-associado/exigir-ativo.ts)                                                                                          | `exigirAssociadoAtivo`: falha fechada (só `true` libera)                                                                                                       |
| Mudar a situação    | [`mudar-situacao.ts`](../../src/lib/situacao-do-associado/mudar-situacao.ts)                                                                                      | `mudarSituacao(deps, admin: SessaoDeAdmin, entrada)`: valida e chama `aplicarMudanca`. `sessaoDeAdmin(adminId)` cria a sessão marcada                          |
| Aviso no login      | [`aviso-de-suspensao.ts`](../../src/lib/situacao-do-associado/aviso-de-suspensao.ts) e [`agendar-aviso.ts`](../../src/lib/situacao-do-associado/agendar-aviso.ts) | `avisarSuspensao(deps, associadoId)` decide e envia; `agendarAvisoDeSuspensao` roda isso depois da resposta, com `after()` injetável                           |
| Contato             | [`contato.ts`](../../src/lib/situacao-do-associado/contato.ts)                                                                                                    | `CONTATO_DA_EQUIPE`, usado na tela. **Pendente com o Rodrigo**: hoje só "Setor de PDV · Farmácias Associadas". Troque pelo canal real                          |
| Acesso aos arquivos | [`conferir-acesso.ts`](../../src/lib/acesso-a-arquivos/conferir-acesso.ts) e [`rotas.ts`](../../src/lib/acesso-a-arquivos/rotas.ts)                               | Negam o associado suspenso antes de qualquer chamada ao Graph                                                                                                  |
| Módulo neutro       | [`src/lib/dependencias-nao-configuradas.ts`](../../src/lib/dependencias-nao-configuradas.ts)                                                                      | `DependenciasNaoConfiguradas`. `acesso-a-arquivos/portas.ts` e `situacao-do-associado/portas.ts` reexportam                                                    |
| Tela                | [`src/app/conta-desativada/page.tsx`](../../src/app/conta-desativada/page.tsx)                                                                                    | "Acesso suspenso. Fale com a equipe de PDV." Não fala de mensalidade nem mostra dados da loja. `noindex`                                                       |
| Prévia              | `/previa/conta-desativada`                                                                                                                                        | Só em desenvolvimento                                                                                                                                          |
| Dublês              | [`src/testes/situacao-do-associado-em-memoria.ts`](../../src/testes/situacao-do-associado-em-memoria.ts)                                                          | Situação (com cadastro conhecido), histórico transacional, avisos atômicos e e-mails em memória                                                                |

## Como o #12 nega

`DependenciasDeAcesso` ganhou `situacao`. Em `conferirAcessoAoItem`, no ramo `associado`, logo depois de validar a sessão e **antes de qualquer chamada ao Graph**, `exigirAssociadoAtivo` decide:

- Suspenso: negado com o motivo `associado-desativado`.
- Id que **não existe no cadastro**: `estaAtivo` devolve `false` (falha fechada), então cai no mesmo caso do suspenso.
- Erro ao ler a situação: negado com `erro-na-situacao` (falha fechada).
- O **admin nunca é bloqueado** e nem consulta a situação.

Nas rotas (`rotas.ts`):

| Motivo                 | Navegação (`ver`, `baixar`, `miniatura`) | `img`, `video`, `fetch`          |
| ---------------------- | ---------------------------------------- | -------------------------------- |
| `associado-desativado` | 302 para `/conta-desativada`             | 403 com `{ erro }` neutro        |
| `erro-na-situacao`     | 503 "Tente de novo", sem detalhe         | 503 "Tente de novo", sem detalhe |

Decisões que valem anotar:

- **Cache.** Toda resposta de negação, o 302 e os erros levam `Cache-Control: private, no-store`. A **exceção** é o 200 da miniatura, que responde `private, no-cache` com `Vary: Cookie`: o navegador revalida a cada uso, e o servidor nega o suspenso na hora. Nunca `max-age`, que deixaria a miniatura em cache depois da suspensão.
- **Miniatura em navegação.** Para o suspenso, a miniatura aberta como navegação vai para `/conta-desativada`, como `ver` e `baixar` (é intencional). Sem sessão, ela continua 401, porque a miniatura é sempre subrecurso e nunca leva à tela de login.
- **Mesma resposta.** O suspenso recebe a mesma resposta para item próprio, alheio ou inexistente (a checagem vem antes do Graph). `HEAD` e `Range` são negados do mesmo jeito.
- O registro de acessos (#16) só grava no ramo permitido, então **quem foi negado não entra no histórico**. O log da negação tem só o evento, a ação, o motivo, o `itemId` e o tipo de sessão: nunca CNPJ, e-mail ou nome.

## Contrato com os outros cards

### #5 (modelo de dados): OBRIGATÓRIO

Implementar as portas e trocar as fábricas de `dependencias.ts`. Sugestão (sem `String[]`, sem `@db.*`):

```prisma
model SituacaoDoAssociadoRegistro {
  id          String    @id @default(cuid())
  associadoId String
  associado   Associado @relation(fields: [associadoId], references: [id], onDelete: Cascade)
  ativo       Boolean   // o valor novo
  motivo      String?   // "mensalidade" | "outro"; nulo ao reativar
  observacao  String?
  adminId     String
  em          DateTime  @default(now())

  @@index([associadoId, em])
}

model AvisoDeSuspensao {
  associadoId String   @id
  associado   Associado @relation(fields: [associadoId], references: [id], onDelete: Cascade)
  enviadoEm   DateTime
}
```

O `ativo` já existe no `Associado` (#7). `SituacaoDoAssociado.estaAtivo` lê esse campo (uma consulta por id, não por CNPJ) e **devolve `false` para um id que não existe**.

1. **`aplicarMudanca` numa transação única.** O histórico e o `ativo` mudam juntos. Se qualquer passo falhar, nada é gravado.
2. **Condicionada ao valor atual, de forma atômica:** `UPDATE associado SET ativo = $novo WHERE id = $id AND ativo <> $novo`, e o `INSERT` do histórico **só se uma linha mudou**. Duas mudanças iguais ao mesmo tempo gravam uma linha só; a outra devolve `sem-mudanca`. É isso que dá a idempotência e fecha a corrida.
3. **Associado inexistente** (nenhuma linha no `UPDATE` e nenhum registro com o id): devolve `associado-inexistente` e não grava nada.
4. **`reservarEnvio` é um upsert condicional atômico**, que devolve `true` só a quem ganhou a reserva:

   ```sql
   INSERT INTO aviso_de_suspensao (associado_id, enviado_em) VALUES ($id, $agora)
   ON CONFLICT (associado_id) DO UPDATE SET enviado_em = $agora
   WHERE aviso_de_suspensao.enviado_em <= $agora - $intervalo
      OR aviso_de_suspensao.enviado_em > $agora
   ```

   Um `enviadoEm` no futuro (o relógio voltou) conta como liberado. Sem isso, 20 logins paralelos mandariam 20 e-mails (a prova de conceito do security mandou). A sintaxe acima é do Postgres; no Prisma, fica um `upsert` com a condição ou uma transação equivalente que dê o mesmo resultado nos dois bancos.

### #7 (cadastro): OBRIGATÓRIO

- **O #7 não pode chamar `definirAtivo` (nem gravar o `ativo`) por conta própria.** Toda mudança de situação passa por `mudarSituacao`, que chama `RegistroDeSituacao.aplicarMudanca`. Não existe mais a porta `DefinidorDeAtivo`.
- A ação do admin chama `mudarSituacao(deps, sessaoDeAdmin(adminId), entrada)`. **O `adminId` vem da sessão do admin (#6), validada no servidor, nunca do formulário.** `sessaoDeAdmin` é a única forma de criar a `SessaoDeAdmin` (tipo marcado) e só o leitor de sessão do admin chama.
- `associadoId` e `adminId` seguem `^[A-Za-z0-9_-]{1,64}$` (o mesmo padrão dos ids do #18). Espaço ou quebra de linha na borda **não é aparado: é recusado**.
- O diálogo `DesativarAssociado` ganha o campo **motivo** (`mensalidade` ou `outro`) e a observação.
- A lista de associados mostra, para quem está suspenso, o **motivo, a data e quem desativou** (via `listar`), com filtro "suspensos".
- `mudarSituacao` devolve `ok`, `sem-mudanca` (idempotente), `associado-inexistente` ou `invalido` com o `campo` (`associadoId`, `adminId`, `ativo`, `motivo` ou `observacao`) e a mensagem em pt-BR.
- **Observação:** até 300 **unidades UTF-16** (`String.length`; um emoji comum vale 2), aparada. Recusa todo caractere `\p{C}` (controle, quebras de linha, DEL, NEL, os de formato como os bidi e a largura zero, surrogate solto) e os separadores de linha e de parágrafo. Aceita o ZWJ (U+200D) e os seletores de variação (U+FE0E e U+FE0F), para os emojis compostos.
- **Os e-mails do aviso** vêm de `EmailsDoAssociado.emailsDe(associadoId)`, do cadastro.

### #10 (login): OBRIGATÓRIO

- Para um associado suspenso, a tela responde **exatamente como para um CNPJ desconhecido** (mesmo texto, status e tempo aproximado). Nenhuma tela revela a suspensão.
- **Use `agendarAvisoDeSuspensao(deps, associadoId, agendar?)`** para o aviso: ele roda depois da resposta (`after()`), então o tempo do login não vaza a suspensão. Para **CNPJ desconhecido**, rode um trabalho equivalente (as mesmas consultas, sem enviar nada) pelo mesmo caminho.
- `avisarSuspensao(deps, associadoId)` recebe **só o `associadoId`**. Os e-mails vêm da porta `EmailsDoAssociado`; nunca de algo que o usuário digitou. Antes de enviar: aparar, tirar vazios e duplicados, aceitar só e-mail de formato simples sem espaço nem CR/LF, no máximo 5 endereços. Lista vazia devolve `sem-destinatarios`. Devolve `enviado`, `limitado`, `falhou` ou `sem-destinatarios`, e **nunca lança**.
- **Limite no login, além do aviso:** o limite de 1 e-mail por associado a cada 24 h não basta como defesa. O #10 precisa de **limite por IP e de um teto global** de envios por hora, para que ninguém use o login para encher a caixa de terceiros ou gastar a cota do provedor de e-mail.
- **O leitor de sessão do associado no #10 deve negar o suspenso** (segunda camada). Hoje o bloqueio depende de cada rota chamar o helper; com a sessão já negando, uma rota nova que esqueça o helper não vaza.
- Com a sessão já aberta e o associado suspenso depois, as rotas do #12 negam na hora.

### #11, #17 e #20: OBRIGATÓRIO

As páginas `/loja` (#11), o zip (#17) e o envio (#20) usam o mesmo helper antes de servir ou aceitar qualquer coisa. Para isso, cada um precisa receber o `situacao` (`SituacaoDoAssociado`) em suas dependências, como o `DependenciasDeAcesso` do #12 recebe, ou chamar `exigirAssociadoAtivo` com ele:

```ts
const situacao = await exigirAssociadoAtivo(deps.situacao, associadoId);
if (!situacao.ativo) redirect(CAMINHO_DA_CONTA_DESATIVADA); // ou 403 em fetch
// erro-na-situacao: 503 "Tente de novo" com Cache-Control: private, no-store
```

Uma rota nova de `/arquivos` precisa passar por `criarRotasDeArquivo`: um teste de arquitetura (`rotas-protegidas.test.ts`) quebra se uma rota nova não passar por ali.

## Riscos aceitos

- **O `downloadUrl` do Graph.** O link temporário vale cerca de **1 hora** e não pode ser revogado. Quem recebeu o 302 **antes** da suspensão ainda baixa aquele arquivo até o link vencer, e o 302 para o `downloadUrl` continua com essa janela de cerca de 1 h. O portal não emite link novo depois da suspensão. Aceito pelo dono; se um dia importar, o plano B é um proxy de bytes.
- **A miniatura** já não fica em cache no navegador (`private, no-cache`, revalida a cada uso), mas uma miniatura já carregada na tela continua visível até a página recarregar.
- **Observação que começa com `=`, `+`, `-` ou `@`.** Não é bloqueada. Num export futuro para planilha (CSV ou XLSX), o texto pode virar fórmula: quem fizer o export precisa prefixar a célula com `'` ou escapar o valor.
- **O tempo do login** só deixa de vazar a suspensão se o #10 usar `agendarAvisoDeSuspensao` e o trabalho equivalente para CNPJ desconhecido (veja acima).
- **`CONTATO_DA_EQUIPE`** é provisório e está **pendente com o Rodrigo**.

## Fora do escopo

- Vencimento automático da mensalidade.
- Apagar ou arquivar material de suspenso (o #18 trata os lotes de inativos).
- Aviso retroativo ao reabilitar.
- A ação "Desativar" na tela do admin e a ligação com o cadastro (dependem do #7).
