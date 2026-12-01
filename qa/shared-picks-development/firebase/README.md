# Firebase compartilhado — candidato isolado

Estes arquivos não estão ligados ao portal, não criam projetos ou contas, não alteram DNS e não publicam serviços. A integração só deve ser ativada depois de provisionar o projeto Spark, publicar regras verificadas e testar duas contas reais autorizadas. O frontend continua no GitHub Pages; Registro.br e o domínio atual permanecem como estão.

## Contrato de execução

SDK Web modular fixado em **13.4.0**. `firebase-adapter.js` não importa Firebase e recebe `sdk`, `db` e `auth` por injeção; isso permite QA Node sem rede. `firebase-sdk-loader.js` só busca os três módulos oficiais App/Auth/Firestore quando `loadPinnedFirebaseSdk()` é explicitamente chamado. Não carrega Analytics, Functions, Storage ou serviços pagos.

```js
const sdk = await loadPinnedFirebaseSdk();
const {provider, session} = initializeCatimbaFirebase({
  sdk, firebaseConfig, fixtureIds, timeoutMs: 15000
});
```

`firebaseConfig` aceita somente os quatro identificadores públicos do app Web: `apiKey`, `authDomain`, `projectId`, `appId`. `authDomain` deve ser `<projectId>.firebaseapp.com`. Isso não é uma credencial administrativa. Não inserir JSON de service account, token GitHub, client secret OAuth, segredo SMTP ou chave de servidor no frontend. Não escolher o domínio Catimba como `authDomain`: GitHub Pages não serve o handler Firebase `/__/auth/`.

O factory deve ser usado como singleton. Ele não monta UI nem interfere em dados locais. O adaptador aceita somente IDs canônicos da lista completa de fixtures do contexto; a mesma partida deve estar cadastrada no room correspondente no servidor. A versão inicial deve provisionar `brasileirao-2026` e os IDs aprovados `brasileirao:2026:cbf:*`. A expressão `*` é uma descrição dos IDs, nunca uma autorização curinga. Novas competições e temporadas exigem provisionamento de seus próprios rooms e fixtures.

## Autenticação Google

`createFirebaseGoogleSession({sdk,auth,db,timeoutMs})` retorna:

| Método | Resultado |
| --- | --- |
| `getIdentity()` | Promise com `{uid,participantId}` verificado no servidor; `null` somente quando Auth terminou de recuperar a sessão e não há usuário |
| `prepareSignIn()` | Prepara persistência local antes de habilitar o botão; Promise compartilhada, com nova tentativa se falhar |
| `getSignInStatus()` | Retorna `{status:'unprepared'|'preparing'|'ready',canSignIn:boolean}`; apenas ready habilita Entrar |
| `signIn()` | Com preparação concluída, abre Google popup sincronicamente no clique, consulta vínculo e retorna identidade verificada |
| `signOut()` | Encerra somente Firebase Auth; não limpa palpites, rascunhos, filas ou backups |
| `subscribeIdentity(next,onError,onStatus)` | Observa Auth, emite barreira síncrona de conta, resolve associação e retorna unsubscribe; os três callbacks são obrigatórios |

Conta sem vínculo, vínculo inativo e vínculo malformado geram erro com `code:'forbidden'`; nenhuma conta recebe participante automaticamente. Falha de rede, armazenamento ou recuperação gera erro, não `null`. A UI deve conservar a identidade/cópia local anterior até lidar explicitamente com o erro e nunca interpretar falha temporária como ordem para apagar dados.

`onStatus({status})` usa `checking`, `ready`, `signed-out` e `error`. Ao receber mudança de conta, o observer chama **checking sincronicamente, antes de aguardar o vínculo**. A UI deve nesse callback bloquear edição e ocultar a área privada da conta anterior (`core.setIdentity(null)` como barreira temporária conserva os buckets de rascunho). `ready` é informativo; só reativar a conta quando `next(identity)` trouxer o vínculo verificado. Em `error`, continuar somente leitura e conservar pendências; erro não é logout. `signed-out` precede `next(null)` de logout real. Um epoch impede lookup de B pendente de aparecer depois de logout ou troca para C. Sem o callback de status, `subscribeIdentity` rejeita a chamada.

