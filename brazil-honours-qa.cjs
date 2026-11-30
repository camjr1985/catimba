const assert=require('node:assert/strict');
const clone=value=>JSON.parse(JSON.stringify(value));
const rows=(played=37)=>Array.from({length:20},(_,index)=>({teamName:index===0?'Flamengo':index===1?'Palmeiras':`Equipe ${index+1}`,rank:index+1,
  stats:{points:index===0?81:index===1?74:70-index*2,gamesPlayed:played}}));
(async()=>{
 const {brazilChampion,confirmedBrazilDestinations}=await import('./brazil-honours.js');
 let table=rows();table[0].teamName='Líder provisório';table[0].stats.points=75;
 assert.equal(brazilChampion(table,{season:'2026'}),null);
 table[0].stats.points=78;
 assert.equal(brazilChampion(table,{season:'2026'}).teamName,'Líder provisório');
 table[0].stats.points=77;
 assert.equal(brazilChampion(table,{season:'2026'}),null);
 table=rows();
 assert.equal(brazilChampion(table,{season:'2026'}).teamName,'Flamengo');
 assert.match(brazilChampion(table,{season:'2026'}).sourceUrl,/cbf\.com\.br/);
 assert.equal(brazilChampion(table,{season:'2027'}),null);
 console.log('OK an ordinary lead or possible tie never certifies a champion; an unassailable lead and the confirmed 2026 CBF title do');

 for(const mutate of [
   t=>t.pop(),t=>t[19]=null,t=>t[19].teamName='',t=>t[19].teamName='Flamengo',
   t=>t[19].rank=1,t=>delete t[19].rank,t=>t[19].rank=21,
   t=>t[19].stats.points=null,t=>t[19].stats.points='',t=>t[19].stats.points=false,t=>delete t[19].stats.points,
   t=>t[19].stats.gamesPlayed=null,t=>t[19].stats.gamesPlayed='',t=>t[19].stats.gamesPlayed=false,
   t=>t[19].stats.gamesPlayed=39,t=>t[0].stats.points=112,t=>t[1].stats.points=90
 ]){
   table=rows();mutate(table);
   assert.equal(brazilChampion(table,{season:'2026'}),null);
   assert.deepEqual(confirmedBrazilDestinations(table,{season:'2026'}),{});
 }
 table=rows();table[19].stats.points=0;table[19].stats.gamesPlayed=0;
 assert.notEqual(brazilChampion(table,{season:'2026'}),null);
 console.log('OK missing numbers never become zero; malformed, duplicate or contradictory ranks/points withhold honours; an explicit zero remains valid');

 table=rows();
 // Rank four can still be caught by rank five; rank three is already safe.
 table[2].stats.points=70;table[3].stats.points=65;table[4].stats.points=63;
 let destinations=confirmedBrazilDestinations(table,{season:'2026'});
 assert.ok(destinations[table[2].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 assert.ok(!destinations[table[3].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 table[4].stats.points=62;
 destinations=confirmedBrazilDestinations(table,{season:'2026'});
 assert.ok(!destinations[table[3].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 table[4].stats.points=61;
 destinations=confirmedBrazilDestinations(table,{season:'2026'});
 assert.ok(destinations[table[3].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 const before=JSON.stringify(table);confirmedBrazilDestinations(table,{season:'2026'});assert.equal(JSON.stringify(table),before);
 console.log('OK qualification bounds count a possible tie against the club and leave original standings untouched');

 table=rows(38);table[3].stats.points=table[4].stats.points=60;
 // Keep every lower rank at or below the tied final points.
 for(let i=5;i<20;i++)table[i].stats.points=Math.min(table[i].stats.points,60);
 destinations=confirmedBrazilDestinations(table,{season:'2026'});
 assert.equal(destinations[table[3].teamName].worstRank,4);
 assert.ok(destinations[table[3].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 assert.ok(!destinations[table[4].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 assert.equal(brazilChampion(table,{season:'2026'}).completed,true);
 assert.ok(destinations[table[15].teamName].destinations.some(text=>text.startsWith('Copa do Brasil')));
 assert.deepEqual(destinations[table[16].teamName].destinations,[]);
 console.log('OK a completed table uses its official tie-break ranks for the top four and Série A qualification cutoff');

 table=rows();table[10].stats.points=50;table[11].stats.points=45;
 for(let i=12;i<20;i++)table[i].stats.points=43-i;
 destinations=confirmedBrazilDestinations(table,{season:'2026',libertadoresWinner:table[10].teamName});
 assert.ok(destinations[table[10].teamName].destinations.some(text=>text.startsWith('Libertadores')));
 destinations=confirmedBrazilDestinations(rows(38),{season:'2026',libertadoresWinner:'Equipe 20'});
 assert.ok(!destinations['Equipe 20'].destinations.some(text=>text.startsWith('Libertadores')));
 assert.deepEqual(confirmedBrazilDestinations(table,{season:'2027',libertadoresWinner:'Palmeiras'}),{});
 console.log('OK a confirmed Libertadores winner gets a group berth only with Série A permanence guaranteed; 2027 rules are not extrapolated');
})().catch(error=>{console.error(error);process.exitCode=1;});
