# Palpites compartilhados do Catimba

Candidato de integração sobre o portal publicado no merge `2578fbba64b0a821b0b51750eeb832edf41c840c`. Esta fonte já usa o valor final de ativação para a QA isolada com serviço sintético. Ela permanece fora do site público até concluir os gates de servidor, navegadores e ativação coordenada. Não é uma confirmação de login ou salvamento real.

A entrada Google fica no cabeçalho do próprio portal. O visitante lê os palpites confirmados da sala e a comparação com a classificação real. Quem não publicou palpites conserva um estado vazio, sem receber uma cópia da tabela real como previsão. A conta autorizada edita somente a própria coluna; nomes selecionados no navegador não concedem permissão.

O servidor confere o vínculo privado da conta Google verificada. O cliente recebe somente a identidade de runtime e o participante autorizado. Endereços aprovados, credenciais administrativas e tokens não fazem parte da configuração pública. Uma conta conectada sem vínculo recebe aviso e pode sair; erro de rede ou de verificação mantém a edição bloqueada.

O botão Google só fica disponível depois do preparo da persistência. O popup exige um clique posterior e acontece diretamente nesse gesto. Falhas oferecem tentativas explícitas, sem popup automático. Troca de conta, checagem, erro e saída ocultam os rascunhos privados imediatamente e preservam os registros duráveis.

Salvar uma rodada captura os próprios rascunhos completos daquela seleção. Dez partidas são enviadas em lotes de quatro, quatro e duas, com progresso confirmado separado dos pendentes. Não há transação única para a rodada inteira. Um recibo válido confirma o lote; resolver uma Promise ou receber um eco realtime não equivale a salvar. Perda de confirmação exige repetir o envelope original, sem duplicar envio ou incluir uma edição nova silenciosamente.

Histórico local, rascunhos privados e dados confirmados continuam separados. A carga online não sobrescreve `catimba:v2` nem publica valores locais automaticamente. O modo público é instalado antes da primeira pintura de edição e não oferece uma opção de retorno à edição local. Dados e funções legados são preservados para recuperação administrada; não são apresentados como palpites online.

O primeiro catálogo compartilhado é o Brasileirão 2026: vinte partidas canônicas das rodadas 37 e 38. Outras competições continuam com suas tabelas e fontes, mas não ganham autoria online por essa configuração. A busca visual não reduz o catálogo nem determina o lote a salvar.

A ferramenta anterior de migração ainda não exporta todos os rascunhos compartilhados. Sua proteção conserva a cópia como parcial e impede confirmação de restauração completa, inclusive depois de sair da conta. Salvar online e fazer backup são operações distintas.

A montagem reutiliza a única instância de `app.js` do portal, o roteador e os módulos já existentes. A QA integrada substitui apenas o serviço externo por sessão/provider sintéticos; portal, motor, hooks, core, bridge e apresentação são reais. Isso não comprova Google, Firestore, contas, Safari nativo ou aparelhos físicos. Os resultados da fonte efetivamente executada devem acompanhar a ativação.
