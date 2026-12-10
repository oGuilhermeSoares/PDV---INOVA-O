# CadastroDeAssociados

As telas da equipe para cadastrar associados e as lojas deles (card #7). Os componentes ficam em [`src/components/associados/`](../../../src/components/associados/), as regras sem tela em [`src/lib/cadastro/`](../../../src/lib/cadastro/) e as páginas em [`src/app/admin/associados/`](../../../src/app/admin/associados/). A visão completa do card está em [docs/cards/7-cadastro-associados-lojas.md](../../cards/7-cadastro-associados-lojas.md).

É tela de trabalho, como a [tela da loja](TelaDaLoja.md): barra petróleo sólida e conteúdo numa coluna de até 1024 px. Por enquanto, as ações respondem "O cadastro de associados ainda não está disponível" (cards #5 e #6); as telas aparecem em cada estado na `/previa`, no grupo "Admin".

## Páginas (`Paginas.tsx`)

| Componente              | Rota                     | O que mostra                                                       |
| ----------------------- | ------------------------ | ------------------------------------------------------------------ |
| `PaginaDaLista`         | `/admin/associados`      | Cabeçalho, "Novo associado", busca e lista                         |
| `PaginaDeNovoAssociado` | `/admin/associados/novo` | Dados do associado e a primeira loja                               |
| `PaginaDoAssociado`     | `/admin/associados/[id]` | Dados, lojas (com editar, remover e adicionar) e acesso ao portal  |
| `PaginaComAviso`        | todas                    | 401 (com o link para entrar), 503, 404 e 500, no lugar do conteúdo |

`MolduraDoAdmin` é a barra e a coluna de conteúdo. As páginas do Next só buscam os dados e entregam a estes componentes, que recebem tudo por props (a prévia usa os mesmos).

## ListaDeAssociados

```tsx
<ListaDeAssociados associados={resumos} busca="jumauti" />
```

- A partir do `md`, uma [Table](Table.md): Associado, Lojas, Pasta, E-mail, Último acesso e Situação. No celular, um cartão por associado (`hidden md:block` / `md:hidden`), com as mesmas informações.
- Cada associado é um link para a página dele, com o [LinkPendingHint](LinkPendingHint.md).
- Os selos usam o [StatusBadge](StatusBadge.md): "Pasta ligada" / "Sem pasta", "E-mail cadastrado" / "Sem e-mail" e "Ativo" / "Desativado". Cada um tem texto e ícone.
- "Último acesso" mostra "—" (com "Ainda sem acesso registrado" para o leitor de tela) enquanto o card #16 não existe.
- Sem associados, um [EmptyState](EmptyState.md): `Nenhum associado encontrado para "x".` (com "Ver todos os associados") ou "Nenhum associado cadastrado ainda." (com "Novo associado").

## BuscaDeAssociados

Formulário `GET` com o campo `q` (procura no nome do associado, na razão social e no nome fantasia das lojas e no CNPJ) ([Field](Field.md) e [Input](Input.md)), "Buscar" e, com busca ativa, "Limpar busca". Funciona sem JavaScript. O número de resultados vai para um texto só do leitor de tela.

## FormularioDeAssociado (cliente)

```tsx
<FormularioDeAssociado modo="novo" />
<FormularioDeAssociado modo="editar" associadoId={id} inicial={{ nome, emails }} />
```

- Nome e e-mails (um [Textarea](Textarea.md), com a dica "Um por linha ou separados por vírgula ou ponto e vírgula"). No `modo="novo"`, também a primeira loja.
- Usa `useActionState` com `criarAssociado` ou `salvarAssociado`. O erro de cada campo aparece ao lado dele, com `role="alert"`; o que foi digitado continua lá e o foco vai ao primeiro campo com erro.
- `estadoInicial` mostra a tela num estado, para a prévia.

## CampoCnpj (cliente)

O [Input](Input.md) do CNPJ com a máscara aplicada enquanto se digita. Ao colar "CNPJ: 11.222.333/0001-81", o texto antes do número é descartado. Aceita letras (CNPJ alfanumérico), corta em 14 caracteres e usa `inputMode="text"`, `autoCapitalize="characters"` e `autoComplete="off"`.

## FormularioDeLoja (cliente)

```tsx
<FormularioDeLoja modo="adicionar" associadoId={id} />
<FormularioDeLoja modo="editar" associadoId={id} loja={loja} />
```

CNPJ, razão social, nome fantasia e cidade, em uma coluna no celular e duas a partir do `md`. Na edição, o CNPJ é só leitura (ele identifica a loja). "Cancelar" é um link para a página do associado.

## LojasDoAssociado

As lojas do associado, uma por linha, com "Editar" (um link `?editar=<id>`) e "Remover loja". Remover abre o [DialogoConfirmacao](DialogoConfirmacao.md), que avisa que a pasta e os arquivos no SharePoint não são apagados; o envio fica dentro dele. Com uma loja só, não há "Remover loja", e a página explica que o associado precisa ter pelo menos uma.

## DesativarAssociado (cliente)

Associado ativo: "Desativar associado" abre o diálogo "Desativar bloqueia o login deste associado. Os dados e o histórico continuam guardados. Você pode reativar quando quiser.", com "Manter ativo" e "Desativar associado". Desativado: "Reativar associado", direto, sem diálogo. O resultado aparece como [aviso flutuante](Avisos.md), porque o botão troca depois da atualização. Os botões do diálogo ficam desabilitados enquanto envia.

## Responsivo e acessibilidade

- Alvos de toque de pelo menos 44 px (`min-h-11` e `min-h-12`).
- Uma coluna no celular, duas a partir do `md`; a tabela só no `md` ou mais.
- Ícones do `lucide-react` (`Plus`, `Search`, `Pencil`, `Trash2`, `Ban`, `RotateCcw`, `Store`), sempre com `aria-hidden`. Nenhum elemento clicável é `div` ou `span`.
- Os links "Editar" e os botões "Remover loja" levam o nome da loja no `aria-label`.
