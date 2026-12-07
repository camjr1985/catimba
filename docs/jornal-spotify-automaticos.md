# Jornal do Resenha: vídeo e Spotify

O workflow existente `jornal-expresso.yml` consulta as publicações oficiais do canal Resenha Esporte Mais e o player público do programa Jornal do Resenha no Spotify. A agenda de notícias já o chama a cada 20 minutos nominais, em paralelo à coleta de notícias. Não exige sessão do ChatGPT aberta, IA, API paga, nova conta ou nova credencial. Filas do GitHub e disponibilidade das plataformas podem atrasar a consulta.

O YouTube precisa identificar o programa no título ou em declaração explícita da descrição oficial. Créditos isolados, cortes e Shorts não bastam. Canal, vídeo, publicação, oEmbed e capa continuam verificados. O Spotify precisa confirmar o programa `0JcLaZgQ1IqqD2mOlOiLI1`, a identidade e a data do episódio no player público e no oEmbed oficial. Episódios em áudio e vídeo são aceitos. Nenhum conteúdo de áudio/vídeo é baixado; somente metadados públicos são publicados.

Ambas as edições são armazenadas no mesmo `jornal-expresso-data.json` da branch `codex/jornal-expresso-feed`. O publisher mantém a concorrência original, recupera a origem imutável, usa CAS e confirma os bytes após a publicação. O Spotify é opcional para compatibilidade com snapshots anteriores. Falhas e datas mais antigas preservam a última cópia válida e aparecem no log do job; o horário original nunca é trocado pelo horário da consulta.

O site recebe os dois destaques na mesma requisição já existente. Vídeo e áudio avançam independentemente. Uma nova edição não interrompe um vídeo em reprodução. A alteração de formatos públicos das plataformas pode exigir manutenção do coletor; o job não inventa um episódio quando não consegue confirmar a origem.
