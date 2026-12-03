# Jornal Expresso do Resenha

O destaque da home mantém a capa oficial, o título da edição e o acesso ao YouTube. O player só é criado por um clique, sem autoplay; recolher o vídeo ou sair da área Notícias remove o iframe. A aparência e o CSS do destaque permanecem iguais.

## Atualização sem IA

O job `jornal` do motor de notícias chama `.github/workflows/jornal-expresso.yml`, independentemente do resultado da coleta das manchetes. A agenda existente chama esse motor nos minutos 17, 37 e 57 de cada hora: intervalo nominal de 20 minutos, sujeito à fila e à disponibilidade do GitHub Actions. O workflow também permite uma execução manual. Não há modelo de IA, API paga, chave externa ou automação recorrente do Codex.

O coletor usa o feed Atom público do canal Resenha Esporte+ (`UC1PWCYHFa-T7z7SuWGU8ENw`). Seleciona apenas edições identificadas como Jornal do Resenha ou Jornal Expresso, pela data original de publicação. Confere a identidade do canal e os metadados públicos do vídeo. Vídeos futuros, estreias pendentes, outro canal, cortes e conteúdo sem confirmação suficiente não substituem a última edição válida. O feed recente do YouTube é uma janela limitada; uma edição ausente dessa janela não é inferida.

Somente `jornal-expresso-data.json` é publicado na branch `codex/jornal-expresso-feed`. Cada execução recupera a origem imutável, valida o candidato e publica com pai e árvore originais, sem forçar a referência. Uma alteração concorrente cancela a publicação. O job não escreve na main, nas notícias, nos palpites ou na autenticação.

A home consulta o snapshot local e o remoto, valida as identidades/URLs e prefere a edição mais recente. Uma falha de rede ou resposta inválida preserva o destaque já disponível. A mesma edição não recebe uma data de publicação nova a cada consulta. O HTML conserva a edição inicial e um link comum ao YouTube como fallback sem JavaScript.

Se uma edição nova chegar durante a reprodução, o vídeo aberto continua intacto. A nova capa e o novo destino são aplicados depois de recolher o player. Não há interrupção automática nem reprodução iniciada pela atualização dos dados.

## Fontes

- Canal: https://www.youtube.com/@ResenhaEsportesmais
- Feed: https://www.youtube.com/feeds/videos.xml?channel_id=UC1PWCYHFa-T7z7SuWGU8ENw
- Player e incorporação: https://support.google.com/youtube/answer/171780
- Agenda do GitHub: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
