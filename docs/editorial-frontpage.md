# Capa editorial e comentários do Catimba

A capa destaca quatro acontecimentos, com fotos e leitura curta antes de abrir a matéria. A ordem considera relevância editorial, atualidade e diversidade de clubes. Não mede buscas, audiência ou popularidade em redes sociais. Notícias de política, administração e rotina têm menor prioridade na capa e continuam acessíveis nas listas e nos filtros do clube.

Depois das manchetes, a edição oferece Rio de Janeiro, Minas Gerais, São Paulo, Sul, Nordeste e Interior e amador, quando há publicações disponíveis. A seleção usa os IDs já conferidos no catálogo; não associa clubes homônimos pelo título. Matérias do mesmo acontecimento não devem ocupar vários destaques. A preferência por um texto próprio se aplica à escolha da reportagem de um mesmo evento, sem transformar um assunto rotineiro em manchete.

Os cards mostram `Resumo do Catimba` somente para texto próprio. Trechos curtos publicados pela fonte continuam identificados como `Extrato da fonte`. O campo opcional `commentary`, exclusivo de um texto próprio, aparece abaixo como `Na resenha do Catimba` e também dentro do leitor. Não representa uma fala de Carlinhos ou Tiba. A chegada de um novo comentário ou resumo aguarda ação explícita se a matéria já estiver aberta; não apaga rascunhos nem muda a leitura em curso.

Nesta edição, foram apuradas e redigidas dez sínteses novas e doze comentários pontuais. Os campos e parágrafos dos 193 resumos anteriores foram preservados. Os textos distinguem risco de punição aplicada, hipótese de contratação anunciada e cenário pré-jogo de resultado confirmado. Não foi habilitada uma rotina de IA para escrever novas análises.

## Atualização a cada 20 minutos

O workflow de notícias mantém `17,37,57 * * * *`, UTC. Depois do coletor Python, executa `scripts/retain-impact-news.cjs`, seguido de `scripts/build-reading-edition.cjs`. A classificação compartilhada em `news-impact.js` não usa rede, IA ou serviço de tendências.

A retenção recupera matérias de grande impacto da cópia imutável anterior, desde que ainda estejam dentro da janela de sete dias. `news-curation-data.json` também permite recuperar uma publicação verificada que tenha saído do RSS. Cada entrada possui validade limitada e conserva a data original; não transforma uma reportagem antiga em notícia recém-publicada. Fotos de curadoria só substituem uma imagem ausente ou sem crédito, sempre junto do crédito pareado e sem alterar título ou data atualizados pela fonte.

A publicação dos dois arquivos continua atômica na branch `codex/news-feed`, baseada no mesmo commit de origem e sem atualização forçada. Uma alteração concorrente impede a sobrescrita. A coleta não publica código, dados de palpites ou informações de contas.

## Verificação

```sh
node news-impact-qa.cjs
node impact-retention-qa.cjs
node news-frontpage-qa.cjs
node reading-edition-qa.cjs
```

Os testes de navegador são executados separadamente em ambiente isolado. A prova de seleção real, as capturas e a primeira execução do workflow precisam ser associadas à fonte efetivamente publicada; testes com fixtures não certificam popularidade, todas as versões de navegadores ou todos os dispositivos físicos.
