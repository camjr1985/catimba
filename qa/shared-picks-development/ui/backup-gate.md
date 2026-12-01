# Gate candidato do backup para autoria compartilhada

Preparado somente em staging. Não está integrado à produção nem incluído na
fonte congelada da QA48. Os imports de
`domain-migration-adapter.candidate.js` permanecem iguais aos do adapter
publicado: um futuro overlay substitui a entrada na raiz, sem importar este
arquivo por seu caminho de staging e sem iniciar um segundo app.

O adapter usa o motor retornado pelo `loadSports` existente. Cada `prepare`
consulta dinamicamente
`motor.getSharedPicksHooks().getBackupStatus().sharedAuthoringUnsupported`.
Cada `flush` consulta antes de drenar a fila legada e novamente depois do
`await`. Não captura um booleano na criação do serviço.

- `true`: `prepare` retorna `{ok:false,pending:true}` e `flush` recusa a
  preparação completa. O módulo publicado pode exportar uma cópia parcial
  rotulada; a memória e o histórico local continuam disponíveis nessa cópia.
- `false` literal: a preparação continua sujeita aos demais gates existentes.
  Isso não comprova cobertura futura dos rascunhos compartilhados.
- Motor sem `getSharedPicksHooks`: mantém o fluxo local legado.
- API presente que falha, retorna Promise, não oferece `getBackupStatus` ou
  devolve um status inválido: bloqueia a preparação completa. Rejeições de
  Promises inválidas são observadas sem transformar a API em assíncrona.

O módulo real de backup permanece inalterado. Sua importação exige um
pré-backup completo do destino. Portanto, o gate também recusa a restauração,
mesmo recebendo um arquivo de origem completo. Nenhum dado é gravado ou
arquivado nesse caminho bloqueado. O gate de chaves desconhecidas continua
ativo e não foi flexibilizado para os buckets novos.

O aviso é acrescentado ao painel existente quando o motor é conferido na
criação do serviço, em `prepare`, em `flush` e na abertura pelo adapter após
carregar o motor. A mensagem distingue o histórico local dos rascunhos novos
compartilhados, explica a cópia parcial e afirma que salvar online não torna o
backup completo. Falhas de leitura do status têm aviso explícito. Não há
polling, enumeração de tokens, UIDs ou conteúdo de buckets pelo adapter.

O sinal do app é sticky durante a vida da mesma instância: uma instalação
válida da política, inclusive readonly com catálogo vazio, ativa o bloqueio.
Logout, remoção da política, falta de localStorage e autoria somente em memória
não o removem. O adapter consulta esse sinal; não tenta reconstruí-lo lendo
armazenamento nem apagar rascunhos para liberar a operação.

## Ordem obrigatória do bootstrap futuro

1. Obter a mesma instância do app já carregada pelo portal.
2. Instalar a política compartilhada readonly, ativando o sinal sticky, antes
   de liberar uso online ou qualquer ação de backup/importação.
3. Montar o bridge/painel e verificar Auth. `checking`, erro e logout continuam
   bloqueando privados de forma síncrona.

Não habilitar a feature no meio de uma exportação/importação legada nem depois
de preparar um arquivo completo na UI sem invalidar essa preparação. As
consultas antes/depois de `flush` detectam mudanças nesse intervalo; o adapter
não oferece uma transação que impeça mudanças de suporte enquanto o módulo lê
os demais stores. O bootstrap evita essa concorrência instalando readonly
antes de permitir as operações. Não apresentar a feature como publicável sem
essa integração e sua validação remota.

## Evidência e limite

```powershell
node output/shared-picks-development/ui/shared-backup-gate-qa.cjs
```

Onze cenários Node executam o corpo real do adapter candidato, o módulo real
`domain-backup.js`, o schema real do app e doubles explícitos de DOM, storage
e stores. Um cenário usa os hooks extraídos do candidato real para provar o
sinal sticky após logout/remove sem storage. Validam cópia parcial,
restauração bloqueada sem gravação, ativação dinâmica, falhas fechadas,
preservação de memória/bytes e gates legados. Não executam SDK, backend,
navegador ou dados reais. O aviso visual, o overlay e a ordem de bootstrap
ainda precisam de validação na nuvem antes de futura publicação da feature.
