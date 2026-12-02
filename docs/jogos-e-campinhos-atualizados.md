# Jogos do dia e campinhos

A área Tabelas apresenta a agenda do Brasileirão junto da classificação. O dia dos jogos segue Brasília; cada horário também é apresentado em Portugal com a data correspondente. Às 21h30 de Brasília de 2 de dezembro de 2026 correspondem 00h30 de 3 de dezembro em Lisboa.

## Atualização das informações

- Agenda e dados da partida selecionada são consultados pela interface a cada minuto quando a área está ativa e a aba está visível. O detalhe do jogo é consultado quando está aberto.
- As prévias são reapuradas por `.github/workflows/lineups.yml`, nos minutos 8 e 38 de cada hora e por execução manual. A regra permanece ativa nas próximas rodadas e consulta o dia atual de Brasília; não está presa aos dez jogos iniciais. O agendamento é uma tentativa periódica a cada 30 minutos, sujeito à disponibilidade do GitHub e das fontes, sem promessa de horário exato.
- O coletor lê a agenda pública da ESPN, publicações completas do ge identificadas no feed e as fontes cadastradas na última cópia. O resultado é publicado somente em `codex/sports-lineups-feed/probable-lineups-data.json`. A semente da main permite a primeira abertura e funciona como alternativa se o feed não responder.
- O arquivo remoto tem consulta periódica de cinco minutos na interface. Uma atualização não reinicia o aplicativo nem interfere no campo de um palpite em edição.

## Regras de identificação

Uma prévia pertence ao campeonato, temporada, dia, confronto e identificador da partida verificados na agenda. Exigem-se onze nomes únicos e um goleiro. Uma lista de desfalques não é usada como escalação. Dúvidas entre atletas permanecem explícitas; nomes, treinadores e reservas não são completados por suposição.

O horário de atualização editorial vem dos metadados da reportagem. A informação do treinador possui origem e data próprias quando sua comprovação está em outra publicação. O horário de um vídeo incorporado não representa a atualização da notícia. Entre fontes verificáveis para o mesmo jogo, a informação mais recente tem preferência. A relação informada pela ESPN só substitui a prévia quando os participantes da partida e os onze titulares são identificados corretamente.

O gramado é uma representação tática ilustrativa. Ajustes de posição são locais e não publicam uma nova escalação dos clubes nem alteram os palpites confirmados dos apresentadores. A sincronização de placares por Google permanece independente.

## Falhas e concorrência

Uma consulta que falha mantém a última cópia com a data original e indicação de cópia anterior. Ausência de novidade não altera `updatedAt`. A virada do dia não apresenta a prévia de ontem como escalação de hoje. Sem dados verificáveis, a interface informa a indisponibilidade.

O workflow preserva a base capturada antes da coleta e cria um commit com apenas o JSON de escalações. Uma atualização concorrente da branch impede o avanço por fast-forward; não há force, adoção de outra base ou repetição automática da escrita. Código, notícias, main, Firebase e palpites não são destinos de publicação do coletor.

O coletor carrega o cadastro local validado de `club-catalog-data.json`, incluindo os 435 clubes catalogados, sem consulta adicional de rede. Preserva os vinte nomes já publicados em 2026 e só aceita aliases adicionais únicos; homônimos ambíguos ficam sem identidade automática. Quando o nome curto é ambíguo, o canônico pode ser um alias qualificado já existente e único no cadastro, como `Guarani-SP` ou `Náutico-PE`; não se inventa um rótulo nem se concede o nome curto a outro clube. Se não há canônico seguro, o perfil permanece sem cobertura. O ID da ESPN é conferido quando existe no cadastro. Quando está ausente, o nome ou alias único precisa coincidir, e os IDs numéricos distintos da própria agenda acompanham o novo confronto em `homeTeamId` e `awayTeamId`. Cópias antigas sem esses dois campos continuam válidas.

Confrontos novos e números de rodada vêm da agenda verificada. Uma temporada nova pode substituir a anterior quando há prévias completas comprovadas para seus jogos; listas antigas não são transportadas para um confronto novo. Clube desconhecido, nome ambíguo ou ID divergente gera aviso de cobertura, em vez de afirmar que não há jogos. Novos cadastros ainda precisam de fontes e aliases verificados, e a publicação das prévias depende da disponibilidade das reportagens. A regra não garante cobertura universal nem transforma ausência de dados em escalação confirmada.

## Evidência da implementação

A coleta inicial de 2 de dezembro foi conferida contra as fontes completas: dez jogos, vinte equipes e 220 nomes principais. Os 25 casos Node iniciais foram preservados e receberam regressões de rodada, dia, temporada, clube promovido, aliases ambíguos e IDs. As regressões usam fixtures sintéticas exclusivamente no teste; não publicam partidas nem jogadores fictícios no feed. A publicação e os testes da interface precisam ser registrados na entrega da fonte integrada; os testes do coletor não certificam navegadores.