Durante a inicialização da UI, aguardar `session.prepareSignIn()` antes de habilitar Entrar. O handler do clique deve chamar `session.signIn()` diretamente, sem outro await anterior. `signIn` chama o SDK de popup na mesma pilha síncrona, antes do primeiro await, para preservar a ativação do usuário também no Safari. Sem preparação concluída, rejeita `auth-not-prepared` e não abre janela depois: preparar e aguardar um novo clique explícito. Só usa GoogleAuthProvider, sem escopos adicionais, SMTP ou redirect. Se o popup for bloqueado/cancelado, oferecer nova tentativa conservando o rascunho. A persistência de Auth vale por origem, depende do navegador e não substitui a persistência dos palpites. O SDK atual pode usar memória quando o armazenamento não está disponível; não prometer login permanente.

## Provider para o núcleo

`createFirebaseSharedPicksProvider({sdk,db,auth,fixtureIds,timeoutMs})` retorna `load`, `subscribe`, `commit` e `maxPatches:4`.

```text
load({roomId}) -> Promise<snapshot>
subscribe({roomId}, next, onError) -> unsubscribe
commit({version:1,roomId,participantId,mutationId,patches}) -> Promise<ack>
patch = {matchId,expectedRevision,score:[home,away]}

snapshot = {
  version:1,roomId,sequence,participants,records,serverConfirmed:true
}
record = {participantId,matchId,revision,score:[home,away]}

ack sucesso = {
  ok:true,serverConfirmed:true,roomId,participantId,mutationId,records
}
ack conflito = {
  ok:false,serverConfirmed:true,roomId,participantId,mutationId,
  code:'conflict',snapshot
}
ack rejeição confirmada = {
  ok:false,serverConfirmed:true,roomId,participantId,mutationId,
  code:'forbidden'|'invalid'|'closed'
}
```

`sequence` é um contador **local do provider por room**, compartilhado entre load e subscribe. Nenhum documento de revisão global é escrito no backend. A revisão que controla concorrência é a de cada partida+participante.

`load` usa exclusivamente `getDocFromServer`/`getDocsFromServer`. `subscribe` acompanha metadado público e as duas colunas, sem emitir snapshot até confirmar as três fontes. Eventos `fromCache` ou `hasPendingWrites` são ignorados. O merge por registro nunca troca uma revisão mais nova por uma antiga; mesma revisão com conteúdo divergente falha. A lista completa dos registros conhecidos de ambos os participantes compõe cada emissão. Como clientes não podem excluir registros, desaparecimento ou exclusão administrativa não faz parte deste protocolo: uma restauração/limpeza administrativa exige planejar nova versão/contexto e não apagar documentos sob sessões ativas.

Leitura pública requer `published:true`, `schemaVersion:1` e `enabled` booleano; tanto `true` quanto `false` são válidos para ler. Um campeonato publicado com `enabled:false` mantém as duas colunas arquivadas acessíveis por load e subscribe, mas novos commits retornam `closed`. `published:false` continua inacessível. Somente gravações novas exigem `enabled:true`; replay de receipt já confirmado não modifica a tabela arquivada.

O unsubscribe remove os três listeners; timeout inicial e erro de listener encerram a assinatura. A UI deve informar perda de conexão; não declarar que um listener está sempre atualizado depois de uma interrupção. `serverConfirmed` de snapshot é confirmação de leitura, não um recibo de gravação da fila local.

`commit` valida o request antes de rede, aguarda recuperação de Auth e usa uma única transação. Primeiro lê receipt; se novo, lê room, vínculo e todos os próprios registros antes de qualquer escrita. Valida as revisões esperadas originais em cada retry, escreve os registros e o receipt privado no mesmo commit. Outro participante usa documentos distintos. Conflito não rebaseia nem sobrescreve silenciosamente.

Timeout, erro de transporte ou mudança de conta pode ocorrer depois de o servidor gravar. Nesses casos a Promise rejeita e a fila local deve conservar o request original, inclusive `mutationId`, scores e revisões esperadas. Não transformar timeout em sucesso ou gerar outro ID para um retry incerto. A Promise resolvida de `runTransaction`, ou a leitura transacional do receipt privado correspondente, é a confirmação usada no ack; eventos locais de listener nunca a substituem.

Receipt permite repetir a operação original mesmo depois de outra aba editar os mesmos registros. A resposta recuperada contém as revisões originais; o núcleo não deve rebaixar os registros remotos mais recentes. Reutilizar o mesmo mutationId com payload diferente retorna `invalid`, sem escrever.

