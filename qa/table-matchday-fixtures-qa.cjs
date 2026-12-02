'use strict';
// Node-only fixture validation. Does not import Playwright or launch a browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const f=require('./table-matchday-fixtures.cjs');
const source=path.resolve(process.argv[2]||path.join(__dirname,'../site'));
const panelData=path.resolve(process.argv[3]||path.join(__dirname,'../panel/table-matchday-data.js'));
async function main(){
 const data=f.build(source),module=await import(pathToFileURL(panelData).href),tv=await import(pathToFileURL(path.join(source,'live-tv-data.js')).href);
 let count=0;const test=(name,fn)=>{fn();count++;console.log('OK '+name);};
 test('the synthetic ten-event fixture passes the actual agenda and probable validators',()=>{
  assert.equal(module.validateProbableDataset(data.probable),data.probable);
  const agenda=tv.normalizeTVSchedule(data.scoreboard(),{competition:'brasileirao',date:f.DAY},Date.parse(f.CLOCK));assert.equal(agenda.games.length,10);
  for(const game of agenda.games){const match=module.joinProbableMatch(data.probable,game,f.DAY);assert.ok(match);assert.equal(match.eventId,game.eventId);assert.equal(match.teams.length,2);}
  assert.equal(new Set(agenda.games.map(row=>row.eventId)).size,10);
 });
 test('all twenty rosters and coaches are explicitly synthetic with visible alternatives, notes and dates',()=>{
  assert.equal(data.probable.matches.flatMap(row=>row.teams).length,20);
  for(const team of data.probable.matches.flatMap(row=>row.teams)){assert.equal(team.players.length,11);assert.equal(new Set(team.players.map(row=>row.name)).size,11);assert.ok(team.players.every(row=>row.name.startsWith('QA ')));assert.ok(team.coach.startsWith('QA Técnico '));assert.ok(team.players.some(row=>row.alternatives?.[0].startsWith('QA alternativa ')));assert.ok(team.notes.some(note=>note.includes('fixture sintética')));assert.equal(team.asOf,'02/12/2026');}
  assert.equal(module.matchTimes(data.matches[0].kickoff).brazil.includes('02/12'),true);assert.equal(module.matchTimes(data.matches[0].kickoff).portugal.includes('03/12'),true);
 });
 test('raw ESPN variants express separate complete, partial and identity-mismatch cases',()=>{
  const id=data.matches[0].eventId,good=data.summary(id,'confirmed-home');assert.equal(good.rosters[0].roster.length,11);assert.equal(good.rosters[1].roster,undefined);assert.equal(new Set(good.rosters[0].roster.map(row=>row.athlete.id)).size,11);
  assert.equal(data.summary(id,'partial').rosters[0].roster.length,10);assert.notEqual(data.summary(id,'wrong-event').header.id,String(id));assert.notEqual(data.summary(id,'wrong-team-ids').header.competitions[0].competitors[0].team.id,String(data.matches[0].homeClub.espnId));assert.equal(data.summary(id,'wrong-home-away').header.competitions[0].competitors[0].homeAway,'away');assert.notEqual(Date.parse(data.summary(id,'wrong-kickoff').header.competitions[0].date),Date.parse(data.matches[0].kickoff));
 });
 test('the sentinel is a valid partial legacy state and never embeds a real identity or account',()=>{
  assert.equal(data.state.version,2);assert.equal(data.state.predictions['brasileirao:2026:cbf:371'].carlinhos[1],null);assert.ok(Object.values(data.entries).every(raw=>!raw.includes('@gmail.com')));assert.equal(data.entries['other-project:table-matchday-qa'],'KEEP_EXACT_UNRELATED_BYTES');
  const service=fs.readFileSync(path.join(__dirname,'integrated-fake-service.js'),'utf8');assert.equal(f.hash(service),'793753d47cc13f7d6897aa3eae11a94e75476ca4272b7664e4a081e8bcd75cbb');
 });
 console.log(`${count}/${count} Node fixture checks passed. Browser scenarios are prepared, not executed here.`);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
