const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Independent allocation: preserve mandatory club berths, then fill league
// vacancies. In particular, allocate the cup runner-up before league prelims.
function referenceZones(rows, libertadoresWinner, copaWinner) {
  const eligible = rows.filter(row => row.rank <= 16).map(row => row.teamName);
  const groups = new Set(rows.slice(0, 4).map(row => row.teamName));
  const titleHolder = libertadoresWinner === 'Palmeiras' && eligible.includes('Palmeiras');
  if (titleHolder) groups.add('Palmeiras');
  const runner = copaWinner === 'Grêmio' ? 'Palmeiras' : 'Grêmio';
  if (eligible.includes(copaWinner) && !groups.has(copaWinner)) groups.add(copaWinner);
  else if (eligible.includes(runner) && !groups.has(runner)) groups.add(runner);
  const groupCount = 5 + Number(titleHolder);
  for (const team of eligible) {
    if (groups.size >= groupCount) break;
    groups.add(team);
  }
  const prelim = new Set();
  if (eligible.includes(runner) && !groups.has(runner)) prelim.add(runner);
  for (const team of eligible) {
    if (prelim.size >= 2) break;
    if (!groups.has(team)) prelim.add(team);
  }
  const sula = new Set(eligible.filter(team => !groups.has(team) && !prelim.has(team)).slice(0, 6));
  return { groups, prelim, sula };
}

(async () => {
  const source = fs.readFileSync(path.join(__dirname, 'standings-zones.js'), 'utf8');
  const { projectZones } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  let scenarios = 0;
  for (let palRank = 1; palRank <= 20; palRank++) {
    for (let greRank = 1; greRank <= 20; greRank++) {
      if (palRank === greRank) continue;
      const rows = Array.from({ length: 20 }, (_, index) => {
        const rank = index + 1;
        return { rank, teamName: rank === palRank ? 'Palmeiras' : rank === greRank ? 'Grêmio' : `Clube ${rank}` };
      });
      for (const libertadoresWinner of ['Palmeiras', 'Estudiantes']) {
        for (const copaWinner of ['Palmeiras', 'Grêmio']) {
          const actual = projectZones(rows, { libertadoresWinner, copaWinner });
          const expected = referenceZones(rows, libertadoresWinner, copaWinner);
          const context = `Pal=${palRank}, Gr=${greRank}, Lib=${libertadoresWinner}, CdB=${copaWinner}`;
          for (const row of rows) {
            const zone = actual[row.teamName];
            const label = row.rank >= 17 ? 'Zona de rebaixamento'
              : expected.groups.has(row.teamName) ? 'Libertadores · grupos'
              : expected.prelim.has(row.teamName) ? 'Pré-Libertadores'
              : expected.sula.has(row.teamName) ? 'Sul-Americana'
              : 'Sem vaga continental nesta projeção';
            assert.equal(zone?.label, label, `${context}; ${row.teamName}`);
            assert.equal(zone?.copa2027, row.rank <= 16, `${context}; CdB badge ${row.teamName}`);
          }
          assert.equal(expected.groups.size, 5 + Number(libertadoresWinner === 'Palmeiras' && palRank <= 16));
          assert.equal(expected.prelim.size, 2);
          assert.equal(expected.sula.size, 6);
          scenarios++;
        }
      }
    }
  }
  console.log(`Arbitrary qualification positions passed: ${scenarios} scenarios, all distinct Palmeiras/Grêmio ranks 1–20 and both finals.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
