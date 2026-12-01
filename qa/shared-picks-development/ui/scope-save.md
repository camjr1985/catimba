# Controlador puro de salvamento da rodada

Implementação isolada em `shared-picks-save-round.js`. Sem DOM, SDK, rede, storage próprio ou alteração do core/Firebase/produção. Usa o core congelado em `../core/contract.md`. Backend inicial: Brasileirão 2026; capability atual de **4 partidas por commit**. Dez palpites de uma rodada produzem lotes sequenciais **4 + 4 + 2**; somente cada lote é atômico.

## API para o presenter/adapter

```js
const roundSave = createRoundSaveController({client, getScope});
const stop = roundSave.subscribe(presentation => render(presentation));
await roundSave.saveVisibleRound();
await roundSave.retry();          // só o pending conhecido desta operação
await roundSave.recoverPending(); // gesto separado: “Confirmar envio anterior”
roundSave.cancel();               // para próximos lotes; não desfaz um commit
roundSave.getView();              // cópia defensiva da apresentação
roundSave.destroy();              // remove assinatura; não fecha/apaga o core
```

O default de `maxPatches` é lido de `client.getView().maxPatches`. A opção explícita funciona como teto e aceita 1..100, limite do core; cada envio usa o menor valor entre esse teto e a capability atual da view. O controlador nunca aumenta a capability do provider. Com provider 4 e teto 100, continua 4 + 4 + 2; com provider 3, usa 3 + 3 + 3 + 1.

`getScope()` é síncrono e devolve:

```js
{
  token: 'auth-3/selection-7', // string não vazia; nova época a cada mudança
  roomId: 'sala-configurada',
  uid: 'uid-verificado',
  participantId: 'carlinhos', // ou tiba; precisa coincidir com o core
  competition: 'brasileirao',
  season: '2026',
  round: '38',
  matchIds: [/* IDs exatos de TODA a rodada selecionada, em ordem estável */]
}
```

O adapter obtém os IDs de `currentFixtures()`/catálogo autorizado, não dos cards filtrados por busca. Ele mantém `token` novo em login/logout/reconexão de sessão, troca de sala/competição/temporada/rodada e mudança do catálogo da seleção, inclusive A→B→A. O core não expõe sua época interna: comparar apenas os valores finais de UID/rodada não detectaria uma ida e volta. Alterar o token e chamar `cancel()` na mudança evita manter um envio antigo apresentado como pertencente à seleção nova. O controlador também revalida o escopo em eventos do core, antes de enviar e depois de cada await. Sala/UID/participante são cruzados com a view do core; selecionar um nome não autentica.

## Foto do clique e lotes

- Captura defensivamente IDs, `score` e `generation` dos rascunhos próprios da rodada, na ordem de `matchIds`. Pendências de outras rodadas não entram.
- Placar é `[0..99,0..99]` ou `[null,null]` para limpar. Havendo qualquer rascunho parcial na rodada, o clique é bloqueado com `incomplete-score` e IDs; nenhum lote é enviado. Conflitos presentes também bloqueiam o início.
- Antes de cada lote, compara geração **e** score com a foto inicial. Geração diferente fica para outro clique, mesmo que o usuário tenha digitado e voltado ao mesmo score. Não usa `setDraft()` para reverter valores nem envia novas edições como parte da foto antiga.
- Um lock antecede callbacks/awaits. Há nova conferência depois de notificar observers síncronos e imediatamente antes de `client.save(ids)`.
- Cada lote chama `client.save(ids)` uma vez. Após confirmação, contabiliza aqueles IDs uma única vez. Novas edições durante o lote podem continuar no core como rascunho; a confirmação refere-se à geração enviada.
- Com capability 4, falha no segundo lote mantém quatro confirmados e seis pendentes da foto inicial; retry repete os quatro incertos e só então prossegue aos dois ainda não enviados. Falha no terceiro mantém oito confirmados e dois pendentes. Se o core conservar o pedido incerto, `retry()` usa **somente `client.retry()`**, verificando mutationId e IDs originais. Não reenvia lotes confirmados, não cria novo mutationId e não inclui scores novos no retry.
- Conflito/rejeição definitiva para a operação. O controlador não resolve conflito nem cria novo save automaticamente. Um novo clique só poderá enviar uma nova foto após a decisão adequada do usuário/core.

## Apresentação estável

`subscribe` notifica imediatamente e depois das mudanças. `getView()` retorna cópia defensiva. Campos destinados ao presenter:

