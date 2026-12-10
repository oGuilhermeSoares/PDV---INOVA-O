# InterruptorDoAviso

O interruptor "Aviso automático de material novo", na tela do associado no admin (card #18). Fica em [`src/components/aviso-automatico/InterruptorDoAviso.tsx`](../../../src/components/aviso-automatico/InterruptorDoAviso.tsx).

**Quando usar:** para a equipe ligar ou desligar o aviso automático de um associado e ver o que está pendente.

**O que você passa:** `associadoId`, `ligado`, `acao` (a server action `alterarAvisoAutomatico`, ou uma simulada na prévia e nos testes) e, se houver, `alteradoEm` e `alteradoPor`, `pendente` (`{ arquivos, avisoEm }`), `ultimoAviso` (`{ em, destino }`), `indisponivel` e `erroInicial`. As datas vão em ISO e a tela as mostra no horário de Brasília.

- É um `button` com `role="switch"` e `aria-checked`. O nome vem do título "Aviso automático de material novo" (`aria-labelledby`) e a explicação, de `aria-describedby`. O estado também aparece em texto ("Ligado", "Desligado"), não só na cor.
- Ícones `BellRing` (ligado) e `BellOff` (desligado). O trilho usa `primary-strong` ligado e `gray-500` desligado, com o botão de `white`. Tudo por token, sem hex. O botão tem 44 px de altura e respeita `prefers-reduced-motion`.
- O estado só muda depois que a ação responde. Enquanto salva, o botão usa `aria-disabled` e `aria-busy` e mostra "Salvando"; o clique é barrado no código, então o duplo clique não manda dois pedidos. A lógica do clique fica em `alternar.ts`, testada sem navegador. Se falhar, o interruptor fica como estava e o erro aparece numa `RegiaoDeAviso`.
- `indisponivel` marca o botão com `aria-disabled` (e não `disabled`, que tiraria o foco) e explica, para quando o armazenamento do aviso ainda não está ligado.
- Só aparece o pendente ("3 arquivos novos aguardando; o aviso sai por volta das 14:10.") com o aviso ligado.
- Se a página mandar outro `ligado` (depois de recarregar), vale o da página. `alteradoPor` é o nome de exibição da sessão do #6. Sem alteração registrada, não mostra autor nem data: o padrão é ligado.

```tsx
<InterruptorDoAviso
  associadoId={associado.id}
  ligado
  pendente={{ arquivos: 3, avisoEm: "2026-12-09T17:10:00Z" }}
  acao={alterarAvisoAutomatico}
/>
```

Veja cada estado em `/previa` (grupo "Entrada da equipe"). Detalhes do aviso em [docs/cards/18-aviso-automatico.md](../../cards/18-aviso-automatico.md).
