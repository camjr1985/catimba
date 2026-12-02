# Descoberta do Catimba no Google

O portal publica `robots.txt` e `sitemap.xml` na raiz de `https://catimbafutebol.com.br/`. O mapa contém somente URLs canônicas de páginas HTML existentes e indexáveis. Nesta versão são a home e 26 resumos estáticos: 27 URLs. As crônicas ainda em construção usam `noindex,follow` e ficam fora do mapa; continuam acessíveis ao rastreador para que ele possa ler essa instrução.

Não há aprovação de Google News ou Discover implícita nesta configuração. O Google seleciona o conteúdo automaticamente. A identificação `Organization`/`WebSite` descreve o Catimba e seu assunto, sem inventar endereço, pessoas, datas de publicação próprias ou uma classificação concedida pelo Google. Permitir `max-image-preview:large` não comprova que todas as imagens atendem aos requisitos de tamanho ou que uma matéria será recomendada.

## Publicação automática do mapa

O gerador existente de páginas chama o gerador de descoberta depois de publicar os HTMLs:

```sh
node scripts/build-news-pages.cjs
node scripts/build-news-pages.cjs --check
```

O primeiro comando atualiza os artigos e, em seguida, os dois arquivos de descoberta. O segundo apenas confere se a saída está atualizada. Também é possível conferir somente o mapa:

```sh
node scripts/build-search-index.cjs --check
node search-index-qa.cjs
```

A execução é determinística. Não cria páginas para notícias que só existem no feed, não usa a data da fonte como se fosse uma nova publicação do Catimba e não inventa `lastmod`. O `--check` não grava arquivos. O build normal só pode gravar `robots.txt` e `sitemap.xml` com o marcador do gerador.

As notícias e escalações do portal já possuem rotinas agendadas no GitHub Actions, independentes de uma janela do Codex. Esses scripts de coleta e geração não fazem chamadas a modelos de IA. O novo hook mantém o sitemap alinhado aos HTMLs quando eles são publicados; não é necessário deixar código, navegador ou agente aberto para essa geração. A simples entrada de uma notícia no feed não a transforma em um novo artigo estático: as 180 sínteses recentes do feed não estão automaticamente incluídas entre estas 26 páginas.

## Configuração única no Search Console

1. Verificar a propriedade do domínio na conta responsável usando o TXT fornecido pelo próprio Google. Manter esse TXT no DNS depois da verificação.
2. Com a propriedade verificada, enviar `https://catimbafutebol.com.br/sitemap.xml` em **Sitemaps**.
3. Conferir os relatórios de rastreamento e indexação. Enviar o mapa ajuda a descoberta, mas não garante indexação, posição ou recomendação.

O Search Console e o rastreamento do Google funcionam após o fechamento do navegador. Login e verificação de propriedade são etapas iniciais de conta; não exigem um agente acompanhando cada atualização. Esta versão não registra credenciais, tokens de verificação, contas pessoais nem autorização do Search Console no repositório. A confirmação da propriedade e o envio real do mapa devem ser registrados separadamente após a conclusão no Google.

## Quando houver novas publicações

Publicar resumos ou reportagens próprios com fonte, autoria e datas verificáveis, gerar seus HTMLs e executar o build acima. A inclusão no sitemap acompanha as páginas geradas. Para publicar uma crônica que deixou de ser uma página em construção, remover o `noindex` de sua página e conferir o mapa novamente; o inventário já contempla essas duas URLs sem as excluir permanentemente.

Reportagens originais, transparência editorial e informações reais de autoria e contato continuam sendo trabalho editorial. Não há geração automática de reportagens integrais nem indicação de que os resumos agregados satisfazem, por si, todas as políticas do Google News.

Referências oficiais: [Google Discover](https://developers.google.com/search/docs/appearance/google-discover), [sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing), [consideração automática no Google News](https://support.google.com/news/publisher-center/answer/14859160).
