# Publicação em catimbafutebol.com.br

Versão de aplicação: `20261201-dominio-1`. O portal, as duas crônicas e os 26 artigos gerados usam canonical/OG no domínio novo. Leitura, compartilhamento e navegação mantêm a base real da página: `/catimba/` na origem antiga e `/` em apex/www. Portal, motor, notícias e leitor importam a mesma instância de roteamento. O contador mantém seu namespace, chave, endpoint e histórico; apenas o reconhecimento das origens de produção inclui apex e www.

A visita pública passa a ser registrada no bootstrap, mesmo com o painel de números fechado. A montagem visual continua sob demanda e usa o mesmo módulo e guarda de sessão, sem novo incremento ao abrir o painel. Preview e modo de transmissão permanecem sem incremento. A versão também remove a cadeia de callbacks da inicialização do índice de nomes dos clubes que abortou no Firefox e mantém a marca dos artigos em uma linha.

## Decisão sobre o histórico

Em 01/12/2026, Carlos dispensou a recuperação dos palpites antigos e informou que os preencherá novamente com Tiba. As cópias já baixadas devem ser preservadas. Essa decisão encerra a investigação histórica nesta migração e substitui a exigência operacional anterior de reconhecer o histórico antes da troca de endereço.

O resultado técnico do backup continua parcial. A chave não reconhecida foi identificada pelos nomes exibidos no painel; seus valores não foram lidos por fora nem classificados nesta entrega. Core, adapter e UI do backup2 permanecem intactos, incluindo os diagnósticos e a recusa de restaurar um arquivo incompleto. Não há comprovação de recuperação dos palpites anteriores nem transferência automática de armazenamento entre domínios.

## Ordem de publicação

1. Construir a alteração como overlay sobre o main atual, preservando qualquer `CNAME` ou configuração externa acrescentada pelo Dev. Fixar a fonte imutável da nova execução; resultados de backup2 não aprovam esta fonte de domínio.
2. Executar as regressões Node, geração dos artigos e QA isolada nos três motores. Os hosts HTTPS virtuais testam caminhos, metadados e interação com dados artificiais; não comprovam DNS ou certificado públicos.
3. Após aprovação e revisão independente, coordenar a integração com o Dev responsável pelo Registro.br e pelo Custom domain do GitHub Pages. O candidato inclui `CNAME` com `catimbafutebol.com.br`, para testar o arquivo final; ele só passa a valer ao integrar em main. O Save externo deve produzir o mesmo conteúdo. Preservar TXT existentes e a configuração de publicação. Revalidar qualquer commit externo antes de integrar.
4. Conferir publicação, resolução pública, HTTPS, política apex/www, redirecionamento do endereço antigo, acesso direto a artigos, metadados e assets. Declarar o domínio ativo somente depois dessas verificações reais. Os ajustes de DNS e Pages não são feitos pelos arquivos deste PR.

Os novos palpites serão preenchidos no endereço novo. Os arquivos de backup permanecem disponíveis no endereço servido, sem transformar a dispensa do histórico em confirmação técnica de um backup completo.
