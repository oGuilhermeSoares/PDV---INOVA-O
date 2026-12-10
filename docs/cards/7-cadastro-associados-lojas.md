# Card #7: cadastro de associados e lojas (admin)

A equipe do PDV cadastra, edita e desativa **associados**, e cada associado tem **uma ou mais lojas**, cada uma com o seu CNPJ. Tudo fica em `/admin/associados`: a lista com busca, `/admin/associados/novo` e a página de cada associado (`/admin/associados/[id]`), onde se editam os dados, se adicionam, editam e removem lojas e se desativa ou reativa o associado.

A regra fica em `src/lib/cadastro/`, as Server Actions em `src/app/admin/associados/acoes.ts`, as telas em `src/components/associados/` e as páginas em `src/app/admin/associados/`. O guia dos componentes está em [docs/design-system/componentes/CadastroDeAssociados.md](../design-system/componentes/CadastroDeAssociados.md).

Este card **não depende** do card #15 (importar associados): as portas têm nomes próprios e não colidem com `src/lib/importacao/`.

## Passo a passo

1. **Lista.** `/admin/associados` mostra os associados em tabela (a partir do `md`) ou em cartões (celular): nome, número de lojas, pasta ligada, e-mail cadastrado, último acesso e situação. O campo "Buscar associado" é um formulário `GET` (`?q=`): procura pelo nome, sem acento nem maiúsculas, ou por um pedaço do CNPJ (4 caracteres ou mais).
2. **Novo associado.** `/admin/associados/novo` pede o nome, os e-mails e a **primeira loja**. O associado nasce com pelo menos uma loja. Dá certo: vai para a página do associado.
3. **Página do associado.** Dados (nome e e-mails), lojas e acesso ao portal.
   - **Adicionar loja:** link `?novaLoja=1`, que abre o formulário abaixo da lista. Depois de salvar, a página volta ao associado.
   - **Editar loja:** link `?editar=<id da loja>`; a linha da loja vira o formulário. O CNPJ aparece só para leitura.
   - **Remover loja:** pede confirmação. Com uma loja só, o botão nem aparece.
   - **Desativar:** pede confirmação ("Desativar bloqueia o login deste associado. Os dados e o histórico continuam guardados. Você pode reativar quando quiser."). **Reativar** é direto.
4. Todas as mudanças atualizam as páginas (`revalidatePath("/admin/associados", "layout")`). As páginas são dinâmicas (`force-dynamic`): leem o cadastro a cada pedido e nunca rodam no `next build`.

Hoje as ações respondem **503** ("O cadastro de associados ainda não está disponível."): as fábricas de `src/lib/cadastro/dependencias.ts` lançam `DependenciasNaoConfiguradas` até os cards #5 e #6 existirem. Por isso as telas reais só aparecem completas na `/previa` (grupo "Admin").

### Respostas das ações

`criarCadastro` (`src/lib/cadastro/cadastro.ts`) devolve JSON com um `status` que imita o HTTP. A ponte com os formulários (`formularios.ts`) transforma isso em erro por campo ou aviso.

| `status` | Quando                                                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 200      | Gravado (ou lista/associado lido)                                                                                            |
| 400      | Dado inválido (erro por campo), CNPJ repetido entre as lojas do mesmo formulário ou remoção da última loja                   |
| 401      | Sem sessão de admin. Nada é lido nem gravado. A tela mostra o aviso com o link "Entrar como equipe"                          |
| 404      | Associado ou loja não encontrado (ou a loja não é daquele associado)                                                         |
| 409      | CNPJ já cadastrado em outra loja, com a mensagem que cita a loja e o associado. Vale também quando o banco recusa na corrida |
| 500      | Falha inesperada. Mensagem genérica, "Nada foi alterado". O log leva só o nome do erro                                       |
| 503      | Dependências não configuradas (hoje, sempre)                                                                                 |

## Regras de validação

`src/lib/cadastro/validacao.ts` (funções puras, testadas) e `mensagens.ts`.

| Campo         | Regra                                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nome          | Obrigatório; espaços das pontas tirados e os do meio colapsados; de 2 a 120 caracteres                                                                                                       |
| E-mails       | Separados por `;`, `,`, espaço ou quebra de linha; em minúsculas; sem repetidos; de 1 a 10; formato `a@b.c`, até 254 caracteres. A mensagem cita o primeiro inválido                         |
| CNPJ          | Pelo `validarCnpj` de `src/lib/cnpj.ts`: com ou sem máscara, também o **alfanumérico**. Gravado normalizado (sem pontuação, maiúsculas). Recusa vazio, tamanho, caractere, dígito e repetido |
| Razão social  | Obrigatória, de 2 a 150 caracteres                                                                                                                                                           |
| Nome fantasia | Opcional, até 150 caracteres; vazio vira `null`                                                                                                                                              |
| Cidade        | Opcional, até 100 caracteres; vazio vira `null`                                                                                                                                              |