Local drafts podem conter pares incompletos; servidor e provider aceitam apenas dois inteiros de 0 a 99 ou `[null,null]`. O núcleo deve rejeitar incompletos antes de enviar. `[null,null]` é registro explícito sem palpite, não delete.

## Documentos e autorização

```text
privateConfiguration/ownership
  ownerUid                         // administrativo; nenhum acesso de cliente

privateMembers/{uid}
  participantId, active            // próprio get; sem list/write de cliente

rooms/{roomId}
  published, enabled, schemaVersion // nenhum ownerUid/email; sem list/write

rooms/{roomId}/fixtures/{matchId}
  cadastro público aprovado        // read-only no cliente

rooms/{roomId}/predictions/{participantId}/matches/{matchId}
  home, away, revision, mutationId, updatedAt

rooms/{roomId}/mutationReceipts/{uid}/operations/{mutationId}
  participantId, recordIds, patches, createdAt
  patch = {matchId,home,away,expectedRevision}
```

Todos os paths não concedidos são negados. Cada escrita requer UID autenticado com vínculo ativo para o participante do path, room publicado/habilitado/schema1, fixture existente **naquele room**, campos exatos e timestamp igual a `request.time`. Criação exige revision1; atualização exige anterior+1. Deletes são proibidos. A conta desconhecida pode conseguir autenticar-se no Google, mas continua sem qualquer permissão de edição.

O vínculo inicial é feito pelo administrador na Console após conferir os dois UIDs reais. Não há solicitação, botão de aprovação ou autoinscrição nesta etapa. O próprio usuário não pode trocar vínculo nem ativar-se. Público recebe apenas IDs dos participantes, placares e metadados de operação; nunca UID/e-mail em palpites.

Receipt aceita apenas create, pelo próprio UID ativo, com campos exatos, IDs únicos, de1a4patches e `createdAt==request.time`. Cada patch deve corresponder a `getAfter` do registro, incluindo mutationId, revisão e timestamp da mesma requisição. Reciprocamente, cada registro exige `getAfter` do receipt novo que o inclui. Isso bloqueia receipt fabricado sem linhas, linhas extras fora do receipt e receipt alegando uma linha antiga. Receipt antigo não pode ser modificado, removido nem reutilizado para nova escrita. Mesmo o próprio usuário não pode enumerar receipts; somente get por ID conhecido.

## Limite de lote e orçamento das Rules

**4partidas por transação** é um limite de segurança deliberado, não limite genérico do Firestore. Uma rodada10deve ser coordenada pela UI em4+4+2, por um clique, com progresso e confirmação de cada lote. Lotes já confirmados não são revertidos quando um posterior falha: mostrar a contagem real confirmada e conservar os restantes para retry. O provider não fraciona requests nem retorna sucesso parcial opaco. Não exigir seleção manual de quatro partidas.

Orçamento por operação: cada linha depende de member1+room1+fixture1+receipt1 = **4accesscalls**; o receipt de4depende de member1+room1+4linhas `getAfter` = **6accesscalls**, abaixo do máximo individual10. Na operação atômica inteira, os mesmos member/room/receipt são reutilizados:4fixtures+4linhas+member+room+receipt = **11paths dependentes** frente ao limite20.

Esse total pressupõe o cache de acessos repetidos do avaliador de Rules. Sem reuso entre operações, a conta bruta seria4×4+6=22. Além de accesscalls, o avaliador impõe limite de **1.000expressões**: o run real46656136856 passou19/20cenários e rejeitou o lote8por atingir esse limite de expressões, embora a estimativa de paths fosse19. O limite foi reduzido para4, com quatro slots explícitos de receipt, preservando ownership, scores, revisão, timestamps e validação atômica recíproca. Não inferir aceitação pelo cálculo ou mock: a nova suite mantém os mesmos20cenários e exige lote4aceito e5inteiramente negado. Nova execução real do emulador permanece gate obrigatório; não remover validações para fazê-la passar.

## Provisionamento humano (não executado)

