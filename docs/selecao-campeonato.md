# Seleção do campeonato

A página `selecao-campeonato.html` é a subseção do Brasileirão Série A 2026 em Tabelas. O ranking por Nota Sofascore é incorporado pelo widget oficial; a atribuição e o link de consulta permanecem visíveis. O Catimba não copia endpoints internos nem inventa notas. A disponibilidade e os critérios estatísticos são da fonte.

As seleções pessoais de Carlinhos e Tiba são independentes desse ranking. Cada perfil verificado pode salvar somente a própria seleção com onze nomes distintos, clube opcional e formação 4-3-3, 4-4-2 ou 3-5-2. Visitantes consultam somente as versões confirmadas. Uma revisão concorrente exige conferência explícita; o envio só aparece confirmado após retorno e leitura do servidor. Nomes digitados são escolhas dos apresentadores, não uma classificação oficial.

Os documentos ficam separados dos placares em `rooms/brasileirao-2026/seasonTeams/{participantId}`. As regras genéricas em `firebase/firestore.rules` acrescentam esse contrato mantendo os anteriores. Nenhum UID ou e-mail é publicado nos documentos da seleção. Rascunhos usam namespace próprio por conta, sala e participante; a ferramenta de migração ainda não exporta esse novo rascunho e conserva a indicação de cópia parcial.

Não é necessário um job de notícias para atualizar o widget. Ele é carregado diretamente do Sofascore. A coleta de notícias e a janela temporária de seis execuções não são alteradas por esta funcionalidade.

Fontes oficiais: https://corporate.sofascore.com/widgets e https://www.sofascore.com/pt/news/lideres-do-brasileirao-2026-gols-finalizacoes-nota-sofascore .
