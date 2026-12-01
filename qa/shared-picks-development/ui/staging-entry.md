# Entrada opt-in de staging — inativa

Estes três arquivos não ativam a feature, não alteram main e não publicam um
serviço. A configuração de staging gerada separadamente deve continuar com
`enabled:false`. Importar este módulo ou construir uma entry não monta UI,
não instala política, não consulta hooks/storage e não importa Firebase.
O import estático é somente do bootstrap local, sem trabalho de rede.

```js
const entry = createSharedPicksStagingEntry({
  config, // snapshot do schema fechado abaixo
  app, // MESMA instância já carregada pelo portal; legado é aceito se inativo
  container,
  storage,
  document, // opcional
  mountExperience, // opcional; bootstrap real por padrão
  loadFirebaseModule, // opcional; import dinâmico do loader congelado por padrão
  canChangeMode,
  invalidatePreparedBackup,
});

await entry.activate(); // somente um futuro handler explícito de opt-in
entry.useLocalMode();
entry.getState();
entry.destroy();
```

Com `enabled:false`, `activate()` resolve
`{ok:false,code:'feature-disabled'}` sem efeitos. `useLocalMode()` antes de
montar experiência retorna `{ok:false,code:'not-active'}`; não afirma que
removeu uma política. `activate()` após destroy retorna
`{ok:false,code:'destroyed'}`. Não existe ativação por query string.

`getState()` tem somente
`{enabled,phase,code,mode,hasExperience,destroyed}`. `phase` descreve a entrada
(`inactive`, `activating`, `ready`, `local`, `error`, `destroyed`); `mode` é
`not-started`, `local`, `shared` ou `unknown`. Nunca inclui Firebase config,
erros brutos, UID, conta, tokens, drafts ou detalhes de ACK. `ready` significa
apenas experiência preparada, não Google verificado nem envio confirmado.

## Configuração fechada

Aceita exatamente `{version,enabled,roomId,fixtureIds,firebase}`:

- `version:1`; `enabled` booleano; `roomId:'brasileirao-2026'`.
- Vinte IDs únicos do conjunto CBF 361–380 de Brasileirão 2026. A ordem da
  configuração é preservada, incluindo a ordem cronológica real do plano.
- `firebase` tem somente `apiKey`, `authDomain`, `projectId`, `appId`. Projeto
  exato `catimba-futebol`, domínio `catimba-futebol.firebaseapp.com` e formatos
  públicos de Web API key/appId. Não aceita admin, UID, token, flags ou extras.

Propriedades accessor, extras ocultos/símbolos e arrays incompletos são
recusados. O conteúdo é clonado e congelado, sem chamar getters do config.
Mudar o objeto original não habilita a entry nem troca projeto/catálogo.
Existe uma entry por referência do app; destroy libera essa reserva.

## Ativação, SDK e retries

Somente `activate` habilitado chama o bootstrap. O mount real instala sua
política readonly sincronicamente antes de qualquer await/SDK, ativando o sinal
sticky de backup. O loader recebe apenas room e IDs fechados. A entrada valida
novamente esse contexto, incluindo ordem e ausência de extras, antes do SDK.
Não importa outra instância do app.

O loader dinâmico padrão é `../firebase/firebase-sdk-loader.js`. Sua função
`loadPinnedFirebaseSdk` usa os três módulos oficiais da versão congelada
**13.4.0**. Depois, `initializeCatimbaFirebase` recebe o snapshot público e o
catálogo fechado. A entry não abre popup: o bootstrap prepara a sessão e a
entrada Google permanece uma ação explícita no painel.

Ativações simultâneas, inclusive uma chamada reentrante durante mount,
compartilham a Promise em andamento. A experiência já montada usa
`enterSharedMode`, não um segundo app/experiência. Promises de import/SDK são
memoizadas por entry. Uma falha antes de init pode ser tentada novamente por
nova ativação explícita; não há retry automático.

