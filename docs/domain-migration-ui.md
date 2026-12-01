# Interface de backup para mudança de domínio

O painel fica em **Palpites → Migração de domínio e backup completo**, separado de **Exportar histórico**. O link **Backup para novo domínio**, no rodapé, abre o painel sem recarregar a aba e usa a mesma instância do motor já carregada pelo portal.

## Antes de atualizar uma aba antiga

Uma aba que ainda usa a versão anterior não possui os novos hooks de memória. Baixe nela o arquivo do botão **Exportar histórico** antes de recarregar. Essa é uma cópia adicional do estado v2 atual, útil para preservar e comparar valores que possam não ter sido gravados. Ela não inclui todas as cópias, rascunhos ou IndexedDB e não deve ser apresentada como backup completo.

## Fluxo do painel

1. Concluir edições de participantes, placares e escalações; salvar e fechar editores de rascunhos. Composição de texto e editores abertos impedem que a cópia seja classificada como completa.
2. Preparar o backup, conferir origem, data e contagens. Contagem zero descreve o perfil atual; não demonstra resgate do perfil original do usuário.
3. Baixar o arquivo local. A ação recaptura os dados para incluir mudanças feitas depois da prévia. Se a coleta completa se tornar parcial, a tela exige outra ação para baixar uma cópia rotulada como parcial.
4. No destino, selecionar esse arquivo e conferir a prévia antes de escrever. Conflitos e divergência entre valores em memória e valor salvo exigem decisões explícitas.
5. A interface confirma a restauração somente quando o módulo devolve `confirmed:true` após readback. Registros em quarentena, fonte incompleta ou falha de rollback permanecem como pendência. A edição externa é bloqueada até a recarga necessária para usar ou conferir o estado importado.

Os dados e downloads são locais; não são enviados a um servidor pela ferramenta. O formato, limites, categorias, arquivos de segurança e políticas de rollback estão em [domain-backup.md](domain-backup.md).

Quando houver chaves Catimba ainda não reconhecidas, a prévia oferece **Registros a revisar** com seus nomes como texto literal. Os valores dessas chaves não são lidos nem incluídos no arquivo. A cópia continua parcial e a restauração permanece bloqueada. Arquivos v1 anteriores sem o campo opcional `unrecognizedLocalStorageKeys` continuam legíveis. Identificar os nomes não classifica automaticamente os registros como cache nem libera a mudança de domínio.

## Integração e validação

`domain-migration-adapter.js` injeta o motor existente, seu validador real, snapshot isolado da memória e barreira da recuperação/fila. Não força persistência para esconder divergência entre memória e armazenamento. O módulo independente lê e confere as fontes nativas.

Há QA de código para o módulo, UI, hooks e adapter. A suíte `qa/domain-backup.spec.cjs` usa Chromium, Firefox e WebKit exclusivamente no runner isolado, com HTTPS virtuais dos hosts permitidos e toda a rede interceptada. Usa apenas dados artificiais: exportação por download real, importação do mesmo arquivo, readback nativo, conflitos, dados parciais, corrupção, quota, timeout, concorrência, cancelamento e bloqueio após importação. Passar essa suíte não comprova resgate dos dados reais do usuário.

## Liberação da mudança de domínio

Publicar primeiro a ferramenta na origem antiga. Depois, no perfil real, baixar e conferir o backup completo e reconhecer as contagens esperadas; preservar os arquivos e o acesso antigo. Somente após esse gate e o roundtrip sintético aprovado pode ser alterado o domínio do Pages. A importação real no novo endereço ocorrerá quando DNS, publicação e HTTPS estiverem funcionando.

Esta entrega não altera DNS, custom domain, canônicos ou o identificador do contador de visitas. A migração de metadados para `catimbafutebol.com.br` é uma etapa posterior coordenada com a configuração externa.
