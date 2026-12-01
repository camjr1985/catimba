# Revisão de navegação do Catimba

Solicitação: facilitar a busca de clubes, escolher campeonatos na área Tabelas e corrigir a comparação dos palpites e os campos de campeões mostrados nas capturas do usuário.

- Notícias: Série A primeiro, busca no catálogo completo, escudos compactos, chips de cobertura/ligas/países e expansão cumulativa. Filtros estritos por clube, URLs e histórico permanecem obrigatórios.
- Direção editorial: manchete com foto integral, chamadas secundárias e lista de notícias com menos botões preenchidos. Referência visual fornecida pelo usuário: hierarquia das páginas do Lance!, preservando identidade e assets do Catimba.
- Interior e amador: acesso visível ao catálogo brasileiro e busca por clube, cidade ou estado. Não se excluem clubes por falta de cidade cadastrada e não se presume classificação amadora. Identidades exatas de clubes têm precedência na busca; os homônimos reais continuam disponíveis.
- Tabelas: Brasileirão, Libertadores e Copa do Brasil têm acesso direto. Os demais campeonatos usam busca no catálogo real. Copas mantêm seu formato; ausência de dados não vira classificação inventada. Campeonato e temporada devem sobreviver à recarga e ao histórico.
- Comparação: clubes com nomes e escudos sobre superfície transparente, números alinhados, avisos discretos e rolagem somente na região da tabela em telas muito estreitas.
- Campeões: controles largos e nomes completos acessíveis em celular. Avisos de salvamento permanecem ao lado dos campos. Salvamento deste navegador continua identificado como local.
- Rodapé: crédito Digital Agile Technology ligado ao endereço fornecido, também nas crônicas e resumos estáticos.
- Números visíveis: as visitas por sessão e os inscritos dos dois canais usam as fontes já existentes, com data/identificação de aproximação. Ausência de resposta aparece como indisponível. Visitas não são apresentadas como pessoas únicas.
- Identidade e agenda: logos e retratos mantêm as cores originais; canais antecedem as crônicas na ordem visual e de teclado. Símbolo original do Catimba no cabeçalho, favicon e ícones locais nas 29 páginas. Lives de quarta e sexta com os rótulos literais confirmados pela equipe: 18h15 do Brasa e 22h15 de Portugal.

O namespace dos dados, CNAME, fotos integrais e os módulos compartilhados permanecem preservados. Revisões por módulo no manifesto evitam reutilizar um arquivo alterado do cache e evitam duas instâncias do roteador/aplicativo.

Validação: contratos Node, geração e revisão visual em Chromium, Firefox e WebKit na nuvem. As capturas e a fonte imutável do run devem acompanhar a aprovação. Modelos DOM e testes estáticos não certificam aparência. Dados sintéticos não certificam disponibilidade das APIs, dispositivos físicos ou autenticação Google real.

A integração Google de palpites compartilhados permanece separada e inativa até provisionamento, vínculos e testes reais de duas contas.

A revisão de capturas identificou conteúdo demais antes da manchete no celular. A entrada prioriza agora navegação e destaque; busca, descoberta de clubes e números ficam logo após o destaque, sem ocultar as informações. A chamada de lives/canais permanece na página inicial e não se repete nas seleções filtradas. A área Tabelas apresenta a classificação antes dos ajustes secundários. Os gates de manchete completa na primeira tela e cabeçalho da tabela antes de900px permanecem inalterados.
