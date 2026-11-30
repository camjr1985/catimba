# Interface editorial do Catimba

A interface usa preto, branco e amarelo como destaque. Canais e publicidade têm componentes React 19 pré-renderizados; notícias e áreas esportivas mantêm seus módulos existentes. O JavaScript de produção já está incluído em `assets/ui/`, sem CDN nem servidor React necessário para o GitHub Pages.

## Desenvolvimento

Com Node 20 ou superior e pnpm 11.25:

```text
pnpm install --frozen-lockfile
pnpm build:ui
pnpm preview
```

O build atualiza somente o trecho entre `brand:start` e `brand:end` no `index.html` e os bundles em `assets/ui/`. O HTML estático dos canais e links continua utilizável sem JavaScript. Não edite esse trecho gerado à mão.

`src/brand-hub.jsx` define canais, crônicas e apresentação dos formatos comerciais. `src/brand-client.jsx` hidrata exclusivamente `#brand-hub`; React não deve controlar `#news-room`, filtros dos clubes ou os contêineres do motor esportivo. `portal.css` concentra os tokens e estilos da interface editorial.

As páginas `cronica-carlinhos.html` e `cronica-tiba.html` ficam intencionalmente em construção. Não há primeira publicação ou data inventada. A publicidade apresenta os formatos disponíveis como proposta comercial, sem campanha, anunciante, preço ou contagem inventados. Conteúdo patrocinado futuro deve conservar o rótulo Publicidade.

As notícias estáticas são geradas por `scripts/build-news-pages.cjs`; alterar o template e regenerar, em vez de modificar cada página. Conteúdo e metadados dessas notícias são preservados pelo branding.

## Verificação

```text
node scripts/build-brand.mjs --check
node scripts/check-quality.cjs
node responsive-layout-qa.cjs --require-index
node news-qa.cjs
node reader-qa.cjs
node site-integration-qa.cjs
node news-pages-qa.cjs
node audience-qa.cjs
```

A revisão visual desta entrega usa somente o navegador interno, sem abrir navegadores do computador do usuário. Viewports não substituem aparelhos reais. A suíte remota de QA e os testes por motor do projeto permanecem necessários para ampliar essa cobertura.

Esta entrega parte de `codex/cux-portal-leitura`, commit `0062363a15758157ed3b00f0d1429e2c09ef6372`, e mantém o motor sob responsabilidade do Dev Catimba. A interface pública só muda depois da integração dessa base e do branding no ramo de publicação.
