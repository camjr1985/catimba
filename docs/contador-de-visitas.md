# Contador público de visitas

Desde 16/12/2026 o portal usa o serviço gratuito Count API (countapi.mileshilliard.com), sem conta ou chave paga. Cada sessão de navegador em produção registra uma visita. Atualizações, abas de transmissão e testes locais usam somente leitura; uma resposta ambígua não provoca outro incremento.

A contagem nova tem data própria. Não soma nem estima o período em que o serviço anterior ficou indisponível. O último registro comprovado do CounterAPI.com continua separado: 123, observado em 03/12/2026 às 22:44:44.281 UTC. A identidade e as chaves locais anteriores permanecem preservadas. A evidência original está no workspace privado em `output/live-automatico-20261203/backend/audience-audit/readonly-counter-and-immutable.json`.

O job de audiência lê o contador novo, guarda a última consulta válida na branch de dados existente e mantém seu horário original quando ocorre falha. Não incrementa nem redefine o contador. O portal pode mostrar essa cópia com a indicação de última contagem válida. Inscritos, consentimento do Google Analytics, notícias e palpites mantêm seus fluxos próprios.

O contador é público e pode sofrer interferência de terceiros que conheçam sua chave; é uma medida indicativa por sessão, não uma contagem auditada de pessoas únicas. A disponibilidade depende do provedor. Documentação: https://countapi.mileshilliard.com/ .