1. Proprietário entra em sua conta Google e cria projeto **Spark**, sem ativar Cloud Billing/Blaze. Não é necessário iniciar free trial do Google Cloud ou cadastrar cartão.
2. Registra app Web, guarda só os quatro identificadores públicos e habilita Google Auth com e-mail de suporte. Adiciona `catimbafutebol.com.br` e, se usado, `www.catimbafutebol.com.br` aos domínios autorizados; ambiente local/origem antiga só se necessário e explicitamente autorizado.
3. Cria Firestore Standard em modo produção, escolhe a localização e publica `firestore.rules` pelo administrador. Nenhum deploy Functions/Storage/AppHosting.
4. Cadastra metadado público sem UID, owner administrativo privado, fixtures aprovadas e, após primeiro login real, as duas associações privadas. Dados sintéticos da suite não são dados de provisionamento.
5. Valida login, conta desconhecida negada, duas contas concorrentes e confirmação/readback em aparelhos distintos. Ativa UI só depois das Rules passarem e desse teste real.

Firebase CLI pode publicar Rules pela sessão administrativa autorizada; não gerar service account JSON para colocar no cliente. Instalação/deploy/contas reais estão fora desta entrega. Qualquer integração CI deve usar credencial administrativa só no ambiente seguro e separado dos artefatos públicos.

## QA

`node firebase-adapter-qa.cjs` usa SDK sintético com transações otimistas, acknowledgements perdidos e dados artificiais; não acessa navegador, rede nem Firebase. Verifica isolamento, cache/pending, receipt replay após edição posterior, expectedRevision imutável, timeout incerto, auth recovery, erros honestos e integração com o núcleo.

`firestore-rules.emulator.test.cjs` usa `@firebase/rules-unit-testing@6.0.0` e `firebase@13.4.0`, fixados no package isolado. Requer Node>=24.12.0. Recusa host diferente de localhost/127.0.0.1 e usa somente projectId `demo-catimba-shared-picks`; não admite endpoint de produção. Preparado para execução em runner isolado de nuvem, sem browser:

```sh
npm install --ignore-scripts
firebase emulators:exec --project demo-catimba-shared-picks --only firestore --config firebase.json "npm run test:rules"
```

O comando exige Firebase CLI previamente aprovado e Java compatível na imagem do runner. O lockfile pode ser gerado e fixado na integração. A configuração desliga a UI do emulador. Não trocar o ID demo por um projeto de produção. Só declarar as Rules atuais validadas depois de observar a execução real com lote4, lote5 e concorrência.

## Gratuidade e limites

Spark dispensa cartão; Google social login é opção gratuita. Firestore inclui1GiB,50milreads/dia,20milwrites/dia,20mildeletes/dia e10GiBegress/mês. Cada lote4novo escreve **5documentos** (4palpites+1receipt); uma rodada10em4+4+2escreve13documentos ao todo. Receipts crescem com o histórico. Readbacks, listeners, reaberturas e leituras usadas pelas Rules consomem quota, inclusive visitantes da tabela pública. Escutar só o contexto necessário, desmontar listeners e acompanhar uso. Projeto Spark pode parar de atender quando atingir limites, sem que isso permita apagar pendências locais.

Não habilitar Blaze, Functions, AppHosting, backups gerenciados, PITR ou outros recursos pagos para esta função. Exportação/backup próprio continua necessário; este adaptador não fornece backup gerenciado nem recupera dados históricos perdidos. App Check pode ser avaliado como defesa adicional contra abuso; não substitui ownership e não está ativado por este código.

Fontes oficiais verificadas em01/12/2026:

- [Firebase Spark e billing](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Quotas Firestore](https://firebase.google.com/docs/firestore/quotas)
- [Condições, limites e cache das Rules](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Transações e getAfter](https://firebase.google.com/docs/firestore/manage-data/transactions)
- [Listeners e confirmação](https://firebase.google.com/docs/firestore/query-data/listen)
- [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin)
- [Redirect e third-party storage](https://firebase.google.com/docs/auth/web/redirect-best-practices)
- [Persistência do Auth](https://firebase.google.com/docs/auth/web/auth-state-persistence)
- [SDK13.4.0](https://firebase.google.com/support/release-notes/js)
- [Package oficial Rules Unit Testing6.0.0, peerFirebase13 e Node24.12](https://github.com/firebase/firebase-js-sdk/blob/main/packages/rules-unit-testing/package.json)
- [Segurança das chaves e deny-by-default](https://firebase.google.com/support/guides/security-checklist)
- [Emulator e Rules unit testing](https://firebase.google.com/docs/firestore/security/test-rules-emulator)
