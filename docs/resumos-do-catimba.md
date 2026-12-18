# Leitura da matéria e síntese do Catimba

O atualizador de notícias seleciona até quatro matérias novas por execução, priorizando a capa e os clubes da cobertura. Ele abre a URL canônica e lê os parágrafos do corpo da matéria. Legendas de vídeo, publicidade e links de recomendação não são usados como corpo. A publicação original e sua data permanecem identificadas.

A síntese é redigida por Qwen2.5-7B-Instruct, executado localmente em CPU no runner padrão público do GitHub. Não usa API de inferência, chave externa, runner premium, cache ou artefato pago. O job exige o repositório público autorizado antes da preparação do modelo. Os pesos oficiais estão fixados por revisão e SHA-256. A execução é limitada pelo número de matérias, tamanho do texto e prazo do job.

O texto precisa passar por validação de estrutura, extensão, nomes e números presentes na fonte, negociações não promovidas a negócios fechados e reprodução literal excessiva. Essas verificações reduzem erros; não equivalem a revisão humana universal. A apresentação identifica a síntese como automática no crédito da leitura, sem atribuir opiniões a Carlinhos ou Tiba.

Resumos curtos e completos são aceitos a partir de 16 palavras. Não há exigência de chegar a 40 palavras quando o fato já foi explicado; frases genéricas de benefício, substituições não relatadas e anúncios oficiais sem apoio na fonte são recusados. O leitor usa o mesmo limite do publicador e mantém os parágrafos inteiros. Um modificador terminal como “a partir de agora” é removido quando a fonte não informa esse início, preservando a frase completa.

Um rascunho reprovado recebe até duas tentativas adicionais de reescrita no mesmo modelo local. Cada tentativa usa o motivo da rejeição, a extensão anterior e notas extraídas de até quatro parágrafos inteiros da mesma matéria, limitados a 260 palavras. O resultado precisa passar novamente pelos critérios de fidelidade. Texto curto não é completado com frases genéricas nem cortado para caber. Se ainda reprovar, continua pendente para a próxima atualização.

Em todas as matérias, o modelo primeiro organiza de duas a três notas factuais curtas, nomeando os agentes e suas ações. A redação usa essas notas; se reprovar, a próxima tentativa recebe também o motivo da rejeição, sem reutilizar o rascunho descartado como texto-base. As notas permanecem apenas na memória do processo, não viram matéria nem arquivo publicado. O resumo final continua sendo validado contra os parágrafos originais completos, inclusive nomes, números e negociações.

Antes da aprovação, uma checagem separada compara todas as afirmações do resumo com os parágrafos da fonte: quem fez a ação, a quem pertence cada atributo e o significado dos valores. Veredito negativo, ausente ou malformado mantém o texto pendente e orienta a reescrita; a próxima tentativa refaz também as notas quando há erro factual. A checagem usa o mesmo modelo local, com formato estrito, e reduz erros sem equivaler a revisão humana universal. A relação numérica de aumentar ou diminuir valores na mesma unidade também é conferida por regra direta.

As matérias de futebol pendentes continuam elegíveis durante os sete dias da janela do feed, incluindo clubes regionais. Até duas vagas do lote ficam com os destaques prioritários; as restantes percorrem as outras pendências em rotação por ciclo de vinte minutos. As duas filas são intercaladas para dar espaço ao acervo mesmo quando o prazo termina antes de processar o lote inteiro. O limite de quatro matérias por execução permanece, sem excluir uma pendência só porque passou de 24 horas.

A geração e as correções compartilham um orçamento de catorze minutos por lote. O modelo interrompe a geração ao atingir esse prazo; um rascunho incompleto não é publicado. As sínteses já aprovadas no lote seguem para a publicação normal, e as demais matérias aguardam o próximo ciclo. O limite de quatro matérias por execução e o prazo externo do job permanecem preservados.

Os resumos editoriais e comentários anteriores não são sobrescritos. Uma síntese automática é vinculada ao título, URL e data da matéria. Uma mudança desses fatos invalida o vínculo. A publicação continua usando a transação e o controle de concorrência existentes: somente os dois JSONs de notícias, com a versão-base conferida antes da troca do ref.

Notícias sem texto pronto aguardam a leitura; o job não publica cartões com mensagem genérica para substituir informações. O leitor mantém os parágrafos inteiros. A mesma rotina existente de atualização a cada vinte minutos é utilizada, sem cron duplicado.

Na imagem de uma final concluída do ge, a foto de pós-jogo precisa pertencer ao mesmo confronto, data e equipe campeã, ter legenda de conquista e crédito vinculado. Não se usa escudo, capa genérica ou foto de outra edição como imagem do campeão. A foto do PSG com a taça de 16/12/2026 foi conferida e tem crédito Ibraheem Al Omari / Reuters, via ge.
