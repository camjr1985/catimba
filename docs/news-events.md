# Atualização de notícias por eventos

O relógio existente continua programado para os minutos 17, 37 e 57. O workflow `news-events.yml` acrescenta um acionamento independente por conclusão bem-sucedida de outros jobs confiáveis da branch principal: qualidade, tabelas, inscritos, escalações, lives, jornal e manutenção.

O controlador lê a edição pelo commit imutável do feed. Se ela tiver pelo menos vinte minutos, chama o MESMO `news.yml`, no mesmo commit, com o publicador e a concorrência existentes. Se estiver recente, registra a idade e pula a coleta. `Run workflow` oferece recuperação manual com a mesma regra.

A origem é validada pelo repositório, branch, evento, ID e arquivo real do workflow; PRs, forks, repos privados e commits substituídos são recusados. Nenhum artefato ou código da execução anterior é baixado. A leitura possui apenas `contents:read` e `actions:read`; somente a chamada do publicador recebe `contents:write`.

Notícias, agenda e o próprio controlador não estão na lista de origens. Portanto a publicação não inicia uma cadeia que se renova. Não há espera longa, token externo, serviço pago ou IA.

Esse gatilho complementa o relógio e pode atualizar a edição mesmo quando um evento de cron não chegou. Ele depende de haver uma conclusão válida de outro job: não garante intervalo máximo de vinte minutos durante a ausência de eventos. Uma garantia independente da entrega de eventos do GitHub exigiria outro provedor de agendamento, que não é configurado aqui.

Validação local/CI: `node news-event-qa.cjs`. A prova operacional exige um run com `event=workflow_run`, gate `edition-due`, coleta concluída e readback da nova edição. Execução manual, push ou um gate pulado não substituem essa prova.
