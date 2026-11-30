# Correção de clubes e cobertura Brasil/Mundo

## Problema observado

A captura enviada pelo Carlos mostra as setas dos campos repetidas, metadados com pouco contraste no clube selecionado e uma lista extensa antes das ações do clube. A investigação também reproduziu perda da página selecionada e divergências entre notícias e tabelas. A home priorizava somente recência, permitindo que notícias regionais e outros esportes ocupassem todos os primeiros lugares.

## Comportamento entregue

- Busca por nome no início; região, estado e campeonato dentro de “Filtros avançados”.
- Uma única seta nos campos de seleção, com posição e tamanho explícitos.
- Clube e ações antes da lista, cores legíveis na seleção e controles com área de toque de pelo menos 44 px.
- Lista em três, duas ou uma coluna conforme a largura disponível; texto pode quebrar e o painel respeita a largura da tela.
- Escolher um clube nas notícias fecha o painel e mantém o nome visível no botão de troca. O foco retorna ao botão sem rolagem forçada.
- Seleção, URL e contexto das tabelas sincronizados, inclusive ao limpar ou usar Voltar/Avançar.
- Links diretos restauram os filtros em ordem, respeitando o comportamento dos campos nativos.
- Ações de tabela e borderô pendentes são canceladas quando o leitor troca de área.
- A entrada geral prioriza futebol e apresenta destaques do Brasil e do mundo, quando há publicações válidas disponíveis para ambos.
- Atalhos de cobertura e clubes tornam esses caminhos visíveis; o catálogo completo e a busca regional continuam acessíveis.
- Notícias regionais permanecem disponíveis na busca e nas últimas publicações; não há um filtro de Caruaru obrigatório na entrada.

## Validação e limites

As suítes Node verificam fluxo de seleção, restauração de filtros, histórico, contexto do motor, ações assíncronas e diversidade dos destaques. A regressão de estilos reproduz a causa das setas repetidas e verifica a cascata atual, contraste e regras de largura. A checagem estática valida módulos, assets e integração do HTML. Os testes Python verificam o coletor, incluindo indisponibilidade das fontes e preservação de conteúdo válido.

Esta entrega foi verificada por código, modelos de DOM e pela captura fornecida. Não houve execução de navegadores nesta correção; esses testes não certificam visualmente todos os navegadores ou dispositivos.

Para a próxima revisão manual, verificar seleção por nome e por UF, clube em outra página, limpar seleção, Voltar/Avançar, abrir tabela e voltar às notícias em telas estreitas e com zoom.