| Campo | Semântica |
|---|---|
| `operationId` | ID monotônico local desta instância; `null` antes da primeira operação. Não é mutationId nem ID persistente. |
| `scopeToken`, `scope` | Época e escopo capturados, não os valores novos da seleção. |
| `kind` | `round`, `recovery` ou `null`. |
| `phase` | `idle`, `saving`, `retry-required`, `complete`, `partial`, `blocked`, `error`, `cancelled`, `recovering`, `recovered`, `destroyed`. |
| `settled` | Operação terminou sem trabalho/ACK ainda em andamento. É `false` durante envio e `retry-required`. **Não significa sucesso.** |
| `partial` | Na operação de rodada, houve confirmação, mas resta parte da foto inicial ou nova edição própria. `null` para recuperação, cujo grupo antigo é desconhecido. |
| `capturedCount`, `confirmedCount`, `remainingCount` | Progresso da edição inicial da rodada; `null` na recuperação. Não medem todas as futuras edições nem atomicidade da rodada. |
| `capturedMatchIds`, `confirmedMatchIds`, `remainingMatchIds` | IDs correspondentes aos contadores. |
| `deferredMatchIds`, `newerDraftMatchIds`, `incompleteMatchIds` | Mudanças adiadas, edições atuais mais novas e parciais bloqueados. |
| `completedBatches`, `batchMatchIds` | Lotes confirmados e IDs atualmente apresentados como em envio. |
| `currentScopeDraftCount`, `outsideScopeDraftCount` | Quantidade atual de rascunhos próprios dentro/fora da seleção. |
| `pendingMatchIds`, `outsidePendingMatchIds`, `corePending` | Pedido ainda mantido pelo core; permite ao adapter oferecer navegação explícita quando pertence a outra rodada. |
| `coreSaveStatus` | O status atual do core, sem reinterpretar ACK de lote como sucesso global. |
| `canSaySavedOnline` | Só `true` em operação concluída/recuperada no escopo correto, **e** `coreSaveStatus === 'saved'`. |
| `canSave`, `canRetry`, `canRecoverPending`, `busy`, `awaitingCore` | Elegibilidade básica e lock local; `awaitingCore` acompanha a Promise em andamento separadamente. Cancelar libera o lock para outra sessão, mas mantém `settled=false` até o await antigo encerrar. `canSave` não substitui a validação de parcial/conflito no clique. |
| `recoveredMatchIds`, `recoveryLabel` | IDs do envio anterior confirmado e rótulo “Confirmar envio anterior”. |
| `message`, `code`, `cancelled` | Texto de apresentação, diagnóstico de operação e cancelamento. |

Mesmo com `complete` e 10/10 confirmados, rascunhos fora da rodada ou uma edição nova podem manter o core em `draft`/`conflict`. Nessa situação **não** apresentar a mensagem genérica “Salvo online”. O retorno `{ok:true}` de um lote não autoriza essa mensagem.

## Recuperação após reload

O core persiste/valida o envelope pendente; a foto da operação multilotada pertence só à memória do controlador. Após reload, não há evidência para reconstruir quantos lotes da rodada antiga existiam.

`recoverPending()` é um gesto separado que verifica sessão/identidade/sala atuais e exige **todos** os IDs pendentes dentro da rodada atual. Ele chama apenas `client.retry()` do envelope existente. Não captura scores atuais, não inventa progresso do grupo antigo, não continua lotes antigos desconhecidos e apresenta somente o envio recuperado. Seus contadores de rodada são `null`.

Se os IDs pendentes estiverem fora da rodada, retorna `{ok:false, code:'pending-outside-scope', matchIds:[...]}`. O adapter deve identificar/navegar explicitamente à rodada desses IDs pelo catálogo; o controlador não troca a seleção nem reenvia nada por “Salvar esta rodada”. Pending já pertencente à operação conhecida pede `retry()`, preservando o progresso 8/10. Nenhum fluxo transforma pendência incerta em rejeição definitiva.

## Cancelamento e limites

Mudança de token, identidade, UID, sala, campos da rodada ou IDs interrompe a continuação. ACK tardio não atualiza o progresso da operação cancelada nem provoca próximo lote. Uma transação já enviada não pode ser desfeita pelo controlador; seu pedido continua sob responsabilidade do core. `destroy()` não chama `client.close()` nem apaga drafts.

A UI deve usar a mesma instância `client` da sessão, fornecer catálogo e token corretos e renderizar status sem recriar inputs em cada emissão. O controlador não determina quais partidas pertencem à rodada por conta própria e não prova autenticação Google, autorização Firebase, persistência de servidor, prazo de palpite ou implantação. Não está integrado à produção.

## QA isolada

Executar `node output/shared-picks-development/ui/shared-picks-save-round-qa.cjs`. A QA usa o core congelado real e provider transacional/receipts em memória, sem navegador, rede, SDK, credenciais ou contas. Cobre default 4+4+2, limites 8/3/2, teto opcional até 100 sem exceder a capability, progresso não atômico, zero/null/parcial, gerações novas, edição síncrona de observer, duplo clique, ACK perdido/inválido/tardio, timeout, rejeição definitiva, retry exato, escopos/sessões/UIDs, reload e recuperação, pendência de outra rodada, estado defensivo e cleanup. Esses testes não certificam Firebase ou a integração com o app publicado.
