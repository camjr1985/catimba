# Bridge isolado de palpites compartilhados

`shared-picks-integration.js` conecta contratos já preparados, sem importar SDK Firebase ou acessar rede, contas, configuração/global storage por conta própria. Não está integrado ao site publicado.

```js
const bridge = createSharedPicksIntegration({
  appHooks: app.getSharedPicksHooks(), // MESMA instância carregada pelo portal
  session, provider, fixtureIds, roomId, draftStore, container,
  describeMatch, describePendingRound
});
await bridge.ready;
bridge.getView();
await bridge.prepareSignIn(); // tentativa explícita de preparar após falha; não abre popup
bridge.destroy();
```

`fixtureIds` é o catálogo completo e estável provisionado da sala, apenas IDs canônicos de Brasileirão 2026. Não é reduzido ao filtro/rodada nem ampliado quando chega calendário. O cliente é criado uma vez. `roomId` é fixo durante a vida do bridge.

Injeções opcionais: `createClient`, `createController`, `present`, `mountPanel`; defaults são core real, controlador de rodada, presenter e painel vizinhos. `createDraftStore({storage:draftStorage})` também pode ser injetado se `draftStore` não for fornecido. Não há fallback implícito para localStorage: sem store, o core informa rascunho só em memória. O caller carrega o CSS e fornece container/session/provider previamente preparados, sem inicializar um segundo app.

## Retorno e seleção

`{ready, getView, prepareSignIn, destroy}`. `ready` aguarda preparo da entrada e abertura pública inicial, **não autentica nem garante que um perfil esteja vinculado**. Falha de preparo mantém o callback Google ausente/desabilitado; não agenda popup automático. `getView()` contém `auth`, `selection`, `core`, `operation`, `presentation`, `signInReady` e `destroyed`. Deriva sempre a apresentação pura da view atual, sem cache de outra sessão. Fora de uma identidade verificada atual, core/operation/presentation são mascarados, inclusive numa leitura síncrona reentrante durante a barreira. Render que perde contexto/sessão dentro do hook é descartado antes de pintar o painel.

Seleção normalizada: `{token,roomId,id,competition,season,round,matchIds,revision,provisioned,label,competitionLabel}`. `id` é `competition:season:round`; token novo acompanha cada época Auth/seleção, incluindo A→B→A. O bridge cruza toda a rodada de `appHooks.getSelection()` com `getCanonicalFixtures()`, IDs provisionados e revisão. Busca textual não determina o lote. Rodada vazia, fixture desconhecida, outra edição ou conjunto incompleto ficam readonly e não enviam.

## Barreiras e entrada Google

- Instala policy readonly sincronamente, antes de factory, subscribe ou await. Nunca remove a policy em logout/destroy; remover significa voltar deliberadamente ao modo local e não pertence ao bridge.
- `checking`, erro, saída e autorização bloqueiam a policy e limpam drafts/painel imediatamente, antes de `core.setIdentity(null)` ou Promise de sessão. O core conserva os buckets; não há clear/delete de storage.
- Somente `subscribeIdentity(...).next(identity)` verificado concede papel. `ready`, preparo e objeto retornado por `signIn()` não concedem. Callbacks de observer aposentado são ignorados; erro não permite que um `ready/next` antigo reative privados.
- Prepara persistência fora do clique. O painel recebe `onSignIn` apenas depois de `getSignInStatus()` ready/canSignIn; remount do painel publica/retira callbacks com contexto novo. O handler chama `session.signIn()` diretamente na pilha do gesto, antes de qualquer await/then. Lease perdido/reentrância bloqueia a chamada antes de afetar a sessão global.
- Depois de popup concluído, o bridge renova o observer para conferir o vínculo atual, inclusive mesmo UID cuja associação mudou. Não usa o retorno do popup como prova e não abre outro popup automaticamente.
- Signout aposenta observer/tentativas imediatamente e apresenta `checking`, antes de aguardar SDK. Só o observer posterior confirma `signed-out`. Falha de saída continua readonly em erro; não revive lookup anterior. A época de sessão é opaca e não substitui autorização de provider/Rules.

## Edição, apresentação e ações

`canEdit/onDraft` cruzam lease/contexto, UID/participante/sala do core, revisão da seleção e fixture real/provisionada. `onDraft` chama `client.setDraft` sincronamente, sem save/await, e revalida o contexto antes de retornar ok. Uma mudança reentrante pode conservar o draft no bucket anterior, mas não confirmá-lo como edição da conta nova.

Streams passam confirmados e próprios drafts separados ao presenter e fazem patch via hooks. Não chamam renderGames/renderTitlePicks, não substituem `state` e não escrevem `catimba:v2`. O componente recebe apenas o modelo de apresentação; callback resolvido não é ACK.

Callbacks Save/Retry/resolução são vinculados à época do painel e rechecados após publicar actionId, antes de operar no core. Conferem identidade/sessão/rodada, revisão de draft, pedido pendente e actionId único. Save usa o controlador e capability dinâmica (provider atual 4: 4+4+2). Retry repete a operação conhecida ou usa recoverPending explícito após reload. Pedido de outra rodada não é enviado. Resolver conflito aplica a escolha explícita; não salva automaticamente.

O painel é remontado somente em troca de contexto/preparo; emissões de draft/realtime no mesmo contexto apenas renderizam o modelo e atualizam hooks. Callbacks antigos não voltam a valer ao retornar à mesma rodada. `destroy()` deixa readonly, limpa observers/painel e fecha somente o cliente desta instância, preservando rascunhos duráveis e históricos locais.

## QA e limites

Executar `node output/shared-picks-development/ui/shared-picks-integration-qa.cjs`. Usa core/controlador/presenter reais e sessão/provider/hooks/painel falsos, com DraftStore real sobre storage em memória. Exercita preparo/popup síncrono, prova de identidade, 4+4+2, ACK perdido/retry, logout/erro com lookup tardio, mascaramento reentrante, seleção A→B→A, desconhecidos readonly, conflitos, parcial/zero, reload e lease substituído.

Não comprova popup/IME nativo, renderização real, Firebase/Auth/Rules ao vivo, HTTPS, quotas ou produção. O harness em nuvem deve usar a mesma API e depois o app candidato como substituição da entrada original, nunca como segundo motor. Configuração, contas, provisionamento e publicação são etapas externas. Backup autoral do novo namespace e seu estado sticky são responsabilidade dos hooks/backup separados; este arquivo não altera esses módulos.
