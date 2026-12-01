# Integração mínima dos palpites online no app

Auditoria de código em 01/12/2026. **Briefing de integração futura; nenhuma fonte publicada, core, Firebase ou CSS foi alterado.** Carlos confirmou Google para Carlinhos (Portugal) e Tiba (Caruaru), edição dos próprios palpites e tabela compartilhada. A autorização da conta precisa vir do vínculo verificado pelo backend; localização, nome do Google ou seletor de participante não concedem permissão.

## Recorte recomendado

Adicionar um adaptador de UI na instância existente do app. Separar três conjuntos: histórico local atual (`state`/`catimba:v2`), placares confirmados da sala e rascunhos da conta autenticada. O primeiro envio não deve importar histórico nem publicar todos os palpites locais automaticamente.

Para a primeira entrega, compartilhar **placares por partida do Brasileirão 2026**, única edição inicialmente provisionada. O core congelado em `../core/contract.md` não representa campeões, convidados, campinhos ou resultados manuais. O backend tem capability efetiva de **4 partidas por commit**: uma rodada de dez precisa de **4 + 4 + 2**, com progresso explícito e sem atomicidade da rodada inteira. A comparação existente de classificação só projeta o Brasileirão nas rodadas 37/38; salvar outras rodadas não as torna automaticamente projetáveis.

## Pontos concretos no código atual

| Ponto | Comportamento atual | Integração mínima futura |
|---|---|---|
| `app.js:43–71` e `competition-calendar.js:61,93` | Fixos usam `brasileirao:2026:cbf:<ref>`; calendário usa `<competition>:<season>:espn:<eventId>`; finais têm ID textual próprio. | Enviar o `game.id` exato da fixture conhecida. Não converter para número, recriar pelo nome dos times ou usar índice do card. |
| `app.js:265,314–340` | `currentFixtures()` seleciona competição/temporada/rodada; a busca textual reduz só os cards. `renderGames()` destrói e recria todos os inputs. | Expor seleção/fixtures ao adaptador; não usar o DOM como catálogo nem remontar o formulário em cada emissão do core. |
| `app.js:283–303` | `scoreRow()` cria campos para qualquer participante; `onValue` altera `state.predictions` e chama `persist()` a cada valor. | Em modo online, somente a identidade autorizada edita seu rascunho. Demais participantes aparecem como placares confirmados em leitura. Manter o fluxo local separado. |
| `app.js:376–397` e `title-picks.js:218–226` | Painel de finais possui outro caminho de edição de placar; campeões também têm callbacks próprios. | Aplicar a mesma política de autorização em todos os callbacks, não apenas no formulário principal. Campos fora do contrato online permanecem explicitamente locais ou fora da UI online. |
| `app.js:231–236,483` | `persist()` confirma gravação local do estado inteiro; o botão Salvar apenas chama essa função. | Não reutilizar essa confirmação como sucesso online. O botão online envia uma seleção explícita de rascunhos da rodada. |
| `app.js:510,519,553` | Tabelas recebem diretamente `state.predictions`; confronto chama `renderPredictionComparison()`. | Selecionar a fonte de palpites antes desses calls: confirmados da sala na visão compartilhada; dados locais na visão local. |
| `app.js:713–729` e `portal.js:17–24` | Hooks de migração são leitura/validação/flush local. O portal mantém uma única promessa de importação do motor. | Usar o mesmo loader/módulo do portal. Criar hooks específicos e estreitos para a UI compartilhada; não converter os hooks de backup em um setter de estado. |

### IDs e catálogo da sala

- Partida e ordem do placar são `game.id` e `[mandante, visitante]`. Zero é válido; vazio é `null`.
- `legacy:37-0` é arquivo local e não deve entrar na sala; excluir também fixtures arquivadas e entradas fora da allowlist acordada.
- `ensureCalendar()` (`app.js:814–829`) preserva a fixture existente ao encontrar o mesmo evento/confronto. Uma partida fixa CBF pode receber `eventId` ESPN **sem trocar seu `id` CBF**. Não sincronizar por `eventId` isolado.
- A allowlist do core é recebida na criação do cliente; não há método de ampliá-la. Não criar o cliente somente com a rodada visível nem recriá-lo silenciosamente quando o calendário chegar, perdendo o contexto de pedidos pendentes. Definir com o Dev o catálogo completo e estável por sala e o procedimento para novas fixtures.
- Datas exibidas em Brasília/Lisboa não são identidade. Mesma sala, temporada e fixture devem ser usadas nos dois países.

