# Permanência de destaques entre edições

A coleta de duas em duas horas pode manter até duas pautas graves na capa por 48 horas contadas da primeira seleção pelo job. As outras duas vagas seguem a ordem de relevância da edição corrente. Isso não transforma toda notícia grave em destaque fixo e não renova o prazo a cada coleta.

Uma nova permanência exige futebol, importância de pelo menos 80, classificação atual sem negação ou baixa prioridade e publicação com até 48 horas de idade. O job escolhe no máximo duas pautas, sem repetir o mesmo acontecimento ou clube. Uma permanência válida de edição anterior tem precedência sobre uma nova escolha. Notícias que já trazem histórico expirado ou encerrado não são armadas novamente.

Os únicos campos acrescentados à matéria são `impactStartedAt` e `impactUntil`, com datas UTC. `publishedAt`, título, chamada e demais fatos da fonte corrente prevalecem e não são reescritos para aparentar atualização. O prazo é no máximo 48 horas depois da primeira seleção e nunca ultrapassa sete dias desde a publicação original. Uma pauta selecionada quando tinha 47 horas pode, portanto, continuar até completar 95 horas desde a publicação, sem falsificar sua data.

O histórico vem prioritariamente da versão anterior da mesma URL canônica; parâmetros de rastreamento não criam uma nova pauta. Uma correção que negue o fato, reduza a gravidade ou altere a data de publicação de forma incompatível encerra a permanência. O job guarda os dois timestamps como histórico fechado (`impactUntil` igual a `impactStartedAt`) para impedir uma renovação posterior. Históricos fechados podem permanecer no feed por até sete dias; não reservam vaga na capa.

`validateImpactHold(item, {now, activeOnly: false})` retorna `null` ou `{startedAt, until}`. A validação exige URL HTTPS sem credenciais, datas UTC reais, publicação anterior ou igual ao início, início no máximo cinco minutos à frente do relógio, intervalo entre zero e 48 horas, limite de sete dias da publicação e classificação grave ainda válida. `activeOnly: true` exige também `until > now`. O intervalo zero só representa histórico encerrado. `getImpactHoldMetadata` devolve somente os dois campos públicos validados ou um objeto vazio; nenhum desses helpers cria ou prolonga uma permanência.

O normalizador do cliente pode preservar timestamps expirados válidos. A seleção da capa usa apenas permanências ativas e válidas, inclusive quando a data original já passou da preferência normal de 72 horas. No máximo duas vagas recebem essa precedência. Uma edição sem esses campos continua usando o contrato anterior de seleção.

A retenção de matérias importantes no feed continua separada da permanência na capa. Ela é limitada a sete dias, sem alterar a data de publicação. O corte máximo de 1.800 notícias protege as permanências ativas e seus históricos antes das matérias comuns.

O fluxo não chama modelos, serviços de IA ou APIs adicionais e não cria textos ou comentários. Os 203 resumos próprios e 12 comentários são tratados pelo construtor editorial existente, que permanece fora desta alteração.

Regressões cobrem a virada do dia com quatro fatos novos concorrentes, duas vagas preservadas e duas livres, repetição do job sem extensão, expiração sem nova armação, correção ou negação da fonte, histórico fechado, troca da data de publicação, limite de dois acontecimentos e clubes, datas futuras ou inválidas, prazo de sete dias, fonte com mais de 72 horas mas permanência ainda ativa e contratos antigos sem metadados.
