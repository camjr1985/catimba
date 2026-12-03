# Notícias automáticas sem IA

A única entrada agendada de notícias é `.github/workflows/news-schedule.yml`: a cada 20 minutos, nos minutos 17, 37 e 57 de cada hora (`17,37,57 * * * *`, UTC). Seu job chama `.github/workflows/news.yml` por um caminho local, usando o motor do mesmo commit, sem copiar os passos de coleta ou publicação. O GitHub pode atrasar execuções agendadas. Não é necessário manter um computador, o console ou uma conversa do Codex abertos.

O motor `news.yml` aceita `workflow_call` e conserva os disparos manual e por alterações no coletor. A agenda não possui passos próprios, `secrets: inherit` ou grupo de concorrência. A permissão de escrita fica no job que chama o motor; o grupo único `catimba-news-feed`, sem cancelamento, permanece no motor e serializa coleta e publicação de todos os acionamentos. Alterações na nova agenda também acionam a validação e coleta existentes por `push`.

A rotina executa o coletor Python existente e o gerador Node local. Não utiliza modelos de IA, serviços de inferência, APIs pagas de texto ou automações do Codex. Usa apenas as fontes públicas já admitidas pelo coletor e o `GITHUB_TOKEN` do próprio workflow para publicar os dados. O job não solicita outros segredos. A execução deve usar o runner padrão do repositório, sem contratar runner ou serviço adicional.

## O que a leitura recebe

Os textos próprios já conferidos continuam intactos, com todos os campos e parágrafos originais. Têm prioridade sobre qualquer extrato do mesmo endereço. A rotina não reescreve essas sínteses nem cria comentários em nome de Carlinhos ou Tiba.

Quando não existe um texto próprio, a edição pode incluir o `sourceBrief` já fornecido pelo publicador. O gerador apenas normaliza espaços e limita a cópia às primeiras 25 palavras; não busca o corpo da reportagem nem inventa contexto. O registro tem exatamente estes campos:

```json
{
  "url": "https://ge.globo.com/futebol/noticia/2026/12/02/exemplo.ghtml",
  "kind": "source-excerpt",
  "generatedBy": "catimba-source-excerpt-v1",
  "excerpt": "Extrato curto fornecido pela fonte."
}
```

Esse conteúdo é um **extrato atribuído à fonte**, não uma síntese própria do Catimba nem uma reportagem completa. O leitor deve rotulá-lo dessa forma, manter a imagem e a identidade visual do portal e oferecer o link da publicação original. Se a fonte não fornecer um extrato, a rotina não inventa um texto substituto.

Somente a combinação exata de `kind` e `generatedBy` identifica os registros que o gerador pode remover e reconstruir. Proveniência parcial, desconhecida ou com campos adicionais é recusada; nunca é promovida a texto próprio. Os registros legados próprios são os que não têm nenhum desses dois campos. O gerador não acrescenta `checkedAt`, autor ou data de publicação aos extratos.

O campo `paragraphs` permanece reservado aos textos próprios legados. Os extratos automáticos usam `excerpt` e nunca incluem `paragraphs`: assim, abas que ainda executam o leitor antigo os ignoram, em vez de apresentá-los como síntese própria. O leitor novo interpreta `excerpt` apenas após conferir os dois marcadores exatos e o formato restrito.

## Integridade da publicação

Antes de coletar, o job captura o commit H de `codex/news-feed` e lê `news-data.json` e `news-editorial-data.json` desse mesmo SHA imutável, com conferência do Git blob e limite de 4 MB por arquivo. Na primeira execução sem a branch, usa o commit exato da main que disparou o job. Se a branch já existir e faltar um dos arquivos, a execução falha em vez de substituir silenciosamente uma edição por uma semente antiga.

Depois da coleta, o gerador preserva todos os objetos próprios e recria apenas os extratos marcados. A edição contém no máximo 1.000 leituras; os textos próprios aparecem primeiro, e as vagas restantes seguem a ordem recebida do coletor. A seleção tem no máximo 1.800 notícias. Arquivos excessivos ou inválidos interrompem o job.

O publicador verifica novamente o resultado contra a cópia original dos textos próprios. Cria uma árvore com somente os dois caminhos de dados, baseada na árvore H, e um único commit cujo pai é H. A troca de referência exige que a branch continue em H e usa `force:false`. Mudança concorrente cancela a publicação; não há sobrescrita forçada nem repetição silenciosa. Na branch fria, somente a edição completa é criada. Código da main, autenticação, palpites e dados privados não são alterados.

O `updatedAt` da edição é o maior timestamp válido entre a seleção de notícias e a edição recebida. Não simula uma conferência humana e não depende do relógio do gerador. A mesma entrada produz a mesma saída; uma edição idêntica não gera novo commit.

## Uso local e verificação

```sh
node scripts/build-reading-edition.cjs
node scripts/build-reading-edition.cjs --check
```

Os caminhos padrão são `news-data.json` e `news-editorial-data.json`, com saída no segundo arquivo. Para preparar uma candidata em outro caminho:

```sh
node scripts/build-reading-edition.cjs --news noticia.json --editorial textos-proprios.json --output leitura.json
node scripts/build-reading-edition.cjs --news noticia.json --editorial textos-proprios.json --output leitura.json --check
```

`--check` só lê e compara; falha se a candidata estiver ausente ou desatualizada. O gerador recusa usar o arquivo de notícias como saída.

```sh
node reading-edition-qa.cjs
python scripts/test_update_news.py
```

A suíte Node verifica preservação, proveniência, limites, datas e CLI. Também executa os dois programas reais do workflow com Git e filesystem sintéticos, cobrindo o SHA de origem, publicação conjunta, início sem branch, concorrência e recusa de `force`/retry. Esses testes não constituem prova de execução do GitHub Actions ou de leitura em navegador. A primeira execução real do workflow e seus arquivos publicados precisam ser conferidos após integrar a alteração; o cron publicado não prova que uma execução agendada já ocorreu.
