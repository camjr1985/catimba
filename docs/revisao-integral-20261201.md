# Revisão de qualidade — 01/12/2026

## Correções

- Classificação com linhas compactas, nomes/escudos sem cartões pretos, pontos em destaque e indicadores laterais de zona. As explicações de vagas e Copa do Brasil ficam em “Detalhes”, fora da tabela.
- Tabelas oficiais e Brasileirão usam a mesma apresentação, com rolagem horizontal local, cabeçalhos semânticos e preservação de estatísticas, classificação real e simulações.
- Notícias gerais com múltiplas tags indevidas e referências apenas a ex-clube deixam de entrar nos filtros de Flamengo, Santos, Vasco e demais clubes. Confrontos e vínculos diretos legítimos continuam disponíveis.
- Catálogo brasileiro de 435 clubes preservado, com um catálogo internacional separado de 157 clubes: sete ligas nacionais e a Champions League. País da liga → competição → clube e atalho para Champions ficam disponíveis na seleção Mundo.
- Homônimos de Juventus e Barcelona são diferenciados por identidade verificada. Busca por “Juventus Itália” e “Barça” é suportada sem usar esses atalhos para atribuir arbitrariamente uma reportagem.
- A galeria conserva o foco em um controle conectado depois de abrir um pôster ou atualizar suas imagens.

## Escopo da varredura

Foram revistos os contratos de tema, estados ocultos, navegação e rotas, notícias/leitor, seleção de clubes, classificações, palpites e histórico, jogos, borderôs, galeria, jogadores/campinhos e entradas estáticas. As suítes de código verificam normalização de dados, imutabilidade, persistência privada, foco, falhas de rede e a cascata dos estilos.

A revisão visual independente usa exclusivamente navegadores isolados no GitHub Actions, conforme autorização explícita do usuário em 01/12. Chromium, Firefox e WebKit verificam tamanhos de celular e desktop. O runner fixa um SHA completo da fonte; o relatório deve registrar esse SHA e os resultados efetivamente executados.

As notícias e placares dos cenários automatizados são fixtures identificadas. Imagens externas podem ser substituídas por placeholders para comparar geometria; isso não certifica o carregamento das mídias reais. WebKit Linux não equivale a Safari em aparelho Apple, nem a emulação substitui aparelhos Android ou navegadores internos de redes sociais.

## Conteúdo e cobertura

O catálogo internacional cobre as competições registradas nos metadados; não pretende conter todos os clubes ou países do mundo. País da competição não é uma afirmação de nacionalidade do clube. Os vínculos e escudos usam IDs e URLs identificados pela fonte.

O portal continua apresentando resumos e contexto das APIs, conforme informado pelo usuário. Uma notícia sem vínculo confirmado não é substituída por outra apenas para preencher a seleção.

Nenhuma revisão permite garantir ausência absoluta de erros. As evidências de código, runner e publicação delimitam a cobertura desta entrega; falhas reais encontradas na execução devem ser corrigidas e testadas novamente antes da liberação.
