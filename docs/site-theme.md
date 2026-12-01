# Contrato de cores do Catimba

`site-theme.css` é a camada final de cores. Deve ser carregada **depois** dos estilos dos módulos, de `portal.css` e de estilos inline do template. A integração precisa abranger `index.html`, as duas páginas de crônicas e o template de `scripts/build-news-pages.cjs`, regenerando seus artigos. Apenas criar a folha não conclui essa integração.

A apresentação compacta das tabelas usa `standings-ui.css` depois do tema na entrada principal. Essa exceção é restrita a `body #main-content #standings`; ela reaproveita os tokens de cores e protege nomes de clubes contra o estilo genérico de botão. A suíte valida esse limite e a ordem real das folhas.

O arquivo não altera largura, posição, arraste, storage, texto ou fontes de dados. As superfícies públicas usam branco, texto preto e amarelo nos detalhes. O cabeçalho das crônicas/artigos, os canais e o rodapé usam pares inversos explícitos. TV e transmissão usam a mesma paleta, mantendo a geometria de seus canvases.

## Fonte única

Mudar os valores `--catimba-*` em `:root` atualiza os módulos juntos. Os aliases `--ink`, `--paper`, `--ground`, `--muted`, `--line`, `--yellow` e `--brand` mantêm a compatibilidade das páginas existentes. Não redefinir esses aliases em módulos posteriores nem carregar estilos de componente depois da folha do tema.

Os pares superfície/texto, ação/texto da ação, seleção/texto selecionado e estados semânticos devem ser revistos juntos. `--catimba-select-indicator` é o SVG do seletor, centralizado para acompanhar uma futura troca de contraste. Campos usam `background-color`; os longhands de imagem, repetição, tamanho e posição da seta permanecem explícitos para evitar a regressão das setas repetidas.

Escudos e fotos não recebem filtros deste arquivo. Gramado, linhas do campo e discos de jogadores mantêm as cores esportivas. Zonas de classificação mantêm listras semânticas e passam a ter fundos claros e texto escuro; os rótulos existentes continuam necessários. Sucesso, aviso, erro e jogo ao vivo têm tokens próprios, com contraste legível.

## Verificação

Executar `node site-theme-qa.cjs`. A suíte lê a ordem real de estilos das entradas e aplica um modelo de cascata às fixtures representativas dos módulos, usando suas tags reais. Ela verifica prioridade, herança e resolução de variáveis, estados normais/selecionados/hover/desabilitados e combinações, uma paleta alternativa, contraste e a preservação da seta/gramado/discos. A folha deve ser a última fonte de cores e aparecer uma única vez. Um bloco inline posterior é tolerado somente se não declarar cores, opacidade, filtros, variáveis ou outras propriedades de pintura; isso permite o fallback de geometria dentro de `noscript` sem criar uma segunda paleta.

A ausência ou ordem incorreta do link faz o comando normal falhar, incluindo nas crônicas, nos 26 artigos atuais e no gerador. Para revisão local anterior à integração, `node site-theme-qa.cjs --allow-unlinked` acrescenta a folha ao modelo e informa as entradas pendentes: esse modo testa a implementação isolada e **não aprova a integração nem uma publicação**.

Execução de desenvolvimento de 30/11/2026: 996 verificações de contratos de cores nas fixtures, em 240, 390, 1280 e 3840 px com duas paletas, e gate de integração aprovado nas entradas atuais. Esses números são verificações do modelo estático, não 996 testes em navegadores.

Isso é QA de código e modelo de DOM/CSS, **sem navegador**. Não mede contraste de imagens, transparências compostas, layout, teclado virtual, zoom real ou diferenças de motores. A certificação visual continua separada, em ambiente autorizado. Após integrar, conferir a mesma versão publicada, links das crônicas e dos artigos, navegação entre notícias/tabelas/palpites/TV e capturas em larguras móveis e desktop.
