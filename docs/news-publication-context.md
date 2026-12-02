# Horário, fonte e continuidade das notícias

O workflow `news.yml` mantém a coleta de duas em duas horas e prepara a leitura sem modelo de IA ou API paga. Os resumos próprios e os comentários já escritos permanecem intactos. Notícias sem texto próprio continuam identificadas como extratos da publicação original; o script não cria opinião atribuída aos apresentadores.

## Horário de publicação

A mesma função é usada pelo job, pela capa, pelo leitor e pelo gerador das páginas estáticas:

- Clubes brasileiros: `America/Sao_Paulo`, exibido como Brasília.
- Clubes europeus: `Europe/Lisbon`, exibido como Lisboa.
- Notícias dos Estados Unidos: `America/New_York`, exibido como Nova York, conforme escolha expressa do usuário.

As identidades conhecidas dos clubes e as jurisdições verificadas das competições prevalecem sobre simples menções textuais. Uma notícia sobre um clube europeu em viagem ao Brasil continua com a referência de Lisboa. Notícias brasileiras ou dos EUA explicitamente identificadas também têm cobertura quando não há clube no catálogo. Para conteúdo sem identificação suficiente, Lisboa permanece como referência padrão, sem atribuir um país fictício à notícia.

`publishedAt` continua sendo o instante UTC original. A formatação usa as regras de horário de verão do fuso selecionado e inclui a data, inclusive quando a conversão cruza a meia-noite. A data `checkedAt` dos textos editoriais não é transformada em um horário de autoria.

## Imagens

A legenda identifica o publicador real, por exemplo `Fonte: ge`, `Fonte: TNT Sports` ou `Fonte: Lance!`. Ela preserva o nome do fotógrafo/agência quando fornecido. O horário indicado como `Publicação` pertence à notícia: não é uma data de captura da fotografia. O rótulo não cria uma fonte nova no coletor nem substitui a atribuição por um nome de exemplo.

## Destaques em acompanhamento

Até dois acontecimentos graves podem reservar duas das quatro posições da capa por até 48 horas desde a primeira seleção. As duas posições restantes ficam disponíveis para acontecimentos novos. Os metadados `impactStartedAt` e `impactUntil` registram o intervalo absoluto: a coleta seguinte não reinicia o prazo. Correções ou negações da fonte encerram o acompanhamento; notícias vencidas não são rejuvenescidas nem rearmadas. A data original da reportagem continua visível.

O job recupera os dois arquivos do mesmo commit imutável do feed e publica os dois resultados com lease/CAS. Não altera palpites, identidades, permissões ou armazenamento privado.
