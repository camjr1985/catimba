# CUX: QA isolado e reproduzível

Suite canónica copiada da auditoria de 30/11/2026. A preparação e a verificação de sintaxe não executam browsers. **É proibido instalar ou executar browsers, inclusive headless, no PC do utilizador.** O config recusa ambientes fora do GitHub Actions Linux.

A execução autorizada é `.github/workflows/cux-qa.yml`, num runner Ubuntu descartável, com checkout da suite e checkout separado da fonte identificada por SHA completo em `target.json`. Apenas a branch `codex/cux-qa-baseline` é publicada para este baseline; não se altera nem se faz merge da produção. Dependências, browsers e perfis temporários ficam no runner. O servidor de QA é somente leitura e escuta apenas localhost.

## Baseline e contagem

`responsividade.spec.cjs` preserva os sete comportamentos da auditoria: 21 testes (sete × Chromium/Firefox/WebKit). Um caso percorre as 27 larguras de `matriz.json`; outro percorre os seis formatos do leitor. Os casos com falhas conhecidas usam asserts reais: nenhum `skip`, `fixme`, falha esperada ou `continue-on-error` transforma defeitos em sucesso. Resultados devem ser consultados no run e nos artifacts, sem inferir aprovação da existência desta suite.

Fixtures interceptam oito notícias sintéticas, resumos próprios e datas relativas. Não se alteram dados da produção ou storage de leitores reais. Os demais fetches externos são bloqueados. O teste não comprova atualização editorial, rede móvel real, imagens remotas ou velocidade da fonte publicada.

`results.json`, `evidence.json`, `html/`, traces, screenshots, package-lock das ferramentas e informação do runner são enviados como artifact mesmo quando os testes falham. Cada caso regista motor, versão, viewport, cenário e SHA da fonte; cada largura/diálogo tem geometria anexada. O status de CI continua a refletir as falhas.

## Versão e execução

Playwright **1.65.1**, verificado em 30/11/2026 nos [metadados oficiais npm](https://registry.npmjs.org/@playwright/test/1.65.1). Instalação remota dos três binários com `playwright install --with-deps chromium firefox webkit`, conforme [documentação oficial](https://playwright.dev/docs/browsers). O [workflow oficial de CI](https://playwright.dev/docs/ci-intro) fundamenta relatórios, traces e artifacts. Não executar os comandos Playwright neste PC.

Para o DEPOIS, publicar outra branch `codex/cux-qa-*` com apenas `qa/target.json` a identificar o SHA completo das alterações CUX e `phase: "after"`. Usar a mesma suite/versão permite comparar com o baseline. O workflow também aceita `workflow_dispatch` quando estiver disponível no repositório, sem mudar os arquivos da fonte.

## Pendências explícitas

WebKit Linux não equivale a Safari real. Chromium não certifica Android físico, Samsung Internet, WhatsApp ou Instagram. Viewport e CSS zoom não equivalem a zoom real do navegador. Safari real, aparelhos Android, navegadores internos WhatsApp/Instagram, zoom real 200%/400%, VoiceOver/TalkBack, teclado virtual, safe areas, barras dinâmicas, pinch zoom e desempenho em rede móvel permanecem **não testados** até haver ambiente autorizado e evidência própria.

As regressões ampliadas CUX serão acrescentadas preservando os sete comportamentos: render progressivo com uma fonte atrasada 12s, snapshots recentes, histórico e link limpo, APIs ausentes, texto 200%, CSS zoom 200%/400%, orientação e foco do salto ao conteúdo. Esses testes não substituem as pendências manuais acima.
