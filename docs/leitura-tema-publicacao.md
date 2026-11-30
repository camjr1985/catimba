# Leitura interna, tema e atualização

## Experiência entregue

“Ler notícia” e as manchetes abrem o leitor dentro do Catimba, inclusive quando a API só fornece a chamada. O leitor usa a tela disponível, texto de 18–20 px e fotografia inteira, sem recorte. O botão “Voltar às notícias”, o histórico, Escape e o retorno do foco continuam disponíveis.

A fonte fica em um link discreto depois do texto, mantendo uma área de toque de pelo menos 44 px. As 26 páginas estáticas também levam a fonte para o final da leitura. A cópia local dos resumos próprios foi atualizada de 17 para 49 registros já publicados pelo Catimba.

O usuário confirmou que ainda não existem reportagens integrais para publicação no portal. Por isso, os conteúdos disponíveis são identificados como “Resumo do Catimba” ou “Contexto da notícia”. Todos os parágrafos disponíveis são apresentados; uma atualização posterior acrescenta o resumo sem apagar o trecho que já estava aberto. Nenhuma chamada foi transformada artificialmente em reportagem completa.

## Tema compartilhado

`site-theme.css` é carregado por último na entrada principal, nas duas crônicas e nas páginas estáticas. As cores comuns ficam centralizadas em tokens, incluindo superfícies, texto, seleção, foco e estados. Escudos, campo de futebol e cores que comunicam classificação conservam sua função visual.

## Publicação e versões

A captura enviada mostra “Meu time”, a introdução antiga e região/UF antes da busca. As respostas HTTP atuais da home canônica e do link versionado já entregavam o seletor corrigido. O servidor informa cache de até 600 segundos; isso e uma aba já aberta podem manter arquivos anteriores visíveis.

A nova entrada declara a versão `20261130-leitura-1` e consulta `site-version.json`. Uma versão diferente gera um aviso com “Atualizar agora” e “Agora não”. A atualização só acontece por clique e preserva o endereço da notícia, os filtros e o fragmento. O mecanismo não lê nem modifica palpites, rascunhos ou armazenamento privado.

O aviso só passa a funcionar quando a pessoa carregar esta entrega. Uma aba que nunca recebeu o novo módulo precisa reabrir o link atualizado; não é possível executar esse código retroativamente nela.

## Verificação

Os testes de código verificam a leitura interna com e sem resumo, ordem da fonte, preservação de texto em atualizações, foco/histórico, fallback sem diálogo nativo, cascata de estilos, tema e fluxo de atualização. O build das 26 páginas é reproduzível. As verificações HTTP conferem os arquivos efetivamente publicados.

Nenhum navegador foi executado nesta frente. As suítes de navegador preparadas e os registros antigos não certificam visualmente esta entrega; é necessário apontar o alvo para o commit correto antes de uma futura execução autorizada.

Para texto integral no futuro, o motor precisa fornecer o corpo da publicação, autoria, datas e tipo explícito de conteúdo. O contrato de resumos existente não deve ser interpretado como esse corpo integral.
