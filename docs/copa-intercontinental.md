# Copa Intercontinental da FIFA

Consulta conferida em 7 de dezembro de 2026. A competição anual de clubes usa `fifa.intercontinental_cup` (ESPN 22902). `fifa.intercontinental.cup`, com ponto, é uma competição diferente da Índia. Ela também não deve ser confundida com o Mundial de Clubes de 32 equipes.

O catálogo reutiliza os motores existentes de calendário, agenda, estatísticas e confrontos eliminatórios. Não há classificação por pontos. O campeão só pode ser mostrado após uma final concluída e com vencedor confirmado pela fonte.

## Jogos finais de 2026

| Data | Fase | Jogo | Brasília | Lisboa | Evento ESPN |
| --- | --- | --- | --- | --- | --- |
| 09/12/2026 | Dérbi das Américas | Palmeiras × Toluca | 14h | 17h | 401931552 |
| 12/12/2026 | Copa Challenger | Vencedor do Dérbi × Mamelodi Sundowns | 14h | 17h | 401931575 |
| 16/12/2026 | Final | Paris Saint-Germain × Vencedor da Copa Challenger | 13h | 16h | 401931554 |

Os instantes UTC permanecem na fonte (`17:00Z`, `17:00Z`, `16:00Z`); a interface formata os fusos com `Intl`. Os jogos anteriores da edição, em agosto e setembro, continuam no calendário completo.

## Participantes ainda não definidos

`competitionParticipantDisplay(fixture, side)` devolve `{label, pending}` para a apresentação. Não muda `home`, `away`, IDs, data ou qualquer identidade da ESPN. O consumidor pode mostrar o vencedor da fase anterior, mas deve ocultar escudo e campinho do participante pendente. Um nome não reconhecido não pode ser transformado em time confirmado.

A ESPN usa `second-round` tanto para o jogo de setembro quanto para o Dérbi das Américas. O motor mantém “Segunda fase” nesse slug em vez de atribuir o mesmo troféu a dois jogos distintos. `playoff` é apresentado como “Copa Challenger”; `final` continua “Final”.

## Campinhos e números

O catálogo por si só disponibiliza o torneio aos seletores existentes. A integração contextual de campinhos em Tabelas precisa habilitar esta competição separadamente. `table-matchday` atualmente aceita apenas Brasileirão do dia; não se deve carregar ou adaptar as prévias do Brasileirão para a Intercontinental.

A API ESPN da partida Palmeiras × Toluca foi consultada e ainda não trouxe jogadores titulares: só os nomes dos times em `rosters`. Até haver 11 titulares identificados e fonte válida, a interface deve informar que aguarda a escalação. Os módulos existentes já leem gols/autores, cartões, substituições e estatísticas; eles devem continuar atualizados no cliente durante jogos, sem esperar o job de notícias de 20 minutos.

As posições arrastadas dos campinhos permanecem locais. A inclusão da competição não habilita palpites online novos, não altera autenticação, Rules ou placares salvos e não adiciona job ou serviço de IA.

## Fontes

- [FIFA: tabela oficial de jogos de 2026](https://www.fifa.com/pt/tournaments/mens/intercontinentalcup/2026/articles/tabela-jogos-copa-intercontinental-fifa-catar-2026)
- [FIFA: participantes, formato e histórico](https://www.fifa.com/en/tournaments/mens/intercontinentalcup/2026/articles/teams-dates-venues-history)
- [FIFA: Toluca enfrenta Palmeiras em 9 de dezembro](https://www.fifa.com/pt/tournaments/mens/intercontinentalcup/2026/articles/copa-intercontinental-toluca-elenco)
- [ESPN: calendário da competição anual](https://www.espn.com.br/futebol/calendario/_/liga/fifa.intercontinental_cup)
- [CBF: Palmeiras campeão da Copa do Brasil em 6 de dezembro, Grêmio vice](https://www.cbf.com.br/futebol-brasileiro/noticias/copa-brasil-masculino/a/palmeiras-e-penta-da-copa-do-brasil)

O Palmeiras participa da Intercontinental como campeão da Libertadores. O título da Copa do Brasil não é a vaga nesse torneio.

## Verificação proporcional

Execute `node intercontinental-qa.cjs`, `node competition-calendar-qa.cjs` e `node competition-hierarchy-qa.cjs`. Os testes são locais e sintéticos, verificam contratos e preservação; não são teste de jogo ao vivo nem de interface visual publicada.
