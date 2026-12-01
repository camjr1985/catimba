# Painel de palpites compartilhados — apresentação isolada

Preparado em staging, sem integração ou publicação. Não importa core, Firebase,
Auth, configuração, rede ou armazenamento. Os callbacks são pedidos ao adapter;
resolver uma Promise, retornar `{ok:true}` ou clicar nunca confirma salvamento.
QA Node usa DOM/callbacks artificiais; responsividade real aguarda QA em nuvem.

## API

```js
const panel = mountSharedPicksPanel(container, {
  onSignIn, onSignOut, onSave, onRetry, onResolveConflict,
  describeMatch // opcional: matchId => nome público da partida (string)
});
panel.render(model);
panel.destroy(); // ignora respostas tardias; não cancela envio externo nem apaga drafts
```

Retorno também expõe `element`. Carregar `shared-picks-ui.css` junto do componente.
Não há efeitos externos no mount/render/destroy. Sem `onSignIn`, a entrada fica
desabilitada com mensagem de indisponibilidade, sem simular serviço pronto.

## Modelo de apresentação fechado para o adapter

```js
{
  account: {
    state: 'verified', // signed-out | authorizing | checking | error | unassigned | verified
    identityId: 'carlinhos', // somente carlinhos ou tiba, após vínculo confiável
    sessionId: 'opaque-auth-epoch',
    serverVerified: true,
    email: 'conta@exemplo.test' // opcional, texto próprio da conta Google atual
  },
  round: {
    id: 'brasileirao:2026:37',
    competitionId: 'brasileirao', season: '2026',
    label: '37ª rodada', competitionLabel: 'Brasileirão 2026',
    provisioned: true // false explícito informa rodada indisponível e oculta o envio
  },
  sync: {
    identityId: 'carlinhos', sessionId: 'opaque-auth-epoch',
    roundId: 'brasileirao:2026:37',
    phase: 'pending', // idle | pending | saving | confirmed | recovered | offline | retry-pending | conflict | error
    coreSaveStatus: 'draft', // copiar a view.saveStatus atual; nunca inferir de result.ok
    canSaveCurrentRound: true, // capability verificada de core/controlador, baseline carregada
    canRetryCurrentRound: false, // canRetry OU canRecoverPending da rodada atual
    pendingVisible: 10, pendingOther: 2, // inteiros >=0; null/ausente = não conferido
    pendingOutsideRound: false, // envelope pendente pertence a outra rodada
    pendingRoundLabel: '', // opcional, rótulo público vindo do catálogo
    draftRevision: 'opaque-current-generation', // string <=50000 chars ou inteiro >=0
    localPersisted: true, // somente se draftPersistence==='persisted'
    requestId: '', // mutation/envelope pendente original, se houver; retry não cria outro
    actionId: '', // pode ecoar o actionId do último callback para finalizar estado de UI
    operationId: '', // ID do grupo de envios da rodada, fornecido pelo controlador
    operationSettled: false, // controlador concluiu; não há envio/ACK incerto nesse grupo
    progress: {confirmed:0, total:10, pending:10}, // ACKs validados, confirmed+pending===total
    ack: null,
    conflicts: [],
    errorCode: '' // código normalizado, nunca erro bruto/stack
  }
}
```

O adapter seleciona partidas pelo catálogo e rodada; a UI não consulta DOM,
texto de busca ou placares para decidir o conjunto. Só Brasileirão 2026 está
habilitado. Outra competição/temporada mantém salvar/conferir desabilitados,
explicando o escopo. O botão sempre significa **somente a rodada visível**.
Pendências de outras rodadas aparecem separadamente e não entram nesse clique.

As duas capabilities são explícitas e **false quando ausentes**. O presenter as
calcula cruzando UID/sessão/sala/seleção, baseline de servidor e controlador.
Conflito global do core em outra rodada não impede salvar uma rodada atual sem
conflito quando `canSaveCurrentRound:true`. Conflito visível, revisão inválida,
envio em curso, offline, erro ou pending de outra rodada continuam bloqueando.
Sem baseline, Save e Retry ficam indisponíveis mesmo com callback instalado.
O token de revisão é opaco e pode representar a serialização das dez gerações
da rodada; não compartilha o limite de200 chars dos IDs e nunca aparece no DOM.

`sessionId` é uma época opaca de Auth, vinculada ao UID real pelo adapter, e deve
ser novo após `checking`, erro de verificação, troca de conta ou logout.
`serverVerified` só pode vir do vínculo administrado no backend. Isso não é uma
barreira de segurança: provider/Rules precisam autorizar o UID real. Não existe
seletor que conceda o papel Carlinhos/Tiba. Campos de SDK não pertencem a este
modelo; o adapter traduz a prova validada de core/controlador para estes campos.

Sync só é exibido se identidade + sessão + rodada coincidirem. Checking/error,
logout, troca de identidade e scope sem vínculo limpam imediatamente contagens,
progresso e conflitos do DOM. Sessões aposentadas não são reexibidas por um render
tardio, mesmo após outra conta entrar. Isso não apaga buckets do núcleo.

### Confirmação de grupo

