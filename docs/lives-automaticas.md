# Destaque das lives do Catimba

O topo de Notícias mostra um link destacado quando a consulta pública identifica uma transmissão ao vivo do Resenha Esporte Mais ou do TibaCast. Se ambos estiverem no ar, o Resenha tem prioridade. O convite, os horários e os links permanentes dos canais continuam disponíveis.

O workflow `live-highlight.yml` está programado a cada cinco minutos, nos minutos 2, 7, 12 e assim por diante. Também pode ser executado manualmente e é executado ao publicar alterações no coletor. É um script comum no GitHub Actions, sem IA, chaves de serviços externos ou assinaturas. Filas do GitHub podem atrasar as consultas; configurar o cron não comprova que um disparo agendado já ocorreu.

O coletor lê somente a interface pública da aba de transmissões dos dois canais. Exige a identidade do canal, a aba correta, o cartão e seu indicador público de live. Títulos com “AO VIVO”, RSS, reprises e vídeos agendados não bastam. Uma resposta indisponível, diferente ou ambígua produz `unknown`, sem renovar uma confirmação anterior. Uma listagem parcial sem live também é inconclusiva.

O job publica somente `catimba-live-data.json` na branch `codex/catimba-live-feed`, com origem imutável, verificação de integridade e atualização sem força. Não altera as notícias, autenticação ou palpites. Cada consulta tem sua própria data UTC, preservada no navegador.

A página consulta os dois arquivos públicos uma vez por minuto enquanto a área está visível. O estado confirmado vale por até oito minutos. Dados antigos, desconhecidos ou contraditórios ocultam o destaque. O link sai também quando uma consulta mais recente deixa de confirmar a transmissão. Ao trocar de área, a consulta é cancelada; não há reprodução automática ou gravação no armazenamento do visitante.

Sem uma confirmação atual, o acesso destacado “Acompanhar as lives do Catimba” continua disponível e abre a rota pública de transmissões do canal. Esse botão não afirma que há uma live no ar. Quando a confirmação chega, o link específico da live substitui esse acesso, sem duplicar os botões.