`initializeCatimbaFirebase` é síncrono e é tentado **uma única vez por entry**.
Se lançar, devolver serviço inválido ou devolver Promise inesperada, a falha
fica terminal nessa entry, inclusive se initializeApp já criou algo
parcialmente. Não se repete init para tentar consertar o app parcial. Recarregar
é a recuperação segura; uma nova entry não promete desfazer a instância
Firebase que o loader externo já tenha criado.

## Local, épocas e cleanup

`useLocalMode` só delega se há experiência. Apenas um resultado confirmado
`{ok:true,mode:'local'}` invalida a ativação em curso e anuncia modo local.
Durante import/SDK pendente, isso impede initialize/remount tardio. Reentrada
explícita pode aproveitar módulos já carregados, sem repetir init. Se já
inicializou com sucesso, o serviço continua em cache; usar local não faz logout
nem apaga/copía dados.

As verificações antes/depois de awaits cruzam a época da entry e a época
pública do bootstrap. Portanto, A→local→A nos próprios botões da experiência
também invalida uma tentativa antiga. Destroy reentrante em mount/import/init
não pode ressuscitar UI: um mount retornado depois de destroy recebe cleanup
readonly, sem signout. Uma vez iniciado init, não se desfaz SDK por revogação
reentrante; apenas se impede serviço/remount tardio na entry encerrada.

A prova exigida para importar/carregar/inicializar é uma experiência existente
em `mode:'shared'`, com época inteira válida e ainda atual. `getView` que lança,
modo ausente/desconhecido e época ausente/inválida bloqueiam a operação; não são
interpretados como compartilhado. O bootstrap real chama o serviço em microtask
depois de devolver a experiência. Falha de mount também invalida a época, para
um serviço eventualmente enfileirado por um mount parcial não executar SDK.
A mesma prova é reconferida ao terminar a preparação, antes de publicar
`experience-ready`; um retorno `ok` isolado não compensa modo/época ilegíveis.
Mount malformado com cleanup disponível recebe destroy readonly.
Cada montagem tem também um ticket privado do seu callback de serviço. Falha
ou destroy revogam esse ticket antes de liberar outra montagem, impedindo que
um callback enfileirado pela montagem falhada herde a época de uma ativação
posterior. Reentrada da mesma experiência preserva o ticket e exige época nova.

Limite conservador do bootstrap atual: se A→local→A ocorrer **antes de terminar
o loader antigo**, sua Promise de serviço ainda pode ser coalescida entre as
duas tentativas. Ambas são recusadas com initialize=0. Depois de a tentativa
revogada encerrar, uma nova ação explícita pode tentar novamente e inicializar
uma vez. Não há rebase silencioso, auto-retry ou liberação do readonly para
contornar esse intervalo. Uma regressão com o bootstrap real cobre esse fluxo.

O gate de backup/IME continua pertencendo ao bootstrap e seus callbacks de
integração. Esta entry não libera backup completo para os drafts novos, não
remove o sinal sticky e não apaga buckets. A configuração inativa não precisa
dos hooks novos e pode ser validada contra o app publicado legado.

## Evidência e limite

```powershell
node output/shared-picks-development/ui/shared-picks-staging-entry-qa.cjs
```

Vinte e três cenários Node executam o módulo real com doubles do novo boundary de
mount/loader/serviço, sem copiar o motor; um usa também o bootstrap real e seus
fixtures de DOM, com bridge injetada para isolar a coalescência. Cobrem zero efeitos desativado,
snapshot, schema/ordem, coalescência, readonly antes de SDK, falhas/retries,
initialize único, cancelamento local e destroy reentrantes, mensagens
sanitizadas e dados locais preservados. Os testes não executam Firebase,
browser, rede ou serviço real. O loader/SDK pinado é conferido em fonte local.

Ativar em produção requer revisão independente, QA remota do opt-in, integração
dos gates de backup, Google autorizado e backend/rules já provisionados e
validados. Esta entrega não habilita `enabled:true` nem publica a feature.
