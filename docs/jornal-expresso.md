# Jornal Expresso do Resenha

O destaque da home mantém a capa oficial, o título da edição e o acesso ao YouTube. O player só é criado por um clique, sem autoplay; recolher o vídeo ou sair da área Notícias remove o iframe. A aparência e o CSS do destaque permanecem iguais.

## Atualização sem IA

O job `jornal` do motor de notícias chama `.github/workflows/jornal-expresso.yml`, independentemente do resultado da coleta das manchetes. A agenda existente chama esse motor nos minutos 17, 37 e 57 de cada hora: intervalo nominal de 20 minutos, sujeito à fila e à disponibilidade do GitHub Actions. O workflow também permite uma execução manual. Não há modelo de IA, API paga, chave externa ou automação recorrente do Codex.

O coletor usa o feed Atom público do canal Resenha Esporte+ (`UC1PWCYHFa-T7z7SuWGU8ENw`). Seleciona apenas edições identificadas como Jornal do Resenha ou Jornal Expresso, pela data original de publicação. Exige o mesmo canal no Atom e no oEmbed oficial, URL de incorporação do mesmo vídeo e capa oficial existente. Datas futuras, outro canal, cortes e conteúdo com identidade divergente não substituem a última edição válida. O feed recente do YouTube é uma janela limitada; uma edição ausente dessa janela não é inferida.

### Edição da manhã verificada de 04/12/2026

A capa oficial do vídeo `53imTgdBpf4` identifica “Jornal do Resenha”, “04 dez 2026” e “Edição Manhã”. O Atom, os metadados públicos do vídeo, o autor do oEmbed e a imagem oficial foram conferidos. Não há número de edição explícito, portanto a seleção não acrescenta “2ª edição”.

Esse upload tem um título temático sem o nome do programa: “Flamengo 2027: o que muda com as saídas de Boto e Jardim”. Existe uma exceção editorial estreita para a tupla integral `53imTgdBpf4` + esse título exato + publicação original `2026-12-04T11:00:06.000Z`, somente no canal já fixado. O oEmbed precisa repetir o título exato dessa exceção. Modificar ID, título, data ou canal invalida a exceção; ela não permite outros uploads do canal nem amplia o filtro geral para qualquer “Jornal da Manhã”.

As menções ao programa na descrição são créditos de vinheta e gráficos. Elas ajudam na apuração desta edição, mas não viram um classificador automático de programas. A regra geral de Jornal do Resenha/Jornal Expresso, os controles de publicação futura, cortes, identidade, ordenação e preservação da última edição continuam iguais.

A página pública do vídeo também é consultada. Quando ela contém metadados, identidade, publicação e eventuais datas de estreia precisam ser coerentes. Alguns servidores do YouTube devolvem uma página genérica sem esses metadados: nesse caso restrito, o Atom e o oEmbed permanecem as fontes de identidade/publicação, sem interpretar APIs internas ou contornar login, consentimento e restrições. O relatório do job distingue esse caso. Sem metadados de estreia, o coletor não certifica se a reprodução já está disponível; o player e o link comum mostram o estado oferecido pelo próprio YouTube.

Somente `jornal-expresso-data.json` é publicado na branch `codex/jornal-expresso-feed`. Cada execução recupera a origem imutável, valida o candidato e publica com pai e árvore originais, sem forçar a referência. Uma alteração concorrente cancela a publicação. O job não escreve na main, nas notícias, nos palpites ou na autenticação.

A home consulta o snapshot local e o remoto, valida as identidades/URLs e prefere a edição mais recente. Uma falha de rede ou resposta inválida preserva o destaque já disponível. A mesma edição não recebe uma data de publicação nova a cada consulta. O HTML conserva a edição inicial e um link comum ao YouTube como fallback sem JavaScript.

Se uma edição nova chegar durante a reprodução, o vídeo aberto continua intacto. A nova capa e o novo destino são aplicados depois de recolher o player. Não há interrupção automática nem reprodução iniciada pela atualização dos dados.

## Fontes

- Canal: https://www.youtube.com/@ResenhaEsportesmais
- Feed: https://www.youtube.com/feeds/videos.xml?channel_id=UC1PWCYHFa-T7z7SuWGU8ENw
- Player e incorporação: https://support.google.com/youtube/answer/171780
- Agenda do GitHub: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
