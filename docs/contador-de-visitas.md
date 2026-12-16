# Contador público de visitas

Desde 16/12/2026 o portal usa o serviço gratuito Count API (countapi.mileshilliard.com), sem conta ou chave paga. Cada sessão de navegador em produção registra uma visita. Atualizações, abas de transmissão e testes locais usam somente leitura; uma resposta ambígua não provoca outro incremento.

O número principal é o total registrado desde 30/11/2026: 123 do último registro comprovado do CounterAPI.com, observado em 03/12/2026 às 22:44:44.281 UTC, mais a contagem nova iniciada em 16/12. Por exemplo, duas visitas novas resultam em 125 registradas. O intervalo sem dados entre 03/12 e 16/12 fica indicado na tela: este total é parcial, não uma reconstrução de todas as visitas perdidas. A identidade e as chaves locais anteriores permanecem preservadas. A evidência original está no workspace privado em `output/live-automatico-20261203/backend/audience-audit/readonly-counter-and-immutable.json`.

O contador externo e a cópia `lastKnown` guardam somente a contagem nova. A soma é feita uma única vez para exibição e para o campo `recordedTotal` do job de audiência. O job lê e guarda a última consulta válida na branch existente; falhas preservam o valor e o horário originais. Não incrementa nem redefine o contador. Com a página visível, a consulta automática ocorre a cada dois minutos; o job guarda uma cópia em seu agendamento existente. Inscritos, consentimento do Google Analytics, notícias, palpites e o job do Jornal mantêm seus fluxos próprios.

O contador é público e pode sofrer interferência de terceiros que conheçam sua chave; é uma medida indicativa por sessão, não uma contagem auditada de pessoas únicas. A disponibilidade depende do provedor. Documentação: https://countapi.mileshilliard.com/ .