## Edição e botão Salvar

1. Resolver uma identidade verificada `uid → carlinhos|tiba`. Sem identidade autorizada: leitura; nenhum callback de edição online ativo. A UI restringe a ação, e o backend também deve autorizar cada gravação.
2. No modo online, montar controles somente para o próprio participante; representar o outro por texto/placar em leitura. Conferir a permissão novamente no callback. Não remapear um convidado local para uma conta Google por coincidência de nome.
3. `enhanceScoreInput()` já aceita 0–99, distingue vazio/zero e trata composição. `onValue` alimenta o **rascunho próprio**; não envia automaticamente. `onCommit` em blur/Enter serve para atualizar prévias e liberar renderização adiada.
4. Escopo explícito: **“Salvar meus palpites desta rodada”** = competição + temporada + rodada selecionadas em `currentFixtures()`, independentemente da busca textual dos cards. Incluir somente IDs que tenham rascunho próprio alterado e pertençam à allowlist. Capturar score e geração no clique, revalidando os dois antes de cada lote; edições novas ficam para outro clique. Exibir a quantidade; não usar `save()` sem seleção, pois o core então tenta salvar rascunhos de outras rodadas também. O controlador puro separado está descrito em `scope-save.md`.
5. O core aceita placar completo ou `[null,null]` para limpar explicitamente, sem apagar o registro/revisão; rejeita apenas um lado preenchido. Indicar quais partidas estão incompletas; não transformar vazio em zero.
6. Ler por padrão `client.getView().maxPatches`; um teto explícito pode ser 1..100, mas o envio sempre usa `min(teto, capability)`. Com backend atual 4, dez rascunhos seguem em lotes sequenciais 4 + 4 + 2, sem truncar. Não contar cada campo como uma partida. Mostrar confirmados/pendentes e não afirmar atomicidade da rodada. Falha preserva os lotes confirmados e o envelope original incerto para `retry()` exato, sem repeti-los. Somente `core.getView().saveStatus === 'saved'` autoriza mensagem genérica “Salvo online”.
7. Mensagens distintas: rascunho, enviando, confirmação pendente/repetir, conflito, salvo no servidor, falha de persistência do rascunho. Não chamar falha de rede de “salvo”; não disparar nova mutação automaticamente após timeout quando o core mantém uma tentativa pendente.

## Receber snapshots sem apagar trabalho

O contrato congelado em `core/shared-picks-core.js` expõe `getView().predictions` formado pelos registros confirmados, e `drafts` separados. A UI deve consumir a visão validada do core; não implementar validação de snapshot, revisão ou transação por conta própria.

- Guardar a visão confirmada da sala em memória separada de `state`. Não fazer `state = snapshot`, substituir `state.predictions` inteiro nem chamar `predictionStorage.writeState()` ao receber dados remotos.
- Para o campo próprio, mostrar rascunho quando existir; caso contrário, placar confirmado. Para o outro participante, mostrar confirmado. Nunca completar um participante ausente da sala com um palpite histórico local como se já estivesse online.
- `setDraft()` emite sincronamente. Não ligar toda emissão a `renderGames()`/`renderTitlePicks()`: isso removeria o input que está executando o callback.
- Atualizar textos/status pontualmente. `scoreControls.get(input).setValue()` não chama callbacks, mas pode trocar um valor ativo diferente; durante composição retorna `false`. Preservar campos ativos/sujos e seus rascunhos. Blur libera a atualização derivada, **não autoriza descartar o rascunho**. Mudança remota conflitante exige decisão explícita.
- A tabela compartilhada usa confirmados, não o rascunho próprio. Uma prévia local, se oferecida depois, precisa de identificação diferente. O eco realtime não deve marcar a tentativa como salva: a confirmação do commit é separada.
- `requestStandingsRender()`/`refreshScorePreviews()` (`app.js:202–217`) já adiam a tabela enquanto um placar está em edição. Reutilizar essa coordenação; atualizar ao sair do campo sem mover foco, rolagem ou seleção de rodada.
- `renderRanking()` e `renderBoardResults()` (`app.js:279,432`) também leem `state.predictions`. Se fizerem parte da visão compartilhada, precisam receber a mesma fonte confirmada da tabela, evitando ranking local ao lado de tabela online.
- Recuperação assíncrona (`app.js:243`), importação (`:487–499`), convidados, campinhos e histórico continuam locais. Não converter recuperação/importação em publicação automática. A dispensa da recuperação antiga não autoriza apagar as cópias existentes.