As mensagens do CNPJ falam na terceira pessoa de quem cadastra ("Este CNPJ não confere. Confira os números e digite de novo."). Por isso não reusam `src/lib/entrada.ts`, que fala com o associado.

**CNPJ já usado:** a pré-checagem (`buscarLojaPorCnpj`) responde `O CNPJ 11.222.333/0001-81 já está cadastrado na loja "Drogaria Jumauti Ltda" do associado "Rede Jumauti".` Se o banco recusar depois (corrida entre duas pessoas), o repositório lança `CnpjJaCadastrado` e a resposta é a mesma, com status 409.

O campo do CNPJ (`CampoCnpj`) aplica a máscara enquanto se digita, aceita letras, usa `inputMode="text"` e `autoCapitalize="characters"`.

## A lista

- **Pasta** ("Pasta ligada" / "Sem pasta") vem do card #8; até lá, `pastaLigada` é sempre `false`.
- **E-mail** ("E-mail cadastrado" / "Sem e-mail").
- **Último acesso** vem do card #16; até lá, `null`, e a tela mostra "—" (com texto para leitor de tela) e uma nota: "O último acesso aparece depois que o login dos associados estiver ligado."
- **Situação:** "Ativo" / "Desativado". Cada selo tem texto e ícone, sem depender só da cor.
- Cada associado é um link para a página dele, com o `LinkPendingHint`.
- A busca é `GET`, sem paginação.

## Desativar e o código de login

**Critério de aceite:** associado desativado não recebe código de login.

`src/lib/cadastro/acesso.ts` guarda a garantia:

```ts
destinatariosDoCodigo(associado: AssociadoParaLogin | null): string[]
// ativo -> os e-mails; desativado, sem cadastro ou null -> []
```

Contrato para os cards #10 e #11:

- #10 acha o associado pelo CNPJ da loja (`BuscadorDeAssociadoPorCnpj.buscar`) e só envia o código para o que `destinatariosDoCodigo` devolver, e só quando a lista **não está vazia**.
- A resposta ao pedido de código de um associado desativado precisa ser **idêntica** à de um CNPJ desconhecido (sem enumeração de CNPJs).
- #10 e #11 também conferem `ativo` ao validar uma **sessão que já existe**: desativar bloqueia o login novo, e a sessão aberta cai na próxima checagem. O card #7 não mexe em sessão.
- `src/app/entrar/acoes.ts` **não foi alterado**: hoje ele ainda responde "o acesso ainda não foi liberado".

Os testes de `cadastro.test.ts` cobrem o ciclo: desativar, buscar, `ativo: false`, `destinatariosDoCodigo` devolve `[]`; reativar, os e-mails voltam.

## Acesso

