# CUX: QA isolado e reproduzível

## Revisão conjunta de clubes e tema · 30/11/2026

`club-theme.spec.cjs` acrescenta dois cenários (seis casos nos três motores) à suíte `all`: catálogo aberto e filtros em Notícias/Tabelas nas larguras 240, 320, 390, 844 e 1280; e Nordeste → PE → Série D → Maguary com foco, histórico e recarga. Verifica a cascata real da seta, tamanho dos campos, ordem da busca, geometria e registra PNGs/JSONs. A suíte completa passa a conter **87 casos preparados**. Esta revisão não executou esses casos: verificação de sintaxe não é resultado visual.

`qa/target.json` ainda identifica a entrega CUX anterior (`0062363…`), não a correção de clubes da PR31 (`f16ea2b…`) nem a próxima entrega do tema. Um próximo run deve usar o SHA completo da versão realmente publicada em `source_ref`; resultados antigos não certificam essas alterações. Nenhum navegador foi instalado ou executado no computador do usuário nesta revisão.

Suite canónica copiada da auditoria de 30/11/2026. A preparação e a verificação de sintaxe não executam browsers. **É proibido instalar ou executar browsers, inclusive headless, no PC do utilizador.** O config recusa ambientes fora do GitHub Actions Linux.

A execução autorizada é `.github/workflows/cux-qa.yml`, num runner Ubuntu descartável, com checkout da suite e checkout separado da fonte identificada por SHA completo em `target.json`. As branches `codex/cux-qa-*` contêm apenas o harness e seus alvos/evidências; não se altera nem se faz merge da produção. Dependências, browsers e perfis temporários ficam no runner. O servidor de QA é somente leitura e escuta apenas localhost. Tentativas separadas de Safari real em macOS e Chrome em emulador Android têm workflows/branches próprios e permanecem limitadas aos runners descartáveis.

## Baseline e contagem

`responsividade.spec.cjs` preserva os sete comportamentos da auditoria: 21 testes (sete × Chromium/Firefox/WebKit). Um caso percorre as 27 larguras de `matriz.json`; outro percorre os seis formatos do leitor. Os casos com falhas conhecidas usam asserts reais: nenhum `skip`, `fixme`, falha esperada ou `continue-on-error` transforma defeitos em sucesso. Resultados devem ser consultados no run e nos artifacts, sem inferir aprovação da existência desta suite.

Fixtures interceptam oito notícias sintéticas, resumos próprios e datas relativas. Não se alteram dados da produção ou storage de leitores reais. Os demais fetches externos são bloqueados. O teste não comprova atualização editorial, rede móvel real, imagens remotas ou velocidade da fonte publicada.

`results.json`, `evidence.json`, `html/`, traces, screenshots, package-lock das ferramentas e informação do runner são enviados como artifact mesmo quando os testes falham. Cada caso regista motor, versão, viewport, cenário e SHA da fonte; cada largura/diálogo tem geometria anexada. O status de CI continua a refletir as falhas.

## Versão e execução

Playwright **1.65.1**, verificado em 30/11/2026 nos [metadados oficiais npm](https://registry.npmjs.org/@playwright/test/1.65.1). Instalação remota dos três binários com `playwright install --with-deps chromium firefox webkit`, conforme [documentação oficial](https://playwright.dev/docs/browsers). O [workflow oficial de CI](https://playwright.dev/docs/ci-intro) fundamenta relatórios, traces e artifacts. Não executar os comandos Playwright neste PC.

Para o DEPOIS, publicar outra branch `codex/cux-qa-*` com apenas `qa/target.json` a identificar o SHA completo das alterações CUX e `phase: "after"`. Usar a mesma suite/versão permite comparar com o baseline. O workflow também aceita `workflow_dispatch` quando estiver disponível no repositório, sem mudar os arquivos da fonte.

## Pendências explícitas

WebKit Linux não equivale a Safari real. Chromium não certifica Android físico, Samsung Internet, WhatsApp ou Instagram. Viewport e CSS zoom não equivalem a zoom real do navegador. Safari real, aparelhos Android, navegadores internos WhatsApp/Instagram, zoom real 200%/400%, VoiceOver/TalkBack, teclado virtual, safe areas, barras dinâmicas, pinch zoom e desempenho em rede móvel permanecem **não testados** até haver ambiente autorizado e evidência própria.

As regressões ampliadas CUX preservam os sete comportamentos: render progressivo com uma fonte atrasada 12s, snapshots recentes, histórico e link limpo, APIs ausentes, texto 200%, CSS zoom 200%/400%, orientação e foco do salto ao conteúdo. Os seletores agora abrangem a manchete principal e a grade sem duplicar o mesmo artigo; o destaque é testado no modo produção. Esses testes não substituem as pendências manuais acima.

A suite anterior à revisão conjunta tinha **81 testes**: 21 dos sete comportamentos originais, 54 regressões ampliadas e seis medições de laboratório. A matriz original de 27 larguras permanece; 180px e 200px são sondagens adicionais de conteúdo essencial, sem exigir a primeira manchete na primeira viewport abaixo de 320px. Campos móveis exigem pelo menos 16px; controles da leitura pública/produção exigem nome e alvo de pelo menos 44×44px. O contraste efetivo não foi medido e permanece pendente.

## Evidência do baseline executado

[Run 46491863642](https://github.com/camjr1985/catimba/actions/runs/46491863642) em fonte `13ee4ba65f357f6a98d69c5f0cb36156191a0e69`: **9 passaram, 12 falharam**, com os 21 casos executados. Em cada motor falharam overflow em 240px, foco após destaque, primeira manchete/URL e API `AbortSignal.timeout` ausente. As seis dimensões do leitor, título extremo e busca/carregar mais passaram nos três. [Artifact completo](https://github.com/camjr1985/catimba/actions/runs/46491863642/artifacts/15411129838). O checkout da fonte permaneceu sem alterações. O primeiro push teve erro de validação do YAML antes de iniciar jobs; não é contado como teste executado.

## Desempenho de laboratório comparável

`suite: "perf"` executa apenas `performance.spec.cjs` (duas condições × três motores = seis casos), sem repetir os 21 comportamentos. A branch `codex/cux-qa-baseline-perf` mede a mesma fonte `13ee4ba`; depois usar a mesma suite/fixture na fonte CUX. `suite: "all"` inclui comportamentos e desempenho.

Cada condição usa contexto novo, 390×844, os mesmos oito artigos, assets locais reais e bloqueio idêntico de imagens externas: fonte local imediata com fonte remota imediata ou atrasada 12s. **O protocolo v2 amostra aos 15.000ms desde a navegação em ambas as versões**, registando também o tempo efetivo da amostra. Os JSONs registam recursos, `encodedBodySize`, transferências, imagens do cabeçalho, posição/tempo da manchete, LCP/CLS apenas se o motor os suportar, e tempo de uma interação de busca até o próximo frame. Falta de suporte não vira zero. A coleta v1 amostrava 1,5s após surgir a manchete; fica preservada como evidência inicial, mas seus bytes/LCP/CLS não servem para comparação com janela absoluta diferente. São observações sintéticas de laboratório, sem alegação de INP, p75, Core Web Vitals de campo ou rede móvel. RUM permanece pendente.
