# Núcleo experimental de palpites compartilhados

Este diretório é uma implementação isolada, sem publicação, SDK, rede, DOM ou acesso implícito a armazenamento. Não substitui `app.js`, `prediction-storage.js` nem o histórico local v2. Os dados da QA são artificiais. Não existem contas, credenciais ou backend provisionados por este núcleo.

## Integração mínima

```js
import {createSharedPicksClient} from './shared-picks-core.js';

const client = createSharedPicksClient({
  provider,                        // contrato abaixo
  fixtureIds,                      // catálogo COMPLETO da sala, IDs exatos
  draftStore,                      // recomendado: adaptador durável síncrono
  timeoutMs: 15000,
  maxPatches: provider.maxPatches   // opcional; usa capability ou 100
});

const stopRendering = client.subscribe(view => render(view));
await client.open({roomId, identity});
client.setDraft(matchId, [0, 2]);   // só conta autenticada atual, sem envio
const result = await client.save([matchId]); // gesto explícito de salvar

// Apenas depois de Auth + vínculo confiável UID → participante:
await client.setIdentity({uid: verifiedUid, participantId: 'carlinhos'});
await client.setIdentity(null);    // público; conserva rascunhos privados

// Cleanup: não envia, não remove dados remotos e não apaga rascunhos.
stopRendering();
client.close();
```

`identity` é `null` ou exatamente `{uid, participantId}`. Os únicos IDs são `carlinhos` (Carlinhos) e `tiba` (Tiba). Escolher um nome na interface não autentica ninguém. O adaptador de Auth deve usar o usuário Google verificado e um vínculo administrado no backend. O cliente valida formato e restringe suas operações; isso não implementa autorização de servidor.

`fixtureIds` é um array único, não vazio, com até 10.000 IDs, de todas as partidas da sala. Não passe apenas a rodada visível. O catálogo não muda durante a vida do cliente. Para trocar catálogo, faça cleanup e crie outro cliente; mantenha o mesmo `draftStore` e preserve arquivos locais inválidos para recuperação.

IDs são strings exatas já compatíveis com o app:

- `brasileirao:2026:cbf:901001` (exemplo artificial);
- `premier-league:2026:espn:90000000001` (exemplo artificial);
- `libertadores:2026:final:qa-home-qa-away` (exemplo artificial).

IDs numéricos, aliases, espaços, transformação para outro ID e `legacy:*` não entram automaticamente. O backend também deve ter catálogo autorizado. Nunca envie fixtures artificiais da QA a uma sala real.

## Métodos e resultados

| Método | Comportamento |
| --- | --- |
| `open({roomId, identity = null})` | Promise; assina e carrega a sala. Troca de sala/inicialização gera nova época para descartar callbacks antigos. |
| `setIdentity(identity)` | Promise; reconecta a sala atual em nova época. Não remove rascunhos anteriores. |
| `setDraft(matchId, score)` | Síncrono; grava somente rascunho próprio. Aceita cada valor `null` ou inteiro de 0 a 99. |
| `save(matchIds?)` | Promise; salva explicitamente os rascunhos selecionados, ou todos quando omitido. Uma transação, sem divisão ou truncamento oculto. |
| `retry()` | Promise; repete exatamente o envelope pendente, incluindo mutationId, expectedRevision e scores originais. |
| `resolveConflict(matchId, 'keep-local')` | Mantém score local e, por decisão explícita, usa a revisão remota atual como nova base. Exige depois outro `save`. |
| `resolveConflict(matchId, 'use-remote')` | Descarta apenas aquele rascunho, por decisão explícita. |
| `getView()` | Cópia defensiva do estado atual; shape abaixo. |
| `subscribe(listener)` | Notifica imediatamente e nas mudanças; retorna unsubscribe. Falhas do listener são isoladas. |
| `close()` | Cleanup síncrono da assinatura; não apaga rascunhos em memória ou no adaptador. |

Um resultado normal é `{ok: true}` ou `{ok: false, code}`. Configuração, identidade ou sala malformada causam `TypeError` (Promise rejeitada em `open`/`setIdentity`). Erros esperados de operação retornam `code`, incluindo:

- `readonly`, `closed`, `server-not-loaded`, `nothing-to-save`, `invalid-draft`, `invalid-selection`;
- `incomplete-score` com `matchIds`: há placar parcial selecionado. Nenhum registro é enviado. Os parciais continuam locais; selecionar explicitamente só os completos é permitido;
- `batch-too-large` com `maxPatches`: nenhum registro é enviado. A UI pode oferecer lotes explícitos; não afirmar atomicidade de vários lotes;
- `conflict`: conserva rascunho e exige resolução explícita, sem sobrescrita automática;
- `already-saving` ou `retry-required`: uma mutação original ainda aguarda resposta certa;
- `commit-unconfirmed`, `commit-timeout`, `invalid-acknowledgement`: não comprovam que o servidor rejeitou a mutação. Conservam pedido e rascunhos para `retry`;
- `forbidden`, `invalid`, `closed` em resposta confirmada do backend: rejeição definitiva, preservando rascunho;
- `revision-exhausted`, `invalid-mutation-id`, `mutation-id-unavailable`.

