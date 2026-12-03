# Cobertura do pós-rodada

O workflow existente `news.yml` continua programado em `17,37,57 * * * *` (UTC), sem IA ou console aberto. Ele coleta matérias publicadas, preserva a edição anterior de forma imutável, aplica relevância, ajusta a exibição dos fusos e publica os dois JSONs juntos com proteção contra uma atualização concorrente. O horário programado não é uma garantia de execução pontual da plataforma.

## Critério editorial

- Título e rebaixamento precisam de afirmação atual da fonte. Hipóteses, negações, títulos antigos, biografias e categorias de base não se tornam resultados confirmados por conter palavras como “campeão”.
- A entrega ou a festa de um título já garantido é cobertura do campeão. Isso não altera a data da conquista nem afirma que ela ocorreu no último jogo.
- A capa pode começar com até uma cobertura atual de campeão e uma de rebaixamento, publicadas nas últimas 48 horas. Depois entram até dois destaques já mantidos e as demais notícias relevantes, respeitando a diversidade de assuntos e clubes. Os timestamps da manutenção anterior não são reiniciados.
- A Copa do Brasil recebe crivo próprio para prévias decisivas. Uma prévia não informa um vencedor; resultados e matérias antigas não recebem essa classificação. As demais matérias continuam disponíveis por clube e região, incluindo o interior.

## Coleta e fotografias

Além dos RSS existentes, a coleta consulta o feed da Copa do Brasil e faz descoberta limitada na página da competição para recuperar matérias recentes que o RSS deixou de fora. A seleção preserva as cotas mínimas dos clubes e reserva poucas vagas para pautas de pós-rodada antes de preencher com notícias rotineiras.

Quando uma pauta prioritária não traz fotografia no RSS, o coletor pode consultar os metadados do artigo exato. Canonical, título e data precisam corresponder; a imagem continua restrita aos hosts já permitidos. Crédito de fotografia precisa estar associado à mesma imagem, inclusive quando a CDN muda apenas o tamanho. Autor da reportagem não é automaticamente o fotógrafo. Imagens genéricas de compartilhamento não são fotografias do evento. Falhas e timeouts preservam os dados válidos anteriores.

O corpo recebido para conferir metadados não é guardado na edição. Novos extratos continuam curtos, atribuídos à publicação; os resumos e comentários próprios existentes são preservados. Não há escrita automática de opiniões em nome de Carlinhos ou Tiba.

## Edição inicial de dezembro de 2026

A curadoria inicial inclui quatro matérias do ge, com as datas e fotografias reais de suas publicações: celebração do Flamengo, rebaixamentos de Botafogo e Internacional e ingressos da final Grêmio × Palmeiras. Os registros vencem em até sete dias da publicação e não recebem uma data nova em cada job. A regra de coleta futura não depende desses quatro URLs.

A fotografia da análise do Flamengo mostra jogadores na partida contra a Chapecoense; não é identificada como a fotografia do levantamento da taça. A foto de outra entrevista que mostra o troféu de 2025 não foi usada como registro de uma entrega em 2026. A prévia da Copa refere-se ao domingo, 6 de dezembro, às 16h de Brasília / 19h de Lisboa, conforme o texto da matéria e a tabela oficial da CBF.

Os fusos de publicação e as legendas continuam os mesmos: Brasília para notícias brasileiras, Lisboa para europeias e Nova York para as dos EUA. O horário da publicação não é tratado como horário em que a foto foi feita.