- Todas as operações exigem sessão de admin (porta `LeitorDeSessaoDoAdmin`, card #6). Sem ela, 401 e o aviso "Entre como equipe do PDV para gerenciar associados.", com o link `/admin/entrar`. A sessão vem **antes** de qualquer leitura ou gravação (testado).
- O CSRF fica com a checagem de `Origin` das Server Actions do Next.
- As páginas `/admin/associados/*` ainda não estão protegidas no `src/proxy.ts`: isso é do card #6. Até lá, as ações respondem 503.
- Os logs levam só o nome do evento e do erro. **Nunca** CNPJ, e-mail ou nome (testado).
- Nenhuma variável de ambiente nova.

## Decisões adotadas (a confirmar pelo Rodrigo)

1. A mensagem de CNPJ duplicado cita a **loja e o associado** que já o usam.
2. O associado **nasce com pelo menos uma loja**.
3. O **CNPJ não se edita**: para usar outro, adiciona-se uma loja nova.
4. O mesmo **e-mail pode estar em mais de um associado** (uma pessoa que cuida de redes diferentes).
5. **Pelo menos um e-mail** é obrigatório (sem ele não há como entrar).
6. **Reativar** está no escopo, porque desativar é reversível.
7. A busca é `GET ?q=`, **sem paginação**.
8. O **último acesso** fica "—" até o card #16.

9. A **busca é um OU** entre o nome do associado, a razão social e o nome fantasia das lojas (sem acento nem caixa) e um pedaço do CNPJ. "Maria" acha pelo nome mesmo parecendo um pedaço de CNPJ; "farmacia geral" acha pelo nome da loja.
10. **Editar um associado desativado é permitido**, de propósito: a equipe pode corrigir e-mails antes de reativar.
11. **E-mail:** formato estrito (sem `a@b..com`, `a@.com`, `a@b`, `<a@b.com>`), parte local de até 64 caracteres e total de até 254. Um texto de e-mails acima de 3000 caracteres é recusado inteiro (não é cortado: o pedaço final poderia virar outro endereço válido).
12. **Remover a última loja:** o repositório lança `UltimaLoja` dentro da transação; a checagem de `criarCadastro` é só uma pré-checagem, e a corrida de duas remoções ao mesmo tempo responde 400.

## Contrato para os outros cards

As portas estão em `src/lib/cadastro/portas.ts`. A ligação é feita só em `src/lib/cadastro/dependencias.ts` (com `server-only`). Os dublês de `src/testes/cadastro-em-memoria.ts` servem só aos testes.

- **#5 (banco):** implementar `RepositorioDoCadastro` sobre o Prisma (`src/lib/db.ts`), com restrição única no CNPJ da loja. `criarAssociado` grava o associado e as lojas **numa transação só** e lança `CnpjJaCadastrado` se o CNPJ já existir. `listar` busca pelo nome sem acento nem caixa ou por pedaço do CNPJ normalizado. O mesmo repositório serve ao `BuscadorDeAssociadoPorCnpj` do #10. Não usar `String[]`: os e-mails precisam de tabela própria (banco portável).
- **#6 (sessão do admin):** implementar `LeitorDeSessaoDoAdmin.ler()` (`{ adminId }` ou `null`) e proteger `/admin/associados` no `src/proxy.ts`.
- **#8 (pastas):** passar a preencher `pastaLigada` na lista e no associado.
- **#10 e #11 (login):** usar `destinatariosDoCodigo` e checar `ativo` na sessão (veja acima).
- **#16 (último acesso):** passar a preencher `ultimoAcessoEm`.
- **#15 (importação):** hoje tem as suas portas (`CadastroExistente`, `GravadorDaImportacao`). Ao fazer o merge, avaliar usar o mesmo repositório do #5 e unificar `DependenciasNaoConfiguradas`, que existe nos dois cards.

## Pendências e acordos com outros cards

- **Link "Entrada da equipe" (card #6):** como o #6 ainda não existe, a barra das páginas não tem "Sair". O link leva a `/admin/entrar`. Quando o #6 ligar a sessão, trocar por uma ação que encerra a sessão.
- **Duplicação intencional com o #15:** `DependenciasNaoConfiguradas` e `LeitorDeSessaoDoAdmin` existem aqui e na importação, de propósito, para os dois cards não dependerem um do outro. O #6 deve unificar, ligando **uma fábrica de sessão só**.
- **Conflitos esperados no merge:** `README.md` e `docs/documentacao-do-projeto.md` conflitam com o PR #30 (a frase sobre a `/previa`); quem entrar em segundo refaz a frase.
- **Contrato do #8 para loja removida com pasta:** remover uma loja **não apaga** a pasta nem os arquivos no SharePoint (a tela avisa). O #8 decide o que fazer com o vínculo da pasta: liberar a pasta para outra loja ou mantê-la ligada à loja removida.
- **Contrato para #10 e #11:** a resposta ao pedido de código de um associado desativado é **idêntica** à de um CNPJ desconhecido, e `ativo` é conferido também ao validar uma sessão que já existe.
- **Resultado das ações:** "Loja removida.", "Associado desativado…" e "Associado reativado." aparecem como aviso flutuante (`avisar`), porque o botão ou a loja some da página depois da atualização.

## Riscos aceitos

- **Sem limite de taxa** nas ações de cadastro: só a equipe com sessão chega a elas.
- **Sem paginação** na lista: com muitas centenas de associados, vale paginar.
- **Remover loja** não tem regra de histórico (fotos e arquivos enviados por ela): o card #5 decide o que acontece com isso.
- **A página do associado lê o cadastro inteiro** a cada pedido, inclusive com a loja em edição.
- A tela real só pode ser vista na `/previa` até os cards #5 e #6 chegarem.

## Bloqueios por critério de aceite

| Critério                                                        | Estado                                                                                                                      |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Drogaria Jumauti e Farmácia Geral como lojas do mesmo associado | Feito e testado com dublê (na criação e adicionando depois); a tela está em `/previa/admin-associado`; falta o banco (#5)   |
| CNPJ inválido ou já usado recusado, com mensagem clara          | Feito e testado (400 e 409, mensagem por motivo, citando loja e associado); tela em `/previa/admin-associados-novo-cnpj-*`  |
| Associado desativado não recebe código de login                 | `destinatariosDoCodigo` feita e testada; falta o #10 usá-la                                                                 |
| Telas funcionam em notebook e celular                           | Tabela no `md` e cartões no celular, formulários em uma coluna (duas a partir do `md`); alvos de 44 px; vistos na `/previa` |
| Só o admin acessa                                               | Lógica feita e testada (401); falta a sessão e o `proxy.ts` (#6)                                                            |