## Adaptador e bootstrap propostos

Estes são pontos de encaixe, **não uma API nova já acordada**:

- O portal fornece seu loader existente ao adaptador; o adaptador recebe o módulo já inicializado. Não importar outro `app.js?consulta` para acessar estado: isso reinicializaria o motor e seus listeners.
- O app fornece leitura da seleção/fixtures, política de edição, acesso pontual aos controles, atualização do status e atualização da fonte confirmada usada nas projeções. Nenhum setter genérico de estado local.
- O adaptador recebe sessão/cliente do Dev, observa a visão validada e encaminha edição/salvamento. Não contém SDK Firebase, regras de autorização, revisões, retry transacional ou persistência remota.
- Notificar seleção após mudança de `#round` (`app.js:481`), `changeCurrentSelection()` (`:768`), carregamento de calendário (`:814`), atalhos de rodada (`:677`) e abertura pelo histórico (`:408`). Eles convergem parcialmente, mas hoje não há um evento único exportado.
- Após mudança de identidade/sala ou saída, remover subscriptions/listeners da UI anterior e invalidar respostas tardias conforme o contrato do core. Não apagar rascunhos de outra conta nem deixar campos antigos editáveis. Não recriar o app para sair/entrar.
- A apresentação atual “neste navegador”, contagens fixas das rodadas 37/38 e resumo de salvamento local (`app.js:238–241,555`) precisam de texto/contagem próprios no modo online. Isso não exige reescrever a projeção.

## Contrato congelado e decisões de integração

O core congelado possui `open`, `setIdentity`, `setDraft`, `save`, `retry`, `resolveConflict`, `getView`, `subscribe` e `close`; provider possui `load/subscribe/commit`. A referência é `../core/contract.md`. Firebase continua em desenvolvimento separado e o primeiro backend atende somente Brasileirão 2026, com capability de quatro partidas por commit.

Fechar antes da integração: associação dos dois UIDs autorizados; leitura permitida da sala; `roomId` e allowlist completos; persistência/namespace de rascunhos separado de `catimba:v2`; bootstrap e política quando chegam novas fixtures. Score `[null,null]` limpa explicitamente sem apagar registro/revisão; parcial não é publicado. Após reload, recuperar pending usa gesto separado “Confirmar envio anterior”, nunca reconstrói o progresso antigo sem evidência; IDs de outra rodada exigem navegação explícita. Nenhuma credencial ou conta foi acessada nesta auditoria.

## Aceite mínimo da futura integração

1. Carlinhos altera só Carlinhos; Tiba só Tiba; visitante lê. Cobrir também caminhos de finais/callbacks e bloqueio no backend, não apenas atributos de input.
2. Salvar rodada 38 não envia rascunhos da 37 nem ignora silenciosamente jogos ocultos pela busca. IDs exatos, ordem mandante/visitante, zero, par vazio e parcial preservados; limite de lote respeitado.
3. Snapshot do outro usuário durante digitação/IME não troca texto, foco, caret ou rolagem. Troca de rodada e retorno preservam o rascunho.
4. Tabela real permanece intacta; Carlinhos/Tiba usam o mesmo snapshot confirmado da sala. Sem confirmação, não apresentar dados locais como online. A projeção continua limitada ao Brasileirão 37/38 até mudança explícita do motor.
5. Timeout, conflito, duas abas e logout/troca de conta não geram falso sucesso, duplicação de envio, perda de rascunho ou exposição do rascunho de outra identidade.
6. `catimba:v2`, snapshots locais, importação e backup permanecem preservados; nenhuma carga online os sobrescreve. Uma única instância do app e subscriptions removidas corretamente.

**Validação do briefing:** leitura das fontes e revisão independente; nenhum código integrado ao app publicado e nenhum navegador executado. O controlador puro e sua QA são arquivos isolados separados. Os critérios de integração acima não são resultados de produção.
