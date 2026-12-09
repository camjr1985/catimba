# Validação de partidas e borderôs

## Fonte esportiva

A ESPN continua como fonte principal, com o relógio e os eventos fornecidos por ela. O contrato em `scripts/match-validation.cjs` compara somente partidas explicitamente mapeadas, com campeonato, temporada, início, mandante e visitante iguais. Compara placar, estado e eventos identificados, sem estimar um relógio comum. Dados incompletos, atrasados ou sem acesso autorizado não contam como concordância.

**SofaScore não está conectado.** Não há API pública autorizada confirmada para este projeto. `scripts/check-match-validation.cjs` registra `not-checked / authorized-secondary-source-required`, com zero consultas secundárias. Não instala widget, índice ou scraping de endpoints privados. A conexão real, seus mapeamentos e sua quota dependem de uma fonte autorizada. Os testes sintéticos do comparador não são prova de conferência real com SofaScore.

## Coleta financeira no GitHub

O workflow `football.yml` mantém a coleta de documentos na agenda horária existente. Depois da descoberta, `update-bordero-values.cjs` baixa no máximo 12 PDFs registrados por execução, até 3 MB cada, sem seguir redirecionamentos. Usa `pdftotext -layout`, timeout e layouts reconhecidos. Sucesso é reutilizado por sete dias; falha tem intervalo mínimo de seis horas. Não há IA, OCR automático ou serviço pago.

Cada documento precisa confirmar data, mandante, visitante e competição. Um layout desconhecido, PDF escaneado, ambiguidade ou indisponibilidade preserva os valores anteriores e registra a tentativa. Links da CBF não são apresentados como números já extraídos. Na prova de rede de 09/12/2026 o exemplo da CBF ficou inacessível; FAF e FPF responderam normalmente.

São separados: público total, pagante, ingressos vendidos, capacidade total do estádio, capacidade liberada para a partida, renda bruta e líquida e moeda. A carga de ingressos não é capacidade. Vendidos não são público presente. Renda líquida pode ser negativa. Ausência não é zero. Valores de moedas diferentes não são convertidos ou somados como BRL.

`financialFetchedAt` identifica a última leitura numérica válida; `financialCheckedAt` identifica a tentativa mais recente. Hash do PDF, versão do parser e páginas dos campos ficam na evidência. A publicação recupera os arquivos do mesmo commit e rejeita alteração concorrente do feed antes de publicar com `force:false`.

## Cobertura real

- CBF: links já descobertos das Séries A/B/C/D; leitura financeira adicionada para layouts reconhecidos. O acesso aos PDFs pode falhar. Esta versão não descobre automaticamente os borderôs da Copa do Brasil.
- Amazonas: sete boletins registrados da federação. São Paulo: um boletim oficial da Paulista A2, Juventus–Taubaté de 21/01/2026. Não equivale a cobertura integral desses campeonatos.
- Os 14 relatórios anteriores do Sport são preservados e continuam atribuídos ao clube, sem mudar sua origem para a federação pernambucana.
- As 27 federações continuam como fontes de consulta por UF; não existe coletor financeiro completo para todas elas nesta versão.
- UEFA: público oficial da Champions, com ligação a partidas apenas por competição, temporada, início exato e nomes ordenados inequívocos. Não há renda publicada nessa fonte. Não há cobertura financeira automática de toda a Europa, FIFA ou CONMEBOL.

Novos conectores oficiais precisam de fonte, documento real, identidade e regressões próprias. Não usar a federação do clube mandante como substituta da organizadora de uma competição internacional.
