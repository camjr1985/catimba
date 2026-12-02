# Jogos do dia e campinhos

A área Tabelas apresenta a agenda do Brasileirão junto da classificação. O dia dos jogos segue Brasília; cada horário também é apresentado em Portugal com a data correspondente. Às 21h30 de Brasília de 2 de dezembro de 2026 correspondem 00h30 de 3 de dezembro em Lisboa.

## Atualização das informações

- Agenda e dados da partida selecionada são consultados pela interface a cada minuto quando a área está ativa e a aba está visível. O detalhe do jogo é consultado quando está aberto.
- As prévias são reapuradas por `.github/workflows/lineups.yml`, nos minutos 8 e 38 de cada hora e por execução manual. O agendamento do GitHub é sujeito à disponibilidade do serviço.
- O coletor lê a agenda pública da ESPN, publicações completas do ge identificadas no feed e as fontes cadastradas na última cópia. O resultado é publicado somente em `codex/sports-lineups-feed/probable-lineups-data.json`. A semente da main permite a primeira abertura e funciona como alternativa se o feed não responder.
- O arquivo remoto tem consulta periódica de cinco minutos na interface. Uma atualização não reinicia o aplicativo nem interfere no campo de um palpite em edição.

## Regras de identificação

Uma prévia pertence ao campeonato, temporada, dia, confronto e identificador da partida verificados na agenda. Exigem-se onze nomes únicos e um goleiro. Uma lista de desfalques não é usada como escalação. Dúvidas entre atletas permanecem explícitas; nomes, treinadores e reservas não são completados por suposição.

O horário de atualização editorial vem dos metadados da reportagem. A informação do treinador possui origem e data próprias quando sua comprovação está em outra publicação. O horário de um vídeo incorporado não representa a atualização da notícia. Entre fontes verificáveis para o mesmo jogo, a informação mais recente tem preferência. A relação informada pela ESPN só substitui a prévia quando os participantes da partida e os onze titulares são identificados corretamente.

O gramado é uma representação tática ilustrativa. Ajustes de posição são locais e não publicam uma nova escalação dos clubes nem alteram os palpites confirmados dos apresentadores. A sincronização de placares por Google permanece independente.

## Falhas e concorrência

Uma consulta que falha mantém a última cópia com a data original e indicação de cópia anterior. Ausência de novidade não altera `updatedAt`. A virada do dia não apresenta a prévia de ontem como escalação de hoje. Sem dados verificáveis, a interface informa a indisponibilidade.

O workflow preserva a base capturada antes da coleta e cria um commit com apenas o JSON de escalações. Uma atualização concorrente da branch impede o avanço por fast-forward; não há force, adoção de outra base ou repetição automática da escrita. Código, notícias, main, Firebase e palpites não são destinos de publicação do coletor.

O reconhecimento inicial dos nomes contempla os clubes da Série A de 2026. A entrada de clubes em outra temporada precisa de aliases verificados; uma fonte não reconhecida fica sem prévia automática até essa atualização. Isso não transforma ausência de cobertura em escalação vazia confirmada.

## Evidência da implementação

A coleta inicial de 2 de dezembro foi conferida contra as fontes completas: dez jogos, vinte equipes e 220 nomes principais. O coletor passou 25 casos Node e uma repetição real conservou o corpo e a data do snapshot sem alterações. A publicação e os testes da interface precisam ser registrados na entrega da fonte integrada; os testes do coletor não certificam navegadores.
