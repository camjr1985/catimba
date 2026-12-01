# Cópia local dos rascunhos compartilhados

Preparação isolada, sem SDK, acesso implícito ao navegador ou alteração em produção.

`createSharedPicksDraftStore({storage,maxBytes=5_000_000})` recebe explicitamente uma implementação `getItem/setItem` e fornece `read/write` síncronos ao core congelado. Não oferece `clear/remove`. Logout, troca de sala e destruição da UI não apagam dados.

Chave canônica:

```text
catimba:shared-picks:drafts:v1:<encodeURIComponent(uid)>:<roomId>:<participantId>
```

UID tem 1–128 caracteres, sem espaço nas extremidades/controles, com encoding URI válido; `roomId` segue a validação do core e participante é `carlinhos` ou `tiba`. UID com `:` ou `/` fica codificado, não cria dimensões extras. O valor repete as três dimensões e usa **exatamente LocalBucket do core**: `version`, `uid`, `roomId`, `participantId`, `drafts`, `pending`. Não contém configuração Firebase, tokens, cookies, senha ou credenciais de serviço.

O storage verifica envelope/escopo e deixa a validação completa de fixtures, pares, gerações e pedido pendente com o core. JSON inválido, escopo divergente ou leitura negada bloqueiam substituição automática nessa instância. Dados internos inválidos são recusados pelo core e o raw permanece armazenado. Falha de quota/tamanho/readback não retorna `true`; o núcleo mantém o rascunho em memória e sinaliza durabilidade falha.

Cada escrita compara o raw atual com o raw observado anteriormente. Se detectar que outra aba gravou antes da conferência, a instância recusa substituir o bucket. Essa é uma verificação otimista: `getItem` e `setItem` não formam uma transação atômica entre abas, e uma corrida simultânea ainda é possível. Isso não implementa sincronização entre abas nem substitui revisão/ACK do servidor. A edição em memória continua disponível para uma ação explícita; somente o ACK confirma persistência online.

O backup autoral pode reconhecer somente esse prefixo com escopo/encoding estritos e copiar o raw para recuperação, inclusive quando inválido. Não deve ler/copiar chaves ou IndexedDB do Firebase Auth. Importar raw não o ativa: o core continua recusando conteúdo inválido. Esse suporte ao novo recurso não reabre a recuperação histórica dispensada por Carlos.

Validação preparada: `node output/shared-picks-development/ui/shared-picks-draft-store-qa.cjs`, oito cenários sintéticos, incluindo core real rejeitando um draft interno inválido sem sobrescrever o raw. Backend, navegador e produção não são exercitados por essa QA.
