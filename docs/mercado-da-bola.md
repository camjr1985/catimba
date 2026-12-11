# Mercado da Bola

`/mercado-da-bola.html` is a separate public page reached by ordinary links in the home navigation and HTML news area. It consumes the existing local/remote news snapshots, their original dates and the existing Catimba reading summaries. There is no new scheduled workflow, account, paid API or AI routine.

`market-news.js` selects football coverage concerning transfers, loans, contract renewals and coaches. It excludes retrospectives, rankings, administrative signatures, commercial deals, tactical exits and other sports. These rules select stories; they never infer that a deal was signed. Unreviewed stories are labelled **Notícia de mercado**.

`market-curation-data.json` contains four source-specific checks performed on 11 December. A reviewed stage applies only to the same canonical source URL, exact headline and original publication timestamp, and expires after 24 hours. An agreement with pending release/registration remains distinct from an announcement. A changed or denying headline loses the prior reviewed stage. The stage is attributed to the dated report, not a live contract database. Refreshing a feed does not extend an editorial check.

Loans mean a temporary player transfer, not a bank loan or anticipation of revenue. Financial, administrative and officer-installation stories are excluded. A denial of a sporting deal can remain relevant market coverage, but its title never creates a confirmed transaction badge.

The article renderer uses the existing Catimba summary and commentary where available, then a reviewed short context or the existing source excerpt. It does not invent a host's opinion or a new editorial text for incoming stories. Full reading uses the existing article/home reader links. URL parameters `q`, `clube`, `tipo` and `andamento` retain the page's public filters.

Images need an explicit `media.authorized: true`, an allowed source URL, credit and context in the reviewed record. A feed image or credit alone is not authorization. The initial four records have no media grants; existing club emblems retain their normal fallback. Do not copy the journal's candidate photo permissions into this page.

The journal link is loaded through the existing validated Jornal data loader. It shows an edition date only after a real public snapshot is confirmed. No nonexistent episode of 11 December is seeded.

The page checks the shared feed on load, on a throttled foreground return and every 15 minutes while visible. After interaction, new content is offered through a button instead of replacing focused controls or reading automatically. A feed failure retains the last valid selection. The dated HTML selection remains available without JavaScript; controls remain disabled until enhancement is ready.

`node scripts/build-market-page.cjs --check` checks the reproducible HTML selection. `market-news-qa.cjs` covers source/status binding, expiry, filtering, football/commercial negatives, image grants and discovery. `scripts/build-search-index.cjs` includes the new canonical page while keeping unfinished chronicles out of the sitemap.
