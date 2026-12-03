# Ponte temporária de notícias, sem IA

O workflow `news-bridge.yml` é um contorno temporário e finito, iniciado somente por uma ação manual `workflow_dispatch` na `main`. Não é um cron alternativo permanente e não prova recuperação do agendamento automático. Não usa IA, serviços pagos, segredos adicionais, permissão `actions: write` ou chamadas para disparar outro workflow.

Antes de emitir o plano, o helper exige exatamente `camjr1985/catimba`, `refs/heads/main` e a indicação textual `false` para repositório privado. A indicação vem de `toJSON(github.event.repository.private)`. Valor ausente, nulo, diferente ou um repositório privado interrompe o plano sem liberar os publishers. A ponte destina-se somente à `main` pública do Catimba.

A entrada permite escolher **2, 3 ou 6 tentativas de publicação**, com padrão 6 e máximo 6. A primeira chamada do motor começa após o planejamento. Depois que cada chamada anterior termina, a ponte faz uma **pausa real de 1.200 segundos (20 minutos)** antes de liberar a próxima. Ela não recupera janelas antigas nem faz publicações de compensação em sequência.

Com 6 tentativas, há cinco pausas: **100 minutos de espera**, além da duração das coletas, preparação dos jobs e filas do GitHub. Portanto a duração total pode ultrapassar duas horas. A quantidade escolhida define tentativas; uma coleta ou publicação pode falhar, e não há promessa de igual número de commits bem-sucedidos.

## Mesmo motor e bloqueios separados

Cada publicação usa `./.github/workflows/news.yml` no mesmo commit da ponte. O motor, suas regras de relevância, a recuperação da edição atual e a publicação atômica permanecem intactos. Cada chamada lê novamente a origem H corrente de `codex/news-feed`; uma falha anterior não autoriza usar uma cópia antiga ou forçar a referência.

As pausas são jobs próprios, com permissão de leitura. O grupo `catimba-news-bridge` da ponte é diferente do grupo `catimba-news-feed` do motor. A ponte não segura o bloqueio de publicação durante os intervalos; outras coletas podem usar o motor enquanto ela espera.

O grafo contém somente um plano, seis chamadas possíveis do publicador e cinco pausas possíveis. Não há laço de workflows, chamada REST de dispatch, autoencadeamento ou reinício. Jobs além da quantidade escolhida ficam desabilitados.

## Relógio e cancelamento

O helper `scripts/news-bridge-clock.cjs` mantém a âncora UTC somente como metadado do início. A âncora não escolhe horários de liberação. Cada pausa selecionada executa uma única espera fixa de 1.200 segundos; não há entrada ou variável de ambiente para reduzir esse intervalo. As cinco pausas têm ordinais de 1 a 5, e o helper recusa uma âncora futura ou um ordinal incompatível com a quantidade escolhida.

Falha de uma publicação permite tentar a seguinte depois de outra pausa completa. Falha da pausa não libera seu publisher. Cancelar o workflow impede as chamadas seguintes. Um cancelamento durante uma gravação já em execução depende das proteções atômicas do motor, que a ponte não altera.

O workflow usa somente o runner padrão do repositório público. Não depende de computador, conversa do Codex ou navegador aberto. Esperas ainda consomem tempo de runner; a quantidade de jobs é finita e cada job de pausa tem timeout de 25 minutos. Filas podem aumentar os intervalos, mas não abreviam a pausa real entre chamadas.

## Conferência

`node news-bridge-qa.cjs` verifica entradas, âncora UTC, pausa fixa, falha e cancelamento, saídas seguras para `GITHUB_OUTPUT`, grafo finito, permissões e hash imutável do motor. A descoberta automática de `scripts/run-regressions.cjs` inclui essa suíte.

Uma execução real da ponte e seus commits no feed precisam ser conferidos. Mesmo quando a ponte publica corretamente, o cron normal permanece uma verificação separada. Ao terminar a quantidade escolhida, não existe renovação automática.
