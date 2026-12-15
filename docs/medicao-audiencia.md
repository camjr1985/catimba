# Medição de audiência do Catimba

## Estado da ativação

Propriedade GA4 **Catimba Futebol**, ID **566971937**, conta **405468558**; fluxo Web **16467273700**, medição **G-DLMPGXX8ZF**. Criados pela sessão interna em 03/12/2026, com fuso America/Sao_Paulo e moeda BRL. As seis dimensões de evento e a métrica de tempo em segundos foram cadastradas; a medição otimizada foi desativada. O ID em `analytics-config.js` deve corresponder a um fluxo Web de `https://catimbafutebol.com.br/`. Um ID vazio mantém a coleta desativada. Não reutilizar IDs de outros projetos.

A publicação do código e a confirmação de recebimento devem ser concluídas antes de considerar a medição ativa. Testes com transporte simulado não comprovam recebimento no Google Analytics.

## Configuração da propriedade

1. Na conta responsável pelo Catimba, criar uma propriedade chamada **Catimba Futebol**, com fuso **America/Sao_Paulo** e moeda **BRL**. O fuso define o agrupamento dos relatórios; não determina a localização dos visitantes.
2. Criar um fluxo Web para o domínio principal. Desativar a medição otimizada automática do fluxo: a integração controla páginas virtuais, leitura e cliques, evitando duplicações e a coleta de pesquisas e formulários.
3. Copiar o ID público `G-…` para `analytics-config.js`. Não adicionar segredo da API, credencial de conta ou token ao site.
4. Cadastrar dimensões personalizadas de evento para `article_id`, `article_title`, `source_name`, `content_kind`, `link_position` e `page_type`. Cadastrar a métrica personalizada `active_time_seconds` com unidade Segundos. Para leitura, filtrar exclusivamente o evento `article_read_time`; para permanência na página, usar `page_active_time`. Não somar esses dois eventos: o tempo do artigo também pertence à página.
5. Validar o primeiro acesso consentido, uma notícia aberta, uma troca de seção, o retorno pelo navegador e um clique para o Resenha no relatório em tempo real. Conferir parâmetros e ausência de dados pessoais. Só depois encerrar a ativação.

## O que medir

| Pergunta | Leitura no Analytics |
|---|---|
| De onde chegam os leitores? | Aquisição de tráfego: origem/mídia da sessão e campanha, com página de entrada |
| Quais matérias recebem mais leituras? | Visualizações de artigo, identificador/título e página; não confundir com impressão de cartão na capa |
| Quanto tempo passam lendo? | Soma do tempo ativo de leitura dividida pelas leituras correspondentes, com o mesmo período e filtros |
| Quantos chegam ao Resenha pelo Catimba? | Evento de clique para o canal, com página e posição do link |

O tempo ativo considera visibilidade da página e atividade recente, com pausa após 60 segundos sem interação. É um indicador de atenção, não prova de compreensão ou de leitura integral. A profundidade de rolagem complementa o tempo.

As crônicas em construção recebem medição de página, sem serem contabilizadas como artigo editorial lido. O contador público de sessões existente continua separado do GA4.

## Consentimento e acessos da equipe

O Google Analytics só deve carregar após a escolha **Aceitar**. **Recusar** mantém a navegação e a leitura disponíveis. O visitante pode rever a escolha em **Preferências de medição** no rodapé. Os relatórios representam os acessos elegíveis e consentidos, sujeitos a bloqueadores e limitações do navegador.

Para retirar um navegador da equipe da coleta, abrir o site com `?medicao=equipe`. Para voltar ao comportamento público, abrir com `?medicao=publico`; o consentimento continua necessário. A escolha de equipe fica somente naquele navegador/origem. Produção editorial, transmissão, localhost e prévias não coletam audiência.

## Links de divulgação

Usar campanhas sem nomes, telefones, emails ou outros identificadores pessoais. Exemplos de links para o Catimba:

- WhatsApp: `https://catimbafutebol.com.br/?utm_source=whatsapp&utm_medium=social&utm_campaign=catimba`
- Descrição do YouTube: `https://catimbafutebol.com.br/?utm_source=youtube&utm_medium=social&utm_campaign=catimba`
- Instagram: `https://catimbafutebol.com.br/?utm_source=instagram&utm_medium=social&utm_campaign=catimba`

UTMs identificam o link divulgado, não garantem a identidade do aplicativo pelo qual ele foi aberto. Acesso direto ou desconhecido não prova que a pessoa digitou o endereço.

Para distinguir os próximos vídeos dentro de uma campanha permitida, usar `utm_content` com o formato e o ID público do YouTube: `short-ID_DO_VIDEO`, `live-ID_DO_VIDEO` ou `jornal-ID_DO_VIDEO`, substituindo `ID_DO_VIDEO` pelos 11 caracteres reais. Exemplo de formato válido: `utm_source=youtube&utm_medium=social&utm_campaign=resenha-shorts&utm_content=short-x7oOZf-PN-g`. Direcionar à matéria correspondente, quando houver uma relação confirmada. O código aceita somente esses formatos de identificador e uma campanha permitida; nomes, emails e conteúdo livre não são enviados como identificação de campanha.

O arquivo `/noticias/` e o Mercado da Bola têm medição consentida com caminho e título próprios, sem serem agrupados na home. Não são contados como artigos lidos. Cliques no canal oficial e em suas abas de lives/Shorts são reconhecidos pelo evento `resenha_click`; links arbitrários de vídeos não são atribuídos ao canal automaticamente. Os resumos oferecem um convite para acompanhar o canal após a leitura; o convite não afirma que o canal cobriu aquela reportagem.

## Verificação e limites

Executar `node analytics-qa.cjs`, `node scripts/build-news-pages.cjs --check`, `node scripts/check-quality.cjs` e `node scripts/run-regressions.cjs`. A suíte de navegador permanece exclusiva do runner isolado, conforme `qa/remote-only.cjs`.

Inspecionar a medição na home, em notícia aberta dentro do portal, em artigo acessado diretamente e nas duas crônicas. Busca, filtros, atualizações de conteúdo e armazenamento de rolagem não devem gerar novas visualizações. Troca de página e retorno devem gerar visualizações distintas.

A coleta começa após ativação, publicação e consentimento. Não recupera origem ou tempo de leitura anteriores. Eventos personalizados e dimensões podem levar tempo para aparecer nos relatórios processados; não interpretar ausência imediata como zero de audiência.
