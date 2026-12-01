# Backup local antes da troca de domínio

`domain-backup.js` não usa rede, não muda DNS e não substitui o formato legado do botão **Exportar histórico**. É um formato explícito e separado para preservar dados autorais antes de trocar a origem do site. A nova origem não tem acesso ao armazenamento da antiga.

## Integração

```js
import {createDomainBackup} from './domain-backup.js';

const migration=createDomainBackup({
  storage:localStorage,
  indexedDB,
  origin:location.href,
  validateState,                 // o validador real de app.js
  prepare:async()=>{
    // Aplicar campos pendentes de palpites/escalações e salvar rascunhos abertos.
    // Retornar pending:true se qualquer controle ainda tiver texto não aplicado.
    return {ok:true,pending:false};
  },
  flush:()=>predictionStorage.flush(),
  getCurrentState:()=>state       // somente após prepare e flush
});

const exported=await migration.exportBackup();
// exported.ok && exported.complete é condição necessária, ainda não prova
// que este navegador tem os palpites que Carlinhos e Tiba reconhecem.
// Oferecer download local de exported.serialized e mostrar exported.summary.

const inspected=migration.inspectBackup(fileText);
const restored=await migration.importBackup(fileText,{
  conflictPolicy:'review',      // padrão; não escreve se há conflito de chave
  // primarySource:'memory'     // escolha explícita se memória e salvo divergem
});
// Havendo conflitos, apresentar as chaves/contagens e ação explícita para:
// importBackup(fileText,{conflictPolicy:'replace',primarySource:'memory'})
// Somente depois de restored.confirmed === true oferecer recarregar a página.
```

O módulo não monta UI, não baixa arquivos, não recarrega a página e não dispara eventos de alteração. O integrador deve impedir edições durante a operação, capturar os campos ainda no DOM, usar o validador do app e recarregar somente por uma ação do usuário após a importação. O estado em memória do app antigo não é substituído pelo módulo. Manter as outras abas editoras fechadas durante a restauração evita alterações concorrentes entre operações de localStorage, que não possui transação entre chaves.

`origin` é o URL completo. São aceitos somente HTTPS em `camjr1985.github.io/catimba/`, `catimbafutebol.com.br` e `www.catimbafutebol.com.br`; o arquivo guarda origem, caminho e data. QA pode injetar o URL lógico no ambiente isolado. O módulo não guarda query/hash de navegação.

## Conteúdo preservado

- `catimba` e `catimba:v2`, incluindo participantes, palpites, resultados informados, campeões, convidados, escalações e coordenadas dos campinhos.
- Todas as cópias `catimba:autosave:v1:*`, `before-import:*`, `before-recovery:*` e `recovery:*`, incluindo texto inválido que possa ajudar na recuperação.
- Rascunhos editoriais locais, destaques escolhidos, preferência de clube e posições dos campinhos ao vivo.
- Todas as linhas de `catimba-predictions` versão 1, store `snapshots`, sem usar o leitor do app que filtra/deduplica/limita as cópias. Linhas são transportadas como JSON inerte no arquivo.
- Arquivos de migrações anteriores em `catimba-domain-migration` versão 1, store `archives`.
- Estado atual em memória, separado do valor salvo para não escolher silenciosamente entre versões.

Caches regeneráveis de notícias, tabelas, calendário, resultados e regulamentos não são migrados. Dados de outras aplicações e o controle de visita/audiência por sessão não são lidos para o arquivo. Uma chave Catimba desconhecida torna o resultado incompleto, em vez de prometer cobertura de um formato futuro. O campo opcional `unrecognizedLocalStorageKeys` no arquivo e no `summary` lista somente os nomes desconhecidos encontrados; seus valores não são lidos, exportados ou importados. A UI pode exibir os nomes como texto para diagnóstico, sem inferir a categoria ou liberar a migração. Não há armazenamento persistente separado para o filtro de tópicos; ele pertence à URL/memória da navegação.

Os rascunhos já salvos entram no arquivo; a UI precisa aplicar os ainda abertos. Sem `prepare`, `flush` e estado em memória válido, o arquivo pode ser baixado para recuperação, mas `complete` será falso. Uma fonte indisponível não é tratada como vazia. A leitura de IndexedDB ausente aborta a criação durante `onupgradeneeded`; nenhuma DB é criada só para exportar.

## Resultado e decisões da UI

