# Hooks candidatos do app — contrato para o bridge

Staging somente. `app-shared-picks.candidate.js` é uma cópia modificada do app
publicado (blob base `573bc8aa5e075e021f1ba822850e04b3a787faca`). Seus imports
continuam relativos à raiz como os de `app.js`; não importar esse arquivo de
staging como um segundo motor. O futuro build/QA substitui a entrada app na
fonte isolada. A produção permanece intocada.

## API fechada

Na **mesma instância** já carregada pelo portal:

```js
const hooks = app.getSharedPicksHooks();
hooks.getSelection();
hooks.getBackupStatus(); // {sharedAuthoringUnsupported:false} inicialmente
hooks.getCanonicalFixtures({competition,season}); // filtros opcionais; cópias
const stop = hooks.subscribeSelection(selection => onSelection(selection));

const lease = hooks.installSharedPolicy({
  fixtureIds: provisionedRoomFixtureIds, // catálogo inteiro, não só a rodada
  canEdit: ({participantId,matchId,contextId,selection}) => verifiedNow,
  onDraft: ({participantId,matchId,score,contextId,selection}) => {
    // Revalidar sessão/UID/sala/seleção. setDraft é síncrono e não envia.
    return client.setDraft(matchId, score);
  }
});

hooks.updateSharedPolicy(lease, {
  contextId: 'opaque-auth-and-selection-epoch',
  status: 'verified', // signed-out | authorizing | checking | error | unassigned | verified
  participantId: 'carlinhos', // apenas em verified; não concede direitos
  canEdit: true, // capability atual do presenter; a callback canEdit também revalida
  hasServerSnapshot: true,
  confirmedPredictions: presenter.confirmedPredictions,
  ownDrafts: presenter.ownDrafts // [{matchId,score}], somente UID/sala atuais
});
hooks.removeSharedPolicy(lease); // saída explícita do modo online, restaura local
stop();
```

`installSharedPolicy` invalida a política anterior e retorna lease opaco por
referência. `update/remove` de lease antigo retornam `false`, sem efeito. Instalar
começa em `checking`, bloqueando e escondendo drafts locais dos campos online.
Callbacks não recebem Firebase/SDK e não devem devolver Promise: `onDraft`
retorna `true` ou `{ok:true}` somente após `client.setDraft` síncrono. Seu stream
atualiza a política sincronamente; callback não confirma envio nem chama save.

`contextId` deve mudar em cada época de Auth e mudança de seleção do bridge,
inclusive A→B→A. O hook também invalida handlers a cada revisão de seleção.
Campos de Auth `checking/error/logout` devem chamar `updateSharedPolicy`
**antes de qualquer await**, com canEdit false e ownDrafts vazio. Não usar
`removeSharedPolicy` para logout: remover significa voltar deliberadamente ao
histórico local. O estado público continua sob política readonly.

A remoção explícita reconstrói os jogos e finais da seleção atual com todos
os participantes locais, incluindo convidados que não foram montados enquanto
a seleção estava no modo compartilhado. Essa reconstrução ocorre somente na
saída local; realtime continua fazendo patch sem recriar o campo ativo. Não
grava estado nem publica os palpites restaurados.

Nenhum método grava `state`, `catimba:v2`, histórico, snapshots, campeões,
campinhos ou resultados. Não há migração/importação automática ou envio. O
bridge precisa cruzar UID real com a sessão, core e sala; política de UI não é
autorização de servidor.

## Gate de backup da autoria nova

Após qualquer instalação válida, `getBackupStatus()` retorna
`{sharedAuthoringUnsupported:true}`. O sinal é sticky por toda a vida desta
instância do app, inclusive em `checking/error/logout`, depois de remove e sem
nenhuma chave localStorage. Não enumera identidades, placares ou drafts. O
prepare da migração deve recusar complete enquanto essa autoria não for coberta
pelo backup, pois pode existir apenas em memória. Este candidato não altera
domain-backup, não remove o gate unknown e não escreve um marcador em storage.

## Seleção e identidade

```js
{
  revision: 3, // muda com seleção ou conjunto de IDs canônicos, inclusive A→B→A
  competition: 'brasileirao', season: '2026', round: '38',
  matchIds: [/* TODA a rodada, sem filtro de busca */],
  fixtures: [/* cópias canônicas dessa seleção */]
}
```

`subscribeSelection` notifica imediatamente, depois de seleção/calendário/atalhos
mudarem; busca textual não muda revision nem matchIds. `getCanonicalFixtures`
exclui arquivos/legacy e preserva `game.id` exato. Um jogo CBF que recebe eventId
ESPN continua CBF. O catálogo do provider é completo e estável; a chegada de
calendário não o amplia nem recria o core automaticamente.

Allowlist desta primeira política: strings canônicas `brasileirao:2026:cbf:*` ou
`brasileirao:2026:espn:*`. Outras competições, anos, arquivos e IDs desconhecidos
não ganham edição. Um ID provisionado ainda não carregado só fica editável
quando existir fixture canônica real e estiver na seleção atual. Nenhuma busca
ou card do DOM decide o conjunto a salvar.

## Fontes e privacidade

- Campo próprio: draft da conta, quando existe; senão, confirmado da sala.
- Outros participantes: somente confirmado, em leitura. Convidados locais não
  são participantes da sala.
- Tabelas, comparação, ranking e resultados dos palpites: somente confirmados,
  sem misturar drafts nem preencher lacunas com histórico local.
- Realtime faz patch de campos/readouts e solicita atualização derivada; não
  chama renderGames/renderTitlePicks para cada emissão. Input próprio ativo ou
  em composição conserva elemento, texto, caret e foco até commit/blur.
- Troca de contexto/perda de direito é exceção de privacidade: ocultar draft e
  bloquear o input imediatamente, cancelar a composição antiga e invalidar seu
  callback; não esperar blur para esconder a conta anterior.
- Callbacks revalidam política, token, seleção, fixture e identidade; remover
  disabled pelo console não concede gravação. Finais/campeões fora do contrato
  ficam explicitamente locais/indisponíveis no painel compartilhado e também
  têm guardas de callback.
- O modo local legado permanece recuperável. Histórico/importação/backup e
  campinhos continuam identificados como locais, sem publicação automática.

## Validação desta frente

`node output/shared-picks-development/ui/app-shared-picks-hooks-qa.cjs`

QA funcional com o código candidato e doubles, sem SDK, backend, navegador local
ou escrita em produção. Renderização, IME nativo e bridge/core reais continuam
exigindo a execução isolada em nuvem antes de integração/publicação.
