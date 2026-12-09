# Descoberta do Catimba no Google

O portal publica `robots.txt` e `sitemap.xml` na raiz de `https://catimbafutebol.com.br/`. O mapa contém somente URLs canônicas de páginas HTML existentes e indexáveis: a home, o arquivo de resumos, a seleção oficial do campeonato e os resumos estáticos verificados. As crônicas ainda em construção usam `noindex,follow` e ficam fora do mapa; continuam acessíveis ao rastreador para que ele possa ler essa instrução.

Não há aprovação de Google News ou Discover implícita nesta configuração. O Google seleciona o conteúdo automaticamente. A identificação `Organization`/`WebSite` descreve o Catimba e seu assunto, sem inventar endereço, pessoas, datas de publicação próprias ou uma classificação concedida pelo Google. Permitir `max-image-preview:large` não comprova que todas as imagens atendem aos requisitos de tamanho ou que uma matéria será recomendada.

## Caminho permanente para os resumos

A home inclui um link HTML comum para `/noticias/`, fora de `noscript` e do conteúdo preenchido por JavaScript. O arquivo lista todos os resumos estáticos do snapshot, cada um com link para sua própria página. Não depende da janela de sete dias do feed atual nem do carregamento do portal para expor esses links. A seleção oficial do Brasileirão também está no inventário do sitemap.

O arquivo é gerado pelo mesmo contrato dos artigos, usando o título, a fonte e a data original já verificados. As datas são identificadas como publicações na fonte; não são tratadas como novas datas do Catimba. O arquivo não se apresenta como lista de últimas notícias.

## Publicação automática do mapa

O gerador existente de páginas chama o gerador de descoberta depois de publicar os HTMLs:

```sh
node scripts/build-news-pages.cjs
node scripts/build-news-pages.cjs --check
```

O primeiro comando atualiza os artigos e, em seguida, o arquivo HTML de resumos e os arquivos de descoberta. O segundo apenas confere se a saída está atualizada. Também é possível conferir somente o mapa:

```sh
node scripts/build-search-index.cjs --check
node search-index-qa.cjs
```

A execução é determinística. Não cria páginas para notícias que só existem no feed, não usa a data da fonte como se fosse uma nova publicação do Catimba e não inventa `lastmod`. O `--check` não grava arquivos. O gerador de descoberta só pode gravar `robots.txt`, `sitemap.xml` e `noticias/index.html`, todos com seu marcador. O modo `--check` valida as três saídas e não cria diretórios nem modifica arquivos.

As notícias e escalações do portal já possuem rotinas agendadas no GitHub Actions, independentes de uma janela do Codex. Esses scripts de coleta e geração não fazem chamadas a modelos de IA. O novo hook mantém o sitemap alinhado aos HTMLs quando eles são publicados; não é necessário deixar código, navegador ou agente aberto para essa geração. A simples entrada de uma notícia no feed não a transforma em um novo artigo estático: os itens recentes do feed não estão automaticamente incluídos entre as páginas estáticas.

## Configuração única no Search Console

1. Usar uma propriedade verificada que cubra as URLs publicadas, como o prefixo `https://catimbafutebol.com.br/`. A verificação de domínio por TXT é uma alternativa para cobrir outras variantes. Manter no DNS qualquer TXT usado para essa verificação.
2. Com a propriedade verificada, enviar `https://catimbafutebol.com.br/sitemap.xml` em **Sitemaps**.
3. Conferir os relatórios de rastreamento e indexação. Enviar o mapa ajuda a descoberta, mas não garante indexação, posição ou recomendação.

O Search Console e o rastreamento do Google funcionam após o fechamento do navegador. Login e verificação de propriedade são etapas iniciais de conta; não exigem um agente acompanhando cada atualização. Esta versão não registra credenciais, tokens de verificação, contas pessoais nem autorização do Search Console no repositório. A confirmação da propriedade e o envio real do mapa devem ser registrados separadamente após a conclusão no Google.

## Quando houver novas publicações

Publicar resumos ou reportagens próprios com fonte, autoria e datas verificáveis, gerar seus HTMLs e executar o build acima. A inclusão no sitemap acompanha as páginas geradas. Para publicar uma crônica que deixou de ser uma página em construção, remover o `noindex` de sua página e conferir o mapa novamente; o inventário já contempla essas duas URLs sem as excluir permanentemente.

Reportagens originais, transparência editorial e informações reais de autoria e contato continuam sendo trabalho editorial. Não há geração automática de reportagens integrais nem indicação de que os resumos agregados satisfazem, por si, todas as políticas do Google News.

Referências oficiais: [Google Discover](https://developers.google.com/search/docs/appearance/google-discover), [sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing), [consideração automática no Google News](https://support.google.com/news/publisher-center/answer/14859160).
