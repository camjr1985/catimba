# Foco editorial nos clubes da Série A

## Capa direta atual

Os quatro destaques e a lista geral de notícias recentes usam os 12 clubes prioritários: Palmeiras, Corinthians, São Paulo, Santos, Flamengo, Vasco, Fluminense, Botafogo, Cruzeiro, Atlético-MG, Grêmio e Internacional. Notícias comuns precisam ter até seis horas; não se preenche uma vaga com matéria antiga ou de outro clube. Título confirmado, preparação para a próxima disputa continental e vice-campeonato conservam as exceções esportivas existentes de até 48 horas, sempre com a data original.

A cobertura regional autorizada continua nas faixas abaixo: Bahia, Vitória, Fortaleza, Ceará, Sport, Náutico, Santa Cruz, Remo, Paysandu, Avaí, Figueirense e Chapecoense. Não concorre com os 12 clubes pelos destaques. Busca e páginas dos clubes preservam as demais notícias dentro da retenção existente de sete dias. Matérias rotineiras de férias, administração ou popularidade nas redes ficam fora da seleção principal; um fato esportivo classificado, como contratação ou lesão grave, não é excluído só por mencionar férias ou um dirigente.

Remo e Paysandu têm a faixa Norte, mantendo sua cobertura visível ao saírem dos destaques. O mesmo módulo faz a seleção no cliente e no job do GitHub. `scripts/validate-home-edition.cjs` exige um clube prioritário nos destaques e na lista geral, e permite a lista regional somente nas faixas. A validação continua antes da publicação atômica do feed, sem IA e sem alterar o agendamento. Testes focais: `node direct-home-qa.cjs` e `node home-publication-qa.cjs`.

## Seletor de relevância usado nos contextos filtrados

A capa usa os 20 clubes identificados no cadastro da Série A de 2026: competição `brasileirao`, divisão `a` e temporada `2026`. Isso não promove automaticamente clubes para 2027. As faixas regionais, o futebol do interior e amador, a busca e a cobertura dos outros clubes continuam disponíveis.

No grupo de notícias recentes, fatos urgentes já classificados com importância de pelo menos 84 continuam à frente. Depois vêm os clubes dessa Série A e os demais, mantendo as faixas de frescor de quatro e oito horas e a relevância dentro de cada grupo. Essa regra muda a capa, sem excluir notícias das listas ou pesquisas.

A seleção mantém três acontecimentos elegíveis das últimas 12 horas, com diversidade de eventos e clubes. Um resultado afirmativo de título ou rebaixamento de um clube dessa Série A pode ocupar a quarta posição entre 12 e 48 horas da publicação original. Só se reserva esse clube antecipadamente quando há três notícias recentes distintas de outros clubes; edições escassas continuam mostrando a cobertura recente disponível. A reserva não renova datas nem o prazo de retenção e não abrange projeções, negações, incidentes ou títulos históricos.

Se houver uma notícia urgente atual do mesmo clube, a reserva anterior cede: o fato grave das últimas 12 horas continua elegível para a primeira posição e o título anterior segue a diversidade normal da capa.

Títulos compostos como bicampeão e pentacampeão seguem as mesmas guardas de resultado confirmado. Menção a uma final em atuações, expulsões ou balanço de público não basta para chamar uma matéria de prévia. Essa classificação exige um sinal de preparação da partida, como horário, escalações, transmissão ou ingressos para a decisão.

Preparação esportiva explícita para o Intercontinental ou Mundial de Clubes — treinos, atividades e convocados — recebe prioridade sobre curiosidades de viagem. Isso não transforma uma preparação em resultado ou escalação confirmada. Quando a capa já apresenta o resultado do clube, sua preparação esportiva recebe prioridade na faixa regional, mantendo o teto existente de duas matérias por clube e a publicação original. A preparação também continua disponível na página do clube.

O processo é determinístico e não utiliza IA, API paga ou novos jobs. Mantém o coletor e o publicador existentes; não gera análise ou comentário dos apresentadores. Os resumos próprios existentes e os comentários autorais permanecem intactos, assim como as datas, fontes, fotografias e créditos fornecidos.

Validação focal: `node serie-a-focus-qa.cjs`, além das suítes existentes de impacto, pós-rodada, frescor, temas e retenção. O replay privado de 7 de dezembro serve como evidência de seleção daquele conjunto de notícias, não como classificação permanente de um clube.

## Lista direta da capa — 7 de dezembro

Palmeiras, Grêmio, Flamengo, Corinthians, São Paulo, Vasco, Santos, Fluminense, Botafogo, Bahia, Vitória, Fortaleza, Ceará, Sport, Náutico, Santa Cruz, Remo, Paysandu, Avaí, Figueirense, Chapecoense. Essa é uma lista editorial e inclui clubes de outras divisões; não altera a filiação ou a divisão no cadastro.

Na capa direta, o título afirmativo mais recente de até 48 horas abre a edição. Em seguida vem a preparação esportiva para a próxima disputa do campeão, se fornecida pela fonte, também limitada a 48 horas. Uma referência explícita ao vice-campeonato permite destacar a atualização recente desse clube. As demais manchetes e a lista geral da capa têm no máximo seis horas e são ordenadas da mais recente para a mais antiga. Sem fonte recente, não se inventa uma notícia para preencher posição. Notícias importantes mais antigas continuam na seção regional, busca e página do clube, dentro da janela existente de sete dias.

As datas originais não são renovadas. O script não redige comentários com IA: resumos próprios existentes e novos textos editoriais pontuais são preservados; extratos automáticos permanecem atribuídos à fonte.
