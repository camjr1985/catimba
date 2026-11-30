const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const source = fs.readFileSync(path.join(__dirname, 'standings-zones.js'), 'utf8');
  const { projectZones } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  const teams = ['Flamengo', 'Palmeiras', 'Cruzeiro', 'Fluminense', 'Athletico-PR', 'Bahia',
    'Atlético-MG', 'Red Bull Bragantino', 'Santos', 'São Paulo', 'Vasco da Gama', 'Coritiba',
    'Vitória', 'Botafogo', 'Corinthians', 'Grêmio', 'Mirassol', 'Internacional', 'Remo', 'Chapecoense'];
  const rows = teams.map((teamName, index) => ({ teamName, rank: index + 1 }));
  const ranksOf = (zones, predicate, table = rows) => table.filter(row => predicate(zones[row.teamName])).map(row => row.rank);
  const range = (first, last) => Array.from({ length: last - first + 1 }, (_, index) => first + index);
  let scenarios = 0;
  for (const relegated of [false, true]) {
    const table = rows.map(row => ({ ...row }));
    if (relegated) {
      table.find(row => row.teamName === 'Grêmio').rank = 17;
      table.find(row => row.teamName === 'Mirassol').rank = 16;
      table.sort((a, b) => a.rank - b.rank);
    }
    for (const libertadoresWinner of ['Estudiantes', 'Palmeiras']) {
      for (const copaWinner of ['Grêmio', 'Palmeiras']) {
        const zones = projectZones(table, { libertadoresWinner, copaWinner });
        const extra = Number(libertadoresWinner === 'Palmeiras') + Number(relegated);
        const groupEnd = 4 + extra;
        const leagueEnd = 6 + extra;
        const expectedGroups = [...range(1, groupEnd), ...(!relegated ? [16] : [])];
        const expectedPrelim = [groupEnd + 1, groupEnd + 2];
        const expectedLib = [...range(1, leagueEnd), ...(!relegated ? [16] : [])];
        assert.deepEqual(ranksOf(zones, zone => zone.label === 'Libertadores · grupos', table), expectedGroups);
        assert.deepEqual(ranksOf(zones, zone => zone.label === 'Pré-Libertadores', table), expectedPrelim);
        assert.deepEqual(ranksOf(zones, zone => zone.type === 'libertadores', table), expectedLib);
        assert.deepEqual(ranksOf(zones, zone => zone.type === 'sulamericana', table), range(leagueEnd + 1, leagueEnd + 6));
        assert.deepEqual(ranksOf(zones, zone => zone.type === 'relegation', table), [17, 18, 19, 20]);
        assert.deepEqual(ranksOf(zones, zone => zone.copa2027, table), range(1, 16));
        assert.equal(Object.keys(zones).length, 20);
        assert.ok(Object.hasOwn(zones, 'Grêmio'));
        assert.ok(!Object.hasOwn(zones, 'gremio'));
        assert.ok(Object.values(zones).every(zone => zone.projection === true));
        scenarios++;
      }
    }
  }
  const undecided = projectZones(rows);
  assert.equal(undecided['Athletico-PR'].label, 'Libertadores · fase a definir');
  assert.equal(undecided['Bahia'].label, 'Pré-Libertadores');
  assert.equal(undecided['Atlético-MG'].type, 'continental-pending');
  assert.equal(undecided['Vitória'].type, 'sula-pending');
  assert.equal(undecided['Grêmio'].label, 'Libertadores · grupos');
  assert.deepEqual(projectZones(rows, { season: '2027' }), {});
  assert.deepEqual(projectZones(rows.slice(0, 19)), {});
  assert.deepEqual(projectZones(rows.map(row => ({ ...row, rank: 1 }))), {});
  assert.deepEqual(projectZones([...rows].reverse()), undecided);
  console.log(`Zone qualification checks passed: ${scenarios} resolved scenarios, pending finals, original keys, overlap, relegation and unsupported data.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
