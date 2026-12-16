# Atualização e recuperação

A manutenção existente passa a verificar os coletores a cada dez minutos. Notícias, tabelas e escalações vencem após vinte minutos sem uma coleta completa bem-sucedida; Jornal, após cinco; inscritos mantêm três horas. Esses limites são de recuperação, não uma garantia de pontualidade do GitHub.

A checagem usa o job `update` real. Um disparo de `football.yml` que executou somente a consulta de live não conta como atualização das tabelas. Coletores ativos, fila ainda sem identidade e consultas completas recentes evitam novo disparo. A recuperação usa os mesmos workflows e permissões existentes, com seleção fixa de destinos, conferência da main, observação finita e resultado explícito se a coleta não for confirmada. Um workflow desativado não é religado silenciosamente.

Eventos confiáveis podem consultar o Jornal mesmo quando o feed de notícias ainda está recente. A elegibilidade é validada antes da leitura do feed; uma falha nessa leitura não impede a consulta independente do Jornal. Quando a coleta de notícias já vai rodar, ela mantém a consulta existente ao Jornal, sem outro publisher. Os eventos dos próprios publicadores de notícias continuam fora da lista de origem, impedindo encadeamento infinito.

Com a área visível, notícias e Jornal consultam o snapshot estático a cada minuto. O vídeo em reprodução e a leitura em andamento mantêm o comportamento de proteção já existente. Os detalhes do jogo escolhido continuam consultando a ESPN a cada quinze segundos. Jogos sem mudança não recebem placares, incidentes ou horários inventados.

Nenhuma regra editorial foi afrouxada: doze clubes prioritários nos destaques, seis horas para notícias comuns, exceções esportivas existentes, faixas regionais, fontes, datas, fotografias e comentários preservados. Os coletores continuam sem IA, sem novo serviço pago ou segredo adicional. Falhas e atraso do agendador do GitHub permanecem visíveis; sucesso de teste não comprova cada janela futura do cron.

A exceção de vice-campeonato exige manchete afirmativa de competição nacional/continental, com o próprio clube identificado, até 48 horas. Uma menção no extrato a outro clube, ex-jogador, torneio regional, projeção ou ano anterior não leva matéria antiga para o topo. Seletor e validador usam a mesma função.