Par compartilhável é `[inteiro, inteiro]` ou `[null, null]` para limpar explicitamente, sem deletar o registro nem zerar a revisão. `[null, 2]` e `[0, null]` são rascunhos válidos, mas não dados públicos. Zero nunca é convertido em ausência.

## View para UI

```js
{
  version: 1,
  roomId: 'sala-configurada',         // null quando fechado
  identity: {uid, participantId},    // ou null; fornecida pelo Auth adapter
  participants: [{id:'carlinhos',name:'Carlinhos'}, {id:'tiba',name:'Tiba'}],
  maxPatches: 8,                     // exemplo; capability do provider
  sequence: 4,                      // ordem LOCAL do stream; -1 antes da carga
  hasServerSnapshot: true,
  connection: 'online',              // loading | online | error | closed
  error: null,                      // diagnóstico de carga/assinatura/snapshot
  records: [{participantId,matchId,revision,score}],
  predictions: { [matchId]: {carlinhos: [0,2], tiba: [1,1]} },
  drafts: [{matchId,score,baseRevision,generation,conflict:null}],
  pending: {mutationId,matchIds,inFlight,error}, // ou null
  saveStatus: 'saved',
  draftPersistence: 'persisted',     // persisted | memory-only | failed
  draftError: null,
  lastSaved: {mutationId,matchIds}    // ou null; somente ack confirmado
}
```

`predictions` e `records` contêm apenas o remoto confirmado conhecido. Rascunhos não são mesclados silenciosamente nessa tabela. `drafts` expõe somente o UID, participante e sala ativos; usuário público vê array vazio. Um conflito contém `{baseRevision, remote: recordOuNull}`.

`saveStatus` é `readonly`, `loading`, `ready`, `draft`, `saving`, `retry-required`, `conflict` ou `saved`. Somente `saved` admite a mensagem **“Salvo para todos”**, porque é produzido a partir de ack de servidor validado. Um echo de realtime, cache local, promessa iniciada ou escrita no rascunho não basta. A interface deve mostrar também `connection` e `draftPersistence`: `memory-only`/`failed` não permitem prometer que um rascunho sobreviverá ao fechamento/reload do processo. O retorno `save().ok` confirma a geração enviada; a mensagem atual deve derivar da view, pois uma nova edição local ou outro dispositivo pode já ter produzido outra geração/conflito.

Durante envio, novas edições ficam em outra geração local. O ack da geração anterior não descarta a mais nova. Se outra aba do mesmo participante já alterou o registro depois daquela mutação, o ack antigo não substitui o remoto mais novo e o rascunho continua em conflito. Participantes diferentes usam registros e revisões distintos.

## Contrato provider congelado

O provider é injetado. Seus métodos usam a sessão autenticada real do SDK, não um UID enviado no patch:

```js
provider.maxPatches = 8; // capability opcional, 1..100
provider.load({roomId}) -> Promise<Snapshot>
provider.subscribe({roomId}, onSnapshot, onError) -> unsubscribeFunction
provider.commit(Request) -> Promise<Ack | ConfirmedRejection>
```

O provider deve usar `this` normalmente ou closures. `subscribe` devolve cleanup síncrono; não uma Promise. O cliente assina antes da carga para evitar lacuna de eventos. O adaptador deve coordenar `load` e subscription, entregar snapshots completos e preservar monotonicidade por registro. Não publicar snapshot agregado pela metade quando duas colunas são carregadas por queries separadas.

### Snapshot completo confirmado

```js
{
  version: 1, roomId, sequence,
  participants: [{id:'carlinhos',name:'Carlinhos'}, {id:'tiba',name:'Tiba'}],
  records: [{participantId,matchId,revision,score}],
  serverConfirmed: true
}
```

`sequence` é um contador inteiro seguro, não negativo, **local ao provider/stream**. Serve somente para ordenar entregas. Não é uma revisão de documento da sala, não precisa de gravação no servidor e não deve causar contenção global. As entregas de `load`, subscription e snapshot de conflito devem usar o mesmo contador. Um novo cliente/época pode reiniciar o contador.

Cada `record.revision` é inteiro seguro positivo e independente de `sequence`. Não há revisão global em ack, storage da sala ou transação. Não há registros duplicados, participantes extras, partidas fora do catálogo ou scores parciais. O formato tem somente os campos mostrados. A ordem do roster/records não importa.

O cliente descarta sequence anterior e callbacks de sala/identidade antigas, rejeita dados alterados sob a mesma sequence e não permite remover/regredir registros já conhecidos. Limpeza de palpite é `[null,null]`, não delete. Eventos locais de escrita pendente e cache não devem chegar como `serverConfirmed:true`. No Firestore, a confirmação deve considerar origem de servidor e ausência de pendingWrites; use transações/leituras de servidor, sem promover uma escrita offline para confirmação.

### Mutação transacional por participante

```js
{
  version: 1, roomId, participantId, mutationId,
  patches: [{matchId, expectedRevision, score}]
}
```

