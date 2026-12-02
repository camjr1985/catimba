'use strict';
// Executed only by the isolated Linux runner selected in playwright.config.cjs.
// All story/standings data below are explicit UI fixtures, never real reporting.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const f = require('./news-fixtures.cjs');
const ORIGIN = 'http://127.0.0.1:8765';
const catalog = () => JSON.parse(fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR, 'club-catalog-data.json'), 'utf8')).clubs;
function fixtureData() {
  const clubs = catalog().filter(club => (club.memberships || []).some(row => row.competition === 'brasileirao' && String(row.season || club.season) === '2026'));
  const first = ['flamengo', 'palmeiras', 'cruzeiro', 'fluminense', 'athletico-pr', 'bahia', 'santos', 'atletico-mg'];
  const ordered = [...clubs].sort((a, b) => {
    const ai = first.includes(a.id) ? first.indexOf(a.id) : 100;
    const bi = first.includes(b.id) ? first.indexOf(b.id) : 100;
    return ai - bi || a.name.localeCompare(b.name, 'pt-BR');
  });
  if (ordered.length !== 20) throw new Error('The standings fixture needs the reviewed twenty-club Serie A catalogue');
  const entries = ordered.map((club, index) => {
    const points = index ? 74 - (index - 1) * 2 : 81, wins = Math.floor(points / 3), ties = points % 3;
    const stats = { rank: index + 1, points, gamesPlayed: 37, wins, ties, losses: 37 - wins - ties,
      pointsFor: 60 - index, pointsAgainst: 20 + index, pointDifferential: 40 - index * 2 };
    return { team: { id: String(club.espnId || 90000 + index), displayName: club.name, uf: club.uf },
      stats: Object.entries(stats).map(([name, value]) => ({ name, value, displayValue: String(value) })) };
  });
  const now = Date.now(), story = (key, title, pathname, clubIds, region = 'brasil') => ({
    id: key, title, url: 'https://ge.globo.com/' + pathname + '/noticia/2026/11/30/' + key + '.ghtml',
    sourceId: 'ge', sourceName: 'ge', publishedAt: new Date(now - 1000).toISOString(), topic: 'futebol', region,
    clubIds, sourceBrief: 'Chamada sintética para verificar precisão do filtro e leitura interna. Não representa notícia real.', imageUrl: null, author: 'Fixture de QA',
  });
  const items = [
    story('qa-flamengo', 'QA Flamengo prepara a próxima partida', 'futebol/times/flamengo', ['flamengo']),
    story('qa-santos', 'QA Santos define sua preparação', 'sp/santos-e-regiao/futebol/times/santos', ['santos']),
    story('qa-vasco', 'QA Vasco da Gama apresenta preparação', 'futebol/times/vasco', ['vasco']),
    story('qa-geral', 'QA Classificação do segundo turno do futebol brasileiro', 'futebol/brasileirao-serie-a', ordered.map(club => club.id)),
    story('qa-ex-clube', 'QA João Gomes, ex-Flamengo, marca no futebol inglês', 'futebol/futebol-internacional', ['flamengo'], 'mundo'),
    story('qa-confronto', 'QA Flamengo e Santos se enfrentam pelo campeonato', 'futebol/brasileirao-serie-a', ['flamengo', 'santos']),
    story('qa-juventus', 'QA: Juventus prepara sua próxima partida', 'futebol/futebol-internacional', ['world-espn-111'], 'mundo'),
    story('qa-real-madrid', 'QA: Real Madrid apresenta sua preparação', 'futebol/futebol-internacional', ['world-espn-86'], 'mundo'),
    story('qa-barcelona', 'QA: Barcelona define sua preparação', 'futebol/futebol-internacional', ['world-espn-83'], 'mundo'),
  ];
  return { clubs: ordered, entries, items, standings: { slug: 'bra.1', name: 'Brazilian Serie A', season: { year: 2026 },
    children: [{ name: 'Tabela sintética de QA', standings: { season: 2026, entries } }] },
    news: { version: 1, updatedAt: new Date(now).toISOString(), maxItems: 1800, items,
      clubFeeds: ordered.map(club => ({ clubId: club.id, available: true })), sources: [{ id: 'ge', lastSuccessAt: new Date(now).toISOString(), error: null }] } };
}
async function install(page) {
  const data = fixtureData(), pageErrors = [], requests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => { if (!localStorage.getItem('catimba:qa:initialized')) { localStorage.clear(); localStorage.setItem('catimba:qa:sentinel', 'untouched'); localStorage.setItem('catimba:qa:initialized', 'yes'); } });
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), sameOrigin = url.origin === ORIGIN;
    if (url.pathname.endsWith('/news-data.json')) return route.fulfill({ json: data.news });
    if (url.pathname.endsWith('/news-editorial-data.json')) return route.fulfill({ json: {
      version: 1, updatedAt: new Date().toISOString(), items: data.items.map(item => ({ url: item.url, checkedAt: 'fixture de interface',
        paragraphs: ['Síntese própria da fixture para exercitar a leitura dentro do Catimba.',
          'Este conteúdo serve exclusivamente ao teste e não descreve fatos ou resultados de uma partida real.'] })) } });
    if (/\.espn\.com$/.test(url.hostname) && url.pathname.endsWith('/standings')) {
      requests.push({ kind: 'standings', url: url.href });
      const slug=url.pathname.match(/\/soccer\/([^/]+)\//)?.[1];
      return route.fulfill({ json: slug==='bra.1'?data.standings:{slug,name:slug,season:{year:2026},children:[]} });
    }
    if (!sameOrigin && ['fetch', 'xhr'].includes(request.resourceType())) {
      requests.push({ kind: 'other-api', url: url.href });
      if (url.pathname.endsWith('/scoreboard')) {
        const slug = url.pathname.match(/\/soccer\/([^/]+)\//)?.[1];
        return route.fulfill({ json: { leagues: [{ slug }], events: [] } });
      }
      return route.fulfill({ status: 503, json: { fixture: 'unavailable; external service is outside this UI test' } });
    }
    if (!sameOrigin && request.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" rx="4" fill="#ddd"/><path d="M10 10h20v20H10z" fill="#888"/></svg>' });
    if (!sameOrigin) return route.abort('blockedbyclient');
    return route.fallback();
  });
  return { ...data, pageErrors, requests };
}

module.exports={install,fixtureData,ORIGIN};
