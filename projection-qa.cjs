const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const source = fs.readFileSync('standings-projection.js', 'utf8');
  const { projectStandings } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  let passed = 0;
  const test = (name, callback) => { callback(); passed++; console.log(`OK ${name}`); };
  const row = (teamName, rank, overrides = {}) => ({ teamName, rank, stats: {
    points: '70', gamesPlayed: '36', wins: '21', ties: '7', losses: '8',
    pointDifferential: '+30', pointsFor: '60', pointsAgainst: '30', ...overrides
  }});
  const base = () => [row('Flamengo', 1), row('Palmeiras', 2, {
    points: '69', wins: '20', ties: '9', losses: '7', pointDifferential: '+22', pointsFor: '55', pointsAgainst: '33'
  })];
  const fixture = (id = 'r37', round = '37', extra = {}) => ({ id, round, competition: 'brasileirao',
    season: '2026', home: 'Flamengo', away: 'Palmeiras', ...extra });
  const pre = { state: 'pre', completed: false, stale: false, homeScore: null, awayScore: null };
  const after = { state: 'post', completed: true, stale: false, regulationConfirmed: true, homeScore: 2, awayScore: 0 };
  const run = (extra = {}, rows = base()) => projectStandings(rows, {
    fixtures: [fixture()], predictions: { r37: { carlinhos: [2, 1] } }, participantId: 'carlinhos',
    officialResults: { r37: pre }, season: '2026', ...extra
  });
  const team = (result, name) => result.rows.find(item => item.teamName === name);
  const finishedBase = () => [row('Flamengo', 1, { points: 80, gamesPlayed: 38, wins: 24, ties: 8, losses: 6,
    pointDifferential: 40, pointsFor: 70, pointsAgainst: 30 }),
  row('Palmeiras', 2, { points: 75, gamesPlayed: 38, wins: 22, ties: 9, losses: 7,
    pointDifferential: 30, pointsFor: 60, pointsAgainst: 30 })];

  test('vitória atualiza P/J/V/D/SG/GF/GA sem tocar na base', () => {
    const rows = base(), original = JSON.stringify(rows);
    const result = run({}, rows), home = team(result, 'Flamengo'), away = team(result, 'Palmeiras');
    assert.equal(result.appliedCount, 1); assert.equal(result.futureCount, 1); assert.equal(result.completedCount, 0);
    assert.deepEqual([home.stats.points, home.stats.gamesPlayed, home.stats.wins, home.stats.ties, home.stats.losses,
      home.stats.pointDifferential, home.stats.pointsFor, home.stats.pointsAgainst], [73, 37, 22, 7, 8, 31, 62, 31]);
    assert.deepEqual([away.stats.points, away.stats.gamesPlayed, away.stats.losses, away.stats.pointDifferential,
      away.stats.pointsFor, away.stats.pointsAgainst], [69, 37, 8, 21, 56, 35]);
    assert.equal(home.realRank, 1); assert.equal(home.realPoints, 70);
    assert.notEqual(home, rows[0]); assert.notEqual(home.stats, rows[0].stats);
    assert.equal(JSON.stringify(rows), original);
  });
  test('empate 0–0 é completo e soma um ponto para cada equipe', () => {
    const result = run({ predictions: { r37: { carlinhos: [0, 0] } } });
    assert.equal(result.appliedCount, 1);
    assert.equal(team(result, 'Flamengo').stats.points, 71);
    assert.equal(team(result, 'Palmeiras').stats.points, 70);
    assert.equal(team(result, 'Flamengo').stats.ties, 8);
    assert.equal(team(result, 'Palmeiras').stats.ties, 10);
  });
  test('palpite ausente, parcial ou inválido nunca vira 0–0', () => {
    for (const pair of [undefined, [null, null], [1, null], [null, 1], ['1', 0], [-1, 0], [100, 0], [0.5, 0], [0], [0, 0, 0]]) {
      const result = run({ predictions: { r37: { carlinhos: pair, tiba: [9, 9] } } });
      assert.equal(result.appliedCount, 0); assert.equal(result.pendingCount, 1);
      assert.equal(team(result, 'Flamengo').stats.points, 70);
    }
  });
  test('status live/post sem confirmação, ausente e fonte stale não aplicam', () => {
    for (const actual of [undefined, { ...pre, state: 'in' }, { ...after, regulationConfirmed: false },
      { ...pre, stale: true }, { ...after, stale: true }, { ...after, regulationConfirmed: undefined }]) {
      const result = run({ officialResults: { r37: actual } });
      assert.equal(result.appliedCount, 0); assert.equal(team(result, 'Flamengo').stats.gamesPlayed, 36);
    }
    assert.equal(run({ officialResults: { r37: { ...pre, state: 'in' } } }).skippedCount, 1);
  });
  test('GP real guarda ambos os lados e impede dupla contagem/mistura', () => {
    for (const games of [[37, 36], [36, 37], [37, 37], [38, 38]]) {
      const result = run({}, [row('Flamengo', 1, { gamesPlayed: games[0] }), row('Palmeiras', 2, { gamesPlayed: games[1] })]);
      assert.equal(result.appliedCount, 0);
    }
    const mixedPost = run({ officialResults: { r37: after } }, [row('Flamengo', 1, { gamesPlayed: 37 }), row('Palmeiras', 2)]);
    assert.equal(mixedPost.appliedCount, 0);
  });
  test('GP BASE permite 37 e 38 mesmo quando a lista chega invertida', () => {
    const result = run({ fixtures: [fixture('r38', '38'), fixture()],
      predictions: { r37: { carlinhos: [1, 0] }, r38: { carlinhos: [0, 0] } },
      officialResults: { r37: pre, r38: pre } });
    assert.equal(result.appliedCount, 2);
    assert.equal(team(result, 'Flamengo').stats.gamesPlayed, 38);
    assert.equal(team(result, 'Flamengo').stats.points, 74);
    assert.equal(team(result, 'Palmeiras').stats.gamesPlayed, 38);
  });
  test('substitui vitória real por derrota prevista, sem somar J', () => {
    const rows = finishedBase(), original = JSON.stringify(rows);
    const result = run({ fixtures: [fixture('r38', '38')], predictions: { r38: { carlinhos: [0, 1] } },
      officialResults: { r38: after } }, rows);
    const home = team(result, 'Flamengo'), away = team(result, 'Palmeiras');
    assert.equal(result.completedCount, 1); assert.equal(result.futureCount, 0); assert.equal(result.appliedCount, 1);
    assert.deepEqual([home.stats.points, home.stats.gamesPlayed, home.stats.wins, home.stats.ties, home.stats.losses,
      home.stats.pointDifferential, home.stats.pointsFor, home.stats.pointsAgainst], [77, 38, 23, 8, 7, 37, 68, 31]);
    assert.deepEqual([away.stats.points, away.stats.gamesPlayed, away.stats.wins, away.stats.ties, away.stats.losses,
      away.stats.pointDifferential, away.stats.pointsFor, away.stats.pointsAgainst], [78, 38, 23, 9, 6, 33, 61, 28]);
    assert.equal(home.realPoints, 80); assert.equal(away.rank, 1); assert.equal(home.rank, 2);
    assert.equal(JSON.stringify(rows), original);
  });
  test('substitui vitória por empate e empate por vitória preservando contadores', () => {
    const common = { fixtures: [fixture('r38', '38')], officialResults: { r38: after } };
    const draw = run({ ...common, predictions: { r38: { carlinhos: [1, 1] } } }, finishedBase());
    assert.deepEqual(['points', 'wins', 'ties', 'losses'].map(key => team(draw, 'Flamengo').stats[key]), [78, 23, 9, 6]);
    assert.deepEqual(['points', 'wins', 'ties', 'losses'].map(key => team(draw, 'Palmeiras').stats[key]), [76, 22, 10, 6]);
    const win = run({ ...common, officialResults: { r38: { ...after, homeScore: 2, awayScore: 2 } },
      predictions: { r38: { carlinhos: [0, 3] } } }, finishedBase());
    assert.deepEqual(['points', 'wins', 'ties', 'losses'].map(key => team(win, 'Flamengo').stats[key]), [79, 24, 7, 7]);
    assert.deepEqual(['points', 'wins', 'ties', 'losses'].map(key => team(win, 'Palmeiras').stats[key]), [77, 23, 8, 7]);
    assert.equal(team(win, 'Flamengo').stats.gamesPlayed, 38);
  });
  test('reaplicar placar real mantém estatísticas exatas', () => {
    const rows = finishedBase();
    const result = run({ fixtures: [fixture('r38', '38')], predictions: { r38: { carlinhos: [2, 0] } },
      officialResults: { r38: after } }, rows);
    assert.equal(result.appliedCount, 1);
    for (const original of rows) for (const [key, value] of Object.entries(original.stats)) {
      assert.equal(team(result, original.teamName).stats[key], Number(value));
    }
  });
  test('pós-jogo precisa placar válido e estatísticas que contenham o resultado', () => {
    for (const actual of [{ ...after, homeScore: null }, { ...after, awayScore: -1 }, { ...after, regulationConfirmed: false }]) {
      const result = run({ officialResults: { r37: actual } }, finishedBase());
      assert.equal(result.appliedCount, 0); assert.equal(result.pendingCount, 1);
    }
    const rows = finishedBase(); rows[0].stats.wins = 0;
    assert.equal(run({ officialResults: { r37: after } }, rows).appliedCount, 0);
  });
  test('aliases reais ESPN encontram equipes e não confundem Atlético com Athletico', () => {
    const result = run({ fixtures: [fixture('r37', '37', { home: 'Athletico-PR', away: 'Atlético-MG' })] },
      [row('Athletico Paranaense', 1), row('Atlético Mineiro', 2)]);
    assert.equal(result.appliedCount, 1);
    assert.equal(team(result, 'Athletico Paranaense').stats.points, 73);
    assert.equal(team(result, 'Atlético Mineiro').stats.losses, 9);
    const variants = [['Vasco', 'Vasco da Gama'], ['Bragantino', 'Red Bull Bragantino'], ['RB Bragantino', 'Bragantino']];
    for (const [sourceName, fixtureName] of variants) {
      assert.equal(run({ fixtures: [fixture('r37', '37', { home: fixtureName })] }, [row(sourceName, 1), row('Palmeiras', 2)]).appliedCount, 1);
    }
  });
  test('exclui outras competições/anos/rodadas/arquivo e ignora duplicatas', () => {
    const result = run({ fixtures: [fixture(), fixture(), fixture('same', '37', { home: 'Palmeiras', away: 'Flamengo' }),
      fixture('copa', '37', { competition: 'copa-brasil' }), fixture('year', '37', { season: '2027' }),
      fixture('archive', '37', { archived: true }), fixture('round', '36')] });
    assert.equal(result.appliedCount, 1); assert.equal(result.skippedCount, 2); assert.equal(result.pendingCount, 0);
  });
  test('desempata por P, V, SG e GF nessa ordem', () => {
    const rows = [row('A', 1, { points: 70, wins: 20, pointDifferential: 10, pointsFor: 40 }),
      row('B', 2, { points: 70, wins: 21, pointDifferential: 5, pointsFor: 30 }),
      row('C', 3, { points: 70, wins: 21, pointDifferential: 10, pointsFor: 40 }),
      row('D', 4, { points: 70, wins: 21, pointDifferential: 10, pointsFor: 41 }),
      row('E', 5, { points: 71, wins: 1, pointDifferential: -20, pointsFor: 1 })];
    const result = run({ fixtures: [] }, rows);
    assert.deepEqual(result.rows.map(item => item.teamName), ['E', 'D', 'C', 'B', 'A']);
    assert.equal(result.tied, false); assert.deepEqual(result.rows.map(item => item.rank), [1, 2, 3, 4, 5]);
  });
  test('empate técnico usa ordem real e informa critérios restantes', () => {
    const result = run({ fixtures: [] }, [row('B', 2), row('A', 1)]);
    assert.deepEqual(result.rows.map(item => item.teamName), ['A', 'B']);
    assert.equal(result.tied, true); assert.ok(result.rows.every(item => item.tied));
    assert.match(result.reason, /Empate técnico/);
  });
  test('GF ausente conserva bloco inteiro em ordem real sem inventar GF', () => {
    const rows = [row('A', 1, { pointsFor: 40 }), row('B', 2, { pointsFor: undefined }), row('C', 3, { pointsFor: 50 })];
    const result = run({ fixtures: [] }, rows);
    assert.deepEqual(result.rows.map(item => item.teamName), ['A', 'B', 'C']);
    assert.equal(team(result, 'B').stats.pointsFor, null); assert.equal(result.tied, true);
    const applied = run({}, [row('Flamengo', 1, { pointsFor: undefined }), row('Palmeiras', 2)]);
    assert.equal(applied.appliedCount, 1); assert.equal(team(applied, 'Flamengo').stats.pointsFor, null);
  });
  test('dados insuficientes ou equipe ambígua não recebem resultado', () => {
    const missing = base(); missing[0].stats.gamesPlayed = null;
    assert.equal(run({}, missing).appliedCount, 0);
    assert.equal(run({}, [row('Flamengo', 1), row('CR Flamengo', 2), row('Palmeiras', 3)]).appliedCount, 0);
    assert.equal(run({}, [row('Flamengo', 1)]).pendingCount, 1);
  });
  console.log(`QA da tabela dos palpites aprovado: ${passed} cenários.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
