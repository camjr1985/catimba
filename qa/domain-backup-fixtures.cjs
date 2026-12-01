'use strict';
// Existing application storage contracts only. This file defines no backup API.
const SOURCE_ORIGIN = 'https://camjr1985.github.io';
const SOURCE_URL = SOURCE_ORIGIN + '/catimba/';
const DESTINATION_ORIGIN = 'https://catimbafutebol.com.br';
const DESTINATION_URL = DESTINATION_ORIGIN + '/';
const WWW_ORIGIN = 'https://www.catimbafutebol.com.br';
const WWW_URL = WWW_ORIGIN + '/';
const DATA_PAGE = '/__qa__/domain-backup.html';
const PREDICTION_DATABASE = { name: 'catimba-predictions', version: 1, store: 'snapshots', keyPath: 'id' };
const MIGRATION_DATABASE = { name: 'catimba-domain-migration', version: 1, store: 'archives', keyPath: 'id' };
const UNRELATED_DATABASE = { name: 'other-project-domain-qa', version: 1, store: 'notes', keyPath: 'id' };
const FIXTURE_STAMP = '2026-12-01T10:00:00.000Z';
const FIXTURE_ARTICLE = 'https://ge.globo.com/futebol/times/flamengo/noticia/2026/11/30/qa-domain-backup.ghtml';

function stateFixture() {
  return { version: 2, participants: [{ id: 'carlinhos', name: 'Carlinhos' }, { id: 'tiba', name: 'Tiba' }],
    predictions: {
      'brasileirao:2026:cbf:363': { carlinhos: [0, 0], tiba: [0, null] },
      'brasileirao:2026:cbf:371': { carlinhos: [null, 0], tiba: [null, null] },
    },
    results: { 'brasileirao:2026:cbf:363': [0, 0], 'brasileirao:2026:cbf:371': [null, 0] },
    champions: { carlinhos: '', tiba: 'Palmeiras' }, tournamentChampions: { 'brasileirao:2026': { carlinhos: '', tiba: 'Flamengo' } },
    lineups: { carlinhos: { teamName: 'Palmeiras', players: Array.from({ length: 11 }, (_, i) => `Atleta QA ${i + 1}`) } },
    teamLineups: { tiba: { Palmeiras: { formation: '4-3-3', players: Array.from({ length: 11 }, (_, i) => ({ name: `Atleta posição ${i + 1}`, position: i ? 'Meia' : 'Goleiro', row: i ? 2 : 0, x: i ? 50 : 0, y: i ? 50 : 0 })) } } },
    legacy: { '37-1': [0, 0, 0, null, 0, 0] }, updatedAt: FIXTURE_STAMP };
}
function makeDomainBackupFixtures({ corruptSnapshot = false } = {}) {
  const state = stateFixture(), raw = JSON.stringify(state), older = structuredClone(state);
  older.updatedAt = '2026-11-30T10:00:00.000Z';
  const draft = { [FIXTURE_ARTICLE]: { author: 'Tiba', title: 'Rascunho local de QA', text: 'Primeiro parágrafo de teste.\n\nSegundo parágrafo com acentuação: futebol, crônica e opinião.', updatedAt: FIXTURE_STAMP } };
  return {
    source: {
      localEntries: {
        'catimba:v2': raw,
        catimba: JSON.stringify({ '37-1': [0, 0, 0, null, 0, 0] }),
        'catimba:autosave:v1:1796032800000': JSON.stringify(older),
        'catimba:before-import:1796032800000': JSON.stringify(older),
        'catimba:recovery:1796032800001': '{registro local truncado para recuperação:0,',
        'catimba:news-editorial:v1': JSON.stringify(draft),
        'catimba:news-club:v1': 'flamengo',
        'catimba:news-featured:v1': FIXTURE_ARTICLE,
        'catimba:news-featured:v2': JSON.stringify([FIXTURE_ARTICLE]),
        'catimba:live-pitch-positions:v1:qa-match': JSON.stringify({ version: 1, positions: { 'home:100': { x: 0, y: 0 }, 'away:200': { x: 100, y: 0 } } }),
      },
      snapshots: [{ id: 'qa-domain-snapshot-current', raw, savedAt: Date.parse(FIXTURE_STAMP) },
        { id: 'qa-domain-snapshot-earlier', raw: JSON.stringify(older), savedAt: Date.parse(older.updatedAt) },
        ...(corruptSnapshot ? [{ id: 'qa-domain-snapshot-corrupt', raw: '{snapshot bruto truncado:0,', savedAt: Date.parse(older.updatedAt) - 1 }] : [])],
      unrelatedEntries: { 'other-project:notes:v1': 'origem:A; preservar integralmente', 'catimba-other:v1': 'prefixo semelhante pertence a outro projeto' },
      unrelatedRows: [{ id: 'other-origin-A', value: 'Não exportar nem alterar este registro de outro projeto.' }],
    },
    destination: {
      localEntries: {}, snapshots: [], createPredictionDatabase: false,
      unrelatedEntries: { 'other-project:notes:v1': 'origem:B; preservar integralmente', 'catimba-other:v1': 'outro projeto no destino' },
      unrelatedRows: [{ id: 'other-origin-B', value: 'Conteúdo independente da segunda origem.' }],
    },
    state, raw, draft, article: FIXTURE_ARTICLE,
  };
}
module.exports = { SOURCE_ORIGIN, SOURCE_URL, DESTINATION_ORIGIN, DESTINATION_URL, WWW_ORIGIN, WWW_URL, DATA_PAGE, PREDICTION_DATABASE, MIGRATION_DATABASE, UNRELATED_DATABASE, FIXTURE_STAMP, makeDomainBackupFixtures };