```js
sync.phase = 'confirmed';
sync.coreSaveStatus = 'saved';
sync.pendingVisible = 0;
sync.pendingOther = 0;
sync.operationId = 'round-operation-1';
sync.operationSettled = true;
sync.progress = {confirmed:10,total:10,pending:0};
sync.ack = {
  serverConfirmed: true, // somente ACKs validados do grupo inteiro
  identityId: 'carlinhos', sessionId: 'opaque-auth-epoch',
  roundId: 'brasileirao:2026:37', operationId: 'round-operation-1',
  draftRevision: 'opaque-current-generation',
  confirmedAt: '2026-12-01T12:00:00Z' // opcional; não faz parte da prova
};
```

A aparência de confirmado exige contexto atual, grupo completo, revisão local
atual, zero pendências e **coreSaveStatus==='saved'**. Realtime/cache, Promise,
ACK de outra conta/rodada, grupo incompleto ou ACK de geração anterior não bastam.
O core fornece a prova de servidor; o controlador agrega os ACKs do grupo.

Dez partidas podem ser enviadas em 8+2. A UI mostra “8 de 10 confirmados · 2
pendentes” sem afirmar atomicidade da rodada. Se o grupo foi confirmado mas há
pendências fora da rodada, mostra confirmação desse envio sem aparência de
“tudo salvo”. Uma edição nova durante envio continua pendente. Ao terminar a
operação, o adapter renderiza `phase:'pending'`, `coreSaveStatus:'draft'`, revisão
atual, `operationSettled:true` e o `actionId` daquele pedido; o próximo clique
pode enviar essa geração. A correlação de término libera a espera da UI, mas
**não produz confirmação**. Isso também vale para término com pendência/conflito
fora da rodada, bloqueio de parcial ou nada a salvar. Só a prova completa acima
autoriza a aparência de confirmado; terminar uma operação não é salvar tudo.
Não usar apenas `save().ok` para produzir esse estado.

Após reload, a confirmação de um envelope antigo não reconstrói o grupo 8+2.
Nesse caso renderizar `phase:'recovered'`: mensagem neutra “Envio anterior
confirmado. Confira os palpites que ainda precisam ser salvos”. O componente
ignora progress/ack/operationId nesse estado, sem confirmação genérica de rodada.
Drafts atuais continuam disponíveis para o próximo clique, conforme o core.

Se `core.pending` pertence a outra rodada, passar `pendingOutsideRound:true` e,
quando conhecido, `pendingRoundLabel`. Salvar e Retry atuais ficam desabilitados
e a mensagem pede selecionar essa rodada no seletor existente. Nenhum envelope
de outra rodada é enviado silenciosamente; não há callback nova obrigatória.

### Conflitos

```js
sync.phase = 'conflict'; sync.coreSaveStatus = 'conflict';
sync.conflicts = [{
  id:'conflict-1', matchId:'brasileirao:2026:cbf:901001',
  identityId:'carlinhos', sessionId:'opaque-auth-epoch',
  roundId:'brasileirao:2026:37',
  label:'Mandante × Visitante', local:[0,2], saved:[1,1],
  serverRevision:4
}];
```

Cada conflito também carrega seu vínculo; linha fora do contexto não é mostrada
e mantém o painel em revisão. As escolhas são explícitas. `keep-local` deixa o
draft pendente para outro salvar; `use-remote` descarta só aquele draft. Nenhuma
escolha chama onSave automaticamente nem recebe aparência de confirmação online.

## Callbacks

Todos recebem `actionId` opaco da UI, para correlação; **não é mutationId**.
O bridge deve repassar esse mesmo actionId no modelo da operação correspondente,
inclusive em término sem ACK. Um actionId de outra operação não libera a espera.

- `onSignIn({provider:'google',actionId})`.
- `onSignOut(context)`: continua acionável durante um save pendente; dados privados
  somem antes da callback, sem cancelar a transação externa. Erro de saída não
  restaura o conteúdo; entrar/verificar em nova sessão pode reexibi-lo.
- `onSave(context)`: um pedido de salvar a rodada; o adapter captura a seleção
  catalogada e coordena 8+2. Nunca enviar outro participante/rodada escondida.
- `onRetry(context)`: conferir/resumir a operação pendente, preservando envelopes
  originais. Não interpretar actionId como autorização para gerar outra mutação.
- `onResolveConflict({...context,conflictId,matchId,serverRevision,choice})`, com
  choice `keep-local` ou `use-remote`, compatível com o núcleo.

Contexto: `{identityId,sessionId,roundId,draftRevision,pendingRequestId,actionId}`.
A UI não envia state, predictions ou scores em callbacks. Auth/Rules não podem
confiar em UID/papel fornecido pela UI. Erros de callback são mensagens genéricas.

Enquanto a callback está em voo, cliques repetidos não a duplicam. Depois de uma
callback de envio, o painel aguarda modelo autoritativo; “Conferir envio” é ação
explícita, não retry automático. O adapter deve renderizar fases de progresso e
terminais. Conflito resolvido localmente renderiza pending/idle; confirmado exige
a prova acima. Atualizações normais não chamam focus e reaproveitam botões de
conflitos por ID para manter foco/teclado em realtime.

## Verificação desta frente

```text
node output/shared-picks-development/ui/shared-picks-ui-qa.cjs
```

QA funcional com doubles somente. CSS usa tokens Catimba, controles de 44px e
grades que colapsam em telas estreitas. Matriz a renderizar em nuvem antes de
integrar/publicar: 180, 320, 390 e 1280px, três motores, teclado/foco e troca real
de Auth. Este componente preparado não certifica backend, Rules, conta Google,
persistência durável, conectividade ou fluxo online pronto.