- `exportBackup()` → `{ok, complete, serialized, backup, summary, warnings}`. `ok` indica arquivo válido, `complete` indica coleta consistente de todas as fontes e campos preparados. Um arquivo incompleto continua útil para recuperação, não para liberar o redirecionamento do domínio.
- `inspectBackup(serialized)` → `{ok, complete, backup, summary}` ou `{ok:false, confirmed:false, reason}`. Valida formato, versão, limites, origem e propriedades perigosas. Não escreve.
- `importBackup(serialized, options)` → por padrão bloqueia fontes incompletas e conflitos. `allowIncomplete:true` é uma ação explícita de recuperação e nunca resulta em `confirmed:true`.
- `reason:'primary-choice-required'`: estado em memória difere do salvo; pedir qual versão deve ficar ativa. Ambas permanecem no arquivo de entrada arquivado. `primarySource:'stored'` não é aceito se a chave primária não existia no arquivo.
- `reason:'conflicts'` inclui `conflicts` com as chaves e não faz escrita. `conflictPolicy:'replace'` precisa de ação explícita na UI; nunca usar automaticamente para esconder divergências.
- Sucesso total: `{ok:true, confirmed:true, needsReview:false, reloadRequired:true, archiveId, incomingArchiveId, summary, warnings:[]}`.
- Dados ativos inválidos: `{ok:true, confirmed:false, needsReview:true, summary:{quarantined}, ...}`. Primário, notas editoriais, posições ou linhas de réplica inválidos ficam no arquivo de entrada arquivado e não são ativados. Não apresentar isso como restauração total.
- Falha posterior às primeiras escritas: `{ok:false, confirmed:false, reason, rolledBack, recoveryArchiveId, needsReview:true}`. `rolledBack:false` exige revisão a partir dos arquivos preservados; não oferecer falso sucesso/recarregamento automático.

`summary` contém contagens de participantes, palpites preenchidos (zero conta como preenchido), palpites completos, campinhos pessoais, escalações de times, campeões, rascunhos, posições ao vivo, cópias locais, réplicas e arquivos de migração. Contagem zero confirmada não prova que este seja o navegador onde o usuário preencheu os palpites. Confirmar com o usuário antes de liberar DNS se os dados esperados não aparecerem.

`unrecognizedLocalStorageKeys` é opcional para manter a leitura de arquivos v1 anteriores; o `summary` usa uma lista vazia quando o campo não existe. Quando presente, aceita até 2.000 nomes únicos, com até 3.000 caracteres cada, no namespace `catimba`/`catimba:`, sem segmentos reservados de prototype. A validação não depende da classificação atual: uma versão futura pode reconhecer um nome registrado por um arquivo parcial antigo e deve continuar lendo esse diagnóstico. Nomes não vazios não podem acompanhar `complete:true`; `sources.unknown` e os bloqueios de arquivo incompleto permanecem. A lista não é uma ordem de restauração e nunca cria chaves no destino.

## Segurança de escrita e limites

A importação grava e relê dois arquivos no banco separado: **before-import** (destino anterior) e **incoming** (origem recebida). Isso acontece antes de mudar qualquer chave ativa. Os arquivos válidos anteriores são transferidos como registros próprios, sem incorporá-los recursivamente. Linhas de arquivo anterior inválidas, que não podem virar registros independentes, mantêm seu JSON bruto dentro da cópia `incoming` (ou `before-import` para dados já existentes), recuperável no destino sem depender do download original. O banco do app permanece na versão 1 para não causar `VersionError` nos leitores existentes.

Nenhuma chave preexistente é apagada. Conflitos de IDs de réplica preservam o registro anterior e adicionam o novo com outro ID, com remapeamento no resultado. Não há poda/deduplicação por conteúdo. Uma colisão concorrente dentro da transação aborta o append, mesmo se o conteúdo for idêntico. O recibo de transação concluída identifica quais linhas podem ser removidas por rollback. Sem recibo, o módulo preserva as possíveis linhas e retorna `rolledBack:false`.

Em falha parcial, o rollback de localStorage toca somente escritas realmente tentadas e só restaura se o valor ainda é aquele colocado por esta importação. Não desfaz edições de outra aba. Réplicas adicionadas só são removidas quando iguais ao recibo desta operação. Os dois arquivos de recuperação permanecem, inclusive quando o rollback teve sucesso.

Timeout aborta a transação e bloqueia callbacks tardios. Falhas de quota, bloqueio, indisponibilidade, leitura/validação e readback são explícitas. Se o banco de arquivo não puder persistir/readback, não há escrita ativa. Importar requer localStorage e IndexedDB funcionais; o arquivo já baixado continua acessível fora do site.

Limites: 160 MB por arquivo, 5 MB por valor autoral/réplica, 2.000 chaves e 2.000 linhas por seção. Campos de notas e posições respeitam os limites do leitor atual. Propriedades `__proto__`, `constructor` e `prototype` em objetos interpretados são rejeitadas; strings de recuperação permanecem inertes. Nenhum HTML é interpretado pelo módulo.

## Validação

`node domain-backup-qa.cjs` usa o validador real do app e dados artificiais. Exercita categorias autorais, ida/volta entre origens, cópias conflitantes, dado inválido arquivado, política explícita, pré-backup antes da escrita, falha parcial, concorrência, fontes negadas/vazias, timeout, upgrade abortado e callbacks tardios. Não lê dados reais nem abre navegador. QA visual/download/importação em Chromium, Firefox e WebKit continua com a frente UX/UI; passar Node não é aprovação visual.

**Antes de mudar CNAME/custom domain:** baixar e conferir o arquivo completo no navegador com os dados reais da origem antiga; aprovar o roundtrip com dados artificiais nas três origens virtuais e nos três motores de QA. O redirect automático do GitHub Pages pode impedir acesso ao URL antigo para exportar depois. A restauração **real** na nova origem será feita a partir desse arquivo verificado, depois de DNS, publicação e HTTPS estarem funcionando. Não é necessário nem possível exigir uma importação real no domínio novo antes de ele servir o portal.
