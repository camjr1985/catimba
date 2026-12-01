# Bootstrap candidato dos palpites compartilhados

Staging posterior à fonte54. Não importa Firebase, não carrega SDK, não conhece
projeto/credencial e não inicia outro app. Não está integrado nem publicado.

```js
const experience = mountSharedPicksExperience(container, {
  app, // MESMA instância já carregada pelo portal
  loadService, // async () => ({session, provider}), loader externo
  roomId,
  fixtureIds, // catálogo fixo provisionado: somente Brasileirão 2026
  storage, // storage explícito; null/omitido = somente memória
  document, // opcional, padrão container.ownerDocument
  canChangeMode, // opcional; callback síncrono, só true autoriza
  invalidatePreparedBackup, // opcional; callback síncrono com confirmação real
  createIntegration, // opcional, padrão bridge real; injeção para QA
  createDraftStore, // opcional, padrão store real; injeção para QA
});

await experience.ready; // resultado da tentativa inicial; não dispara popup
await experience.enterSharedMode(); // tentativa/reentrada explícita
experience.useLocalMode(); // SÍNCRONO: {ok,mode,code}
experience.getView(); // {mode,phase,epoch,reason,hasIntegration,destroyed}
experience.destroy(); // cleanup readonly, nunca escolha local implícita
```

`loadService` recebe `{roomId,fixtureIds}` sem identidade ou tokens. Deve
devolver a sessão externa preparada pelo adapter e o provider validados; o
bootstrap não chama signIn ou signOut por conta própria. O primeiro serviço
válido fica associado à experiência e é reutilizado. Room, catálogo e provider
não mudam nessa instância; outra configuração exige uma nova experiência.

## Modo e autoria

O bloco compacto “Modo dos palpites” usa “Compartilhados” e “Neste navegador”,
com nomes acessíveis completos, `aria-pressed` e alvos de no mínimo 44 px.
O grupo flexível procura manter os dois botões na mesma linha quando couber.
As cores usam os tokens do Catimba. Status curto distingue envio somente ao
salvar de dados locais sem envio; o próprio painel explica autoria e conta.

A tentativa inicial instala uma política readonly, com catálogo vazio e
callbacks que recusam edição, **sincronamente antes de chamar/aguardar o
loader**. Isso ativa o sinal sticky de backup na mesma instância do app antes
da autoria online. Só a época vigente pode substituir esse placeholder por
uma bridge real. A bridge ainda exige a prova verificada da sessão externa.
`ready` não significa login, envio ou ACK.

Se uma operação de backup ou composição bloquear a montagem inicial, não se
instala a política nem se carrega o serviço. O modo local permanece e o status
explica a pendência; uma nova ação explícita pode tentar novamente.

A saída local invalida a época e usa `bridge.leaveSharedMode()`, que remove
somente seu lease. Durante loader/erro, remove somente o placeholder ou lease
de construção capturado da mesma instância. Não espera o loader, não encerra a
conta Google, não limpa buckets e não copia dados para `statev2`. Resultado
tardio não remonta painel. Recusa de lease nunca é anunciada como modo local;
a experiência fica bloqueada. Cleanup/logout continuam readonly e não são
atalhos para remover uma política substituta.

Cada reentrada monta uma nova bridge com novas épocas/sessões de apresentação.
O bootstrap mantém **um core privado por experiência** e o reutiliza via
`createClient`. O `close/open` do core muda a época, preservando seus buckets
internos, inclusive os de outra identidade ocultos. Isso evita perder drafts
apenas em memória ao alternar modos quando storage falhou ou não existe.
Reexibição continua dependendo de nova prova da identidade; não há envio ou
retry automático. O `getView` público do bootstrap não enumera UID, tokens,
drafts ou buckets. Não se promete durabilidade após reload, destruição ou
fechamento da aba quando a persistência falhou/era somente memória.

A fachada privada desse mesmo core encaminha os métodos e assinaturas reais.
Ao terminar uma Promise de `save/retry`, publica somente um `getView` **atual**
aos observadores atuais, deduplicado e com erros de listener isolados. Isso
resolve o caso em que um envio da época anterior termina após a nova bridge
montar: o core retém o envelope para retry explícito, mas não emite a vista
antiga. O painel novo deve passar de `saving` a `retry-pending`, preservando o
mutationId original e sem ACK fictício, retransmissão ou gravação adicional.

## Gate de backup e composição

Antes de qualquer mudança de modo, o código consulta a UI publicada real:

- `.domain-migration[aria-busy="true"]`: bloqueia exportação, leitura de arquivo
  ou importação em andamento.
- Botão visível de recarga dentro de `.domain-migration__import
  .domain-migration__actions`: bloqueia até recarregar e conferir a restauração.
- `.domain-migration__preview` não oculto ou arquivo escolhido: considera uma
  preparação/seleção antiga e bloqueia a troca.

Não há flag interna inventada nem clique automático em “Cancelar seleção”.
`canChangeMode({from,to,phase,epoch})` pode acrescentar um gate de integração.
Só `true` literal síncrono autoriza; throw/Promise bloqueiam. Busy e recarga
reais não podem ser dispensados por esse callback.

Se houver preparação antiga, `invalidatePreparedBackup(context)` só permite a
troca quando retorna `true` síncrono **e** os previews/arquivo realmente ficam
limpos no DOM após a chamada. Sem hook integrado, o usuário deve cancelar pela
UI existente. O bootstrap não finge que a função privada `prepared` foi
invalidada. O futuro adapter de UI deverá fornecer um hook atômico e validado
antes de oferecer uma integração mais conveniente.

Eventos capturados `compositionstart`, `beforeinput.isComposing` e
`compositionend` impedem troca enquanto há composição conectada. O conteúdo
não é apagado para liberar o gate. Monte o bootstrap antes do início da edição:
o DOM não oferece uma flag nativa confiável para descobrir retroativamente
uma composição que começou antes da instalação dos listeners.

Essas consultas síncronas não são uma transação com o módulo de backup.
Bootstrap, adapter candidato de backup e UI precisam ser integrados na mesma
instância; readonly deve estar instalado antes de liberar autoria/backup.
Não habilitar a feature no meio de exportação/importação nem reaproveitar uma
cópia completa preparada antes. O sinal sticky continua verdadeiro depois de
usar local, sair da conta ou remover a política.

## Evidência e pendências

```powershell
node output/shared-picks-development/ui/shared-picks-bootstrap-qa.cjs
```

Dezenove cenários Node com bootstrap, bridge, core, controlador, presenter e
store reais; DOM/painel/session/provider sintéticos. Cobrem placeholder síncrono,
época A→local→A, loader tardio/erro, callbacks antigos, backup/IME, mudança de
conta, retenção em quota/memória, pendência de ACK sem retry automático, lease
substituído e bytes do histórico local preservados. Sem SDK, rede ou navegador.

Ainda exigem QA remota de renderização/teclado, overlay do app e do adapter de
backup, composição nativa, contrato real do loader/Auth/provider e backend
provisionado. Não considerar o fluxo online publicado/pronto por estes testes.
