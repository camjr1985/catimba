# Backup e migração: revisão independente preparada

Estado: a versão backup1 foi publicada na origem antiga após 153/153 casos no runner isolado (run 46636201212, fonte b0d9c17e8f60549e298d9b0d900ba51609f2719a), revisão independente e conferência HTTP. O delta backup2 de diagnóstico aguarda sua própria execução; os resultados anteriores não certificam esse delta. O perfil real apresentou chaves desconhecidas e permaneceu parcial, sem liberação do domínio.

## Ambiente e evidência

- Ubuntu isolado do GitHub Actions, Playwright fixado, Chromium/Firefox/WebKit. Nunca executar no navegador do computador do usuário.
- Origem A `https://camjr1985.github.io/catimba/`; origem B `https://catimbafutebol.com.br/`; smoke adicional do módulo em `https://www.catimbafutebol.com.br/`. Os hostnames HTTPS reais preservam origens e armazenamentos nativos, atendendo à allowlist de produção sem afrouxá-la. Isso não testa DNS nem HTTPS publicado.
- `context.route` intercepta todas as requisições e entrega bytes da fonte imutável no runner. Não há DNS nem rede externa; CounterAPI e demais hosts são bloqueados. O preview-server permanece sem ampliação de portas.
- `__qa__/domain-backup.html`, sob cada base, é uma página virtual exclusiva do harness e não executa scripts do app. O parser de caminhos/MIME impede acessar arquivos ocultos, diretórios do harness ou sair da fonte pública.
- Fluxo principal pela UI real: evento de download real, salvar os bytes baixados, importar esse mesmo arquivo na segunda origem e conferir os armazenamentos nativos após recarga.
- Fluxos de falha na página de dados isolados, usando o módulo real quando seu contrato chegar. Nada de API substituta que produza um resultado aprovado fictício.
- Registrar fonte/harness, motor/versão, origens, hash e tamanho do download, resultados de readback e capturas da UI. O SHA256 do download prova quais bytes foram transferidos; não é assinatura/autenticidade do envelope, que não possui esse recurso.

## Dados preparados

`domain-backup-fixtures.cjs` usa contratos já existentes: `catimba:v2`, histórico legado, autosave e before-import, recovery bruto, rascunho editorial, preferências/destaques e posições do campinho; IndexedDB `catimba-predictions`/`snapshots`. Há placares `0`, pares parciais e pares em branco, coordenadas zero, rascunho com acentos/quebras de linha, snapshots atuais/anteriores e um bruto corrompido para recuperação. Chaves e banco de outro projeto têm sentinelas distintas nas duas origens.

## Cenários e critérios

1. Exportar pela UI e importar o arquivo real em B. Readback de LS e IndexedDB preserva valores, tipos, zeros, parciais, rascunhos e snapshots. A permanece intacta. Sentinelas de outros projetos não entram no arquivo nem são modificadas em A/B.
2. Destino com conteúdo próprio: prévia explicita conflitos. A política padrão não sobrescreve silenciosamente. Alteração concorrente entre prévia e confirmação deve ser detectada. Comparar dados antes/depois.
3. JSON truncado, estrutura contraditória, versão não suportada, chave/banco/origem fora do escopo e propriedades perigosas: rejeitar antes da escrita; readback intacto. Não inventar um contrato de checksum/assinatura.
4. Fonte de LS indisponível, IndexedDB indisponível ou com timeout: resultado não pode afirmar backup completo vazio. Distinguir banco ausente de falha de leitura.
5. Quota/negação de escrita injetada em LS e falha de transação IDB: conferir resultado explícito, ausência de conclusão completa e preservação/rollback segundo o contrato. Não medir quota física nem encher disco.
6. Reimportação não duplica snapshots nem perde registros. Fonte/destino mantêm dados de outros projetos.
7. Recovery bruto é preservado. Snapshot inválido viaja no envelope e no arquivo incoming de recuperação, sem ser ativado e sem `confirmed:true`. Não confundir preservação arquivada com restauração ativa completa.
8. UI de exportação/prévia/importação: teclado, foco, cancelamento e layout em 320/390/1280. Não ocultar erro de fonte atrás de uma mensagem de sucesso.
9. Diagnóstico de chaves desconhecidas: listar somente nomes nos níveis envelope/summary e na UI, sem valores; HTML aparente deve permanecer texto literal, com quebra em 180px. Cópia parcial e arquivo v1 sem diagnóstico continuam legíveis e impedidos de restaurar, sem nenhuma escrita ativa.

## Execução do delta

Contrato do módulo está em `../docs/domain-backup.md`; não há checksum/assinatura. O spec em `all` mantém 12 cenários × três motores; o diagnóstico amplia dois cenários existentes. A execução backup2 aguarda source/harness publicados e SHA liberado pelo root. Sintaxe/preparação não são resultados de navegador.