`mutationId` é uma string única de 8 a 128 caracteres `[A-Za-z0-9_-]`, começando em alfanumérico. O default usa `crypto.randomUUID`; outra geração única pode ser injetada. Ausência de registro usa `expectedRevision:0`; atualização usa a revisão observada antes do pedido. O SDK não pode rebasear essa revisão dentro do retry automático de uma transação. A lista inteira é atômica: qualquer revisão divergente aborta todos os patches. Nunca enviar/replace de `state`, `predictions`, roster, resultados reais, escalações ou outra coluna.

O servidor precisa autorizar UID → participante → sala, conferir catálogo, limite de patches, números e campos, verificar todas as revisões e só então atualizar cada registro para `expectedRevision + 1`. Timestamp de atualização deve vir do servidor e pode ficar privado ao adapter; ele não faz parte do shape normalizado do núcleo.

Repetir o mesmo mutationId e mesmo envelope deve recuperar o resultado original sem executar de novo. Reusar ID com conteúdo diferente deve ser rejeitado. Para manter essa propriedade mesmo depois de outra aba alterar o registro, a implementação deve guardar receipt privado por sala/UID/mutationId, atomicamente com os patches, sem contador/documento global. O armazenamento de receipts exige política de retenção que não expire pedidos pendentes suportados. Dedupe só por mutationId no registro atual é mais limitado: depois de escrita posterior não recupera o ack original e deve reportar conflito seguro; não pode fingir receipt confirmado.

### Ack e rejeições

```js
// Apenas após confirmação de servidor, inclusive retry idempotente:
{ok:true,serverConfirmed:true,roomId,participantId,mutationId,
 records:[{participantId,matchId,revision,score}]}

// Conflito: prova de rejeição da transação inteira + snapshot de servidor atual:
{ok:false,serverConfirmed:true,roomId,participantId,mutationId,
 code:'conflict',snapshot:Snapshot}

// Rejeição definitiva comprovada:
{ok:false,serverConfirmed:true,roomId,participantId,mutationId,
 code:'forbidden' /* ou 'invalid', 'closed' */}
```

Ack deve conter exatamente os registros solicitados, cada um com a própria identidade, score e revisão `expectedRevision+1`. Não há snapshot inteiro nem revisão global no ack. Dados de servidor/SDK podem ser mapeados internamente pelo provider, mas não acrescente campos ao envelope normalizado. Exceções de rede, timeout e resultado ambíguo devem rejeitar a Promise; nunca inventar uma rejeição definitiva. O cliente não cancela uma mutação remota já enviada ao trocar de sala/conta: ignora sua resposta antiga e conserva o envelope para recuperação idempotente quando a conta correta retornar.

## DraftStore separado da aplicação v2

```js
draftStore.read({roomId,participantId,uid}) -> null | LocalBucket
draftStore.write({roomId,participantId,uid,value:LocalBucket}) -> true

LocalBucket = {
  version:1, roomId, participantId, uid,
  drafts:[{matchId,score,baseRevision,generation}],
  pending:null | {
    request:Request,
    generations:[{matchId,generation}]
  }
}
```

Os métodos são síncronos. `write` deve confirmar a própria gravação e retornar literalmente `true`; erro, Promise ou outro retorno marca falha de durabilidade. Namespace obrigatório contém **UID + participante + sala**, com encoding não ambíguo; uma conta Google diferente não recebe rascunhos anteriores mesmo se declarar o mesmo participante. As três dimensões também são validadas dentro do valor. Não alterar `catimba:v2` nem seus backups/IDB. Não implementar fallback que copie palpites locais antigos para a nuvem sem escolha explícita do usuário.

O bucket salva envelope pendente antes da rede. Após falha, conserva mutationId, scores e revisões originais para retry inclusive após restart. Uma edição nova não altera esse envelope. Dados locais inválidos não são ativados nem sobrescritos automaticamente; a cópia original fica para recuperação. Falha de leitura bloqueia writes automáticos naquele bucket. Falha de escrita conserva dados em memória e sinaliza `failed`.

Sem adaptador, o núcleo mantém rascunhos só em memória e informa `memory-only`. `close`, signout e mudança de sala não os apagam dentro dessa instância; reload/processo novo não está coberto sem armazenamento durável. O storage local não é um mecanismo de sigilo contra outra pessoa que controla o mesmo perfil do navegador.

## Validação e limites

Execute, da raiz do repositório:

```text
node output/shared-picks-development/core/shared-picks-core-qa.cjs
```

A QA usa dois clientes e um servidor transacional em memória independente, com vínculo UID→participante, receipts, download de nenhum dado e nenhuma conexão externa. Exercita concorrência entre colunas e entre partidas, conflito no mesmo registro, atomicidade, ack perdido, retry idempotente, restart, edição em voo, ack antigo, timeout, readonly, identidade falsificada, UID isolado, dados inválidos, ordem de snapshots, sala antiga, parciais/zero/null e falha de armazenamento. Isso valida o motor e o contrato, não comprova regras Firestore, autenticação Google real, quota, disponibilidade, latência ou implantação. Backend e UI precisam QA próprias e de integração antes de publicação.
