# Lives automáticas do Catimba

O coletor consulta a interface pública de transmissões dos dois canais. O selo nativo “AO VIVO”, ligado à identidade do canal e ao ID do vídeo, é a evidência utilizada. Título, horário anunciado, RSS ou simplesmente existir uma página de vídeo não confirmam uma live.

## Agendamento e publicação

O workflow de futebol já possui execuções reais de `schedule`. Ele passa a chamar o mesmo motor de lives, no mesmo commit, pelos horários combinados abaixo, em UTC:

- Horário original preservado: `41 * * * *`.
- Horários novos: `1,6,11,16,21,26,31,36,46,51,56 * * * *`.

A união tem 12 horários por hora, 288 por dia, com intervalo circular de cinco minutos. Os dois conjuntos não se sobrepõem. A coleta pesada de tabelas continua somente no horário original: 24 execuções previstas por dia. Os 264 horários adicionais executam apenas a conferência de lives.

`live-highlight.yml` é reutilizado por `workflow_call`; seu cron próprio é removido. Seus gatilhos de push e execução manual, seus testes de fonte, o publicador único e o controle de concorrência continuam disponíveis. O job chamador recebe somente `contents: write`; não existe token externo, `actions: write`, herança de segredos, cadeia de jobs que se reinicia ou serviço de IA.

Os novos horários e a entrada manual exclusiva usam `catimba-live-caller-football`. O horário original e os eventos de coleta de futebol mantêm `catimba-football-feed`. O motor chamado continua em `catimba-live-feed`, distinto dos grupos de quem o chama. No minuto 41, futebol e lives são verificados; uma coleta pesada não bloqueia os demais horários de lives pelo grupo original.

## Conferência manual do caminho reutilizado

Em **Atualizar tabelas e documentos oficiais → Run workflow**, `live_only` é booleano e começa em `false`. O padrão executa a coleta original de futebol. Marcar `true` executa somente a chamada do motor de lives. A condição verifica `toJSON(inputs.live_only) == 'true'`; texto apenas parecido com um booleano não ativa essa entrada.

Esse teste manual permite conferir a chamada reutilizada, as permissões e a publicação sem esperar um próximo cron. Ele não comprova agendamento automático.

## Estados e limites

Os estados públicos são `live`, `offline` e `unknown`. Uma lista parcial sem selo de live ou uma falha de fonte produz `unknown`. O estado anterior não é reaproveitado como confirmação atual. O destaque confirmado expira após oito minutos, sem ampliar esse prazo por causa de uma falha do agendador. Os links permanentes para os canais continuam disponíveis.

O GitHub pode atrasar ou descartar eventos agendados. A configuração de cinco minutos é uma programação, não uma garantia de execução nesse intervalo. O histórico anterior mostrou execuções criadas entre 18 e 33 minutos depois do horário declarado anterior mais próximo; isso não estabelece uma causa única para os eventos ausentes de lives.

## Verificação da entrega

Antes de publicar, executar `node live-schedule-qa.cjs`. A suíte lê e avalia as expressões reais dos dois YAMLs, os horários, as entradas manuais, os limites de repositório/branch, as permissões e a separação de concorrência. Também compara o corpo original da coleta pesada e o corpo do motor de lives byte a byte com a fonte aprovada.

A árvore da publicação deve alterar somente os dois workflows, essa suíte e este documento. Scripts de fonte/publicação, UI, autenticação e palpites não fazem parte deste delta.

A comprovação automática exige um evento **`schedule` do workflow de futebol ID 435700240**, no commit aprovado ou descendente. Nos novos horários, a coleta pesada deve estar pulada e o job reutilizado de lives deve concluir com sucesso, seguido de confirmação do relógio e da cópia imutável publicada. No horário original, os dois caminhos são esperados. Push e execução manual são registrados separadamente. A ausência de eventos próprios de `schedule` no antigo workflow de lives é esperada após a remoção de seu cron.

Referências oficiais: [eventos de workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows), [reutilização no mesmo commit](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows), [contexto, concorrência e permissões de workflows reutilizáveis](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations).

## Conferência adicional pelas notícias

Cada execução do motor de notícias também chama `live-highlight.yml`, no mesmo commit, em paralelo à coleta de notícias e ao Jornal. Isso inclui a agenda de notícias e seu contorno por eventos elegíveis. O job só roda na main do Catimba, usa a permissão de escrita já necessária ao publicador e não cria outro coletor nem outro agendamento. O grupo do publicador de lives continua separado do grupo de notícias; chamadas concorrentes usam o mesmo publicador e sua verificação de estado/CAS.

O destaque aparece somente com selo público de transmissão ativa, ID do vídeo e canal conferidos. Quando confirmado, mostra o link direto da live; programação futura, título ou vídeo gravado não ativam o aviso. O prazo de oito minutos e a expiração do cliente permanecem inalterados. Uma execução bem-sucedida com estado `unknown` confirma a consulta/publicação, não confirma uma live ativa. O GitHub pode atrasar os horários programados; esta chamada adicional amplia as oportunidades de consulta, sem garantir aviso instantâneo.

Verificação focal: `node news-live-qa.cjs`, além dos testes existentes do coletor/publicador e de `news-bridge-qa.cjs`.
