const assert=require('node:assert/strict');
const empty=()=>({version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null});
const clone=value=>JSON.parse(JSON.stringify(value));
function storageFrom(entries){const values=new Map(entries);return {get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem(){throw Error('Reader must not write');},removeItem(){throw Error('Reader must not delete');}};}
(async()=>{
  const {readSavedSources,recoverMissing,buildHistoryRows}=await import('./history-data.js');
  const match='brasileirao:2026:cbf:363',second='brasileirao:2026:cbf:371';
  const fixtures=[{id:match,competition:'brasileirao',season:'2026',round:'37',home:'São Paulo',away:'Remo'},{id:second,competition:'brasileirao',season:'2026',round:'38',home:'Flamengo',away:'Chapecoense'}];
  const legacy={'37-0':[1,0,2,0,null,null],'37-1':[0,0,2,null,3,1],'38-0':[2,1,null,null,0,0]};
  const previous=empty();previous.predictions[second]={carlinhos:[3,0],tiba:[1,1]};
  const storage=storageFrom([['unrelated','not-json'],['catimba:v2',JSON.stringify(empty())],['catimba',JSON.stringify(legacy)],['catimba:before-import:100',JSON.stringify(previous)],['catimba:recovery:bad','{bad'],['catimba:before-recovery:huge','x'.repeat(5_000_001)],['catimba:recovery:unsupported','{"version":3}']]);
  const read=readSavedSources(storage);
  assert.equal(read.sources.length,2);assert.equal(read.warnings.length,3);
  const first=read.sources.find(source=>source.key==='catimba');
  assert.deepEqual(first.state.predictions[match].carlinhos,[0,0]);
  assert.deepEqual(first.state.predictions[match].tiba,[2,null]);
  assert.deepEqual(first.state.results[match],[3,1]);
  assert.deepEqual(first.state.predictions['legacy:38-0'].carlinhos,[2,1]);
  assert.deepEqual(first.rawLegacy,legacy);
  assert.equal(first.state.predictions[second],undefined);
  console.log('OK reader reads all requested namespaces without writing; known/unknown legacy mappings preserve zero and partial data');

  const denied=readSavedSources({get length(){throw Error('Denied');}});
  assert.equal(denied.sources.length,0);assert.equal(denied.warnings.length,1);
  const multiByte=readSavedSources(storageFrom([['catimba:recovery:utf8','"'+'á'.repeat(2_500_001)+'"']]));
  assert.equal(multiByte.sources.length,0);assert.match(multiByte.warnings[0],/limite/);
  console.log('OK unavailable and invalid copies remain untouched and return warnings');

  const current=empty(),before=JSON.stringify({current,sources:read.sources});
  const recovered=recoverMissing(current,read.sources);
  assert.equal(recovered.changed,true);assert.ok(recovered.recoveredCount>0);
  assert.deepEqual(recovered.state.predictions[match].carlinhos,[0,0]);
  assert.deepEqual(recovered.state.predictions[second].tiba,[1,1]);
  assert.deepEqual(recovered.state.results['legacy:38-0'],[0,0]);
  assert.equal(JSON.stringify({current,sources:read.sources}),before);
  recovered.state.predictions[match].carlinhos[0]=9;
  assert.deepEqual(first.state.predictions[match].carlinhos,[0,0]);
  console.log('OK an empty v2 can recover all source pairs without mutating source or current state');

  const intentional=empty();intentional.predictions[match]={carlinhos:[null,null],tiba:[0,0]};intentional.results[match]=null;
  const protectedState=recoverMissing(intentional,read.sources).state;
  assert.deepEqual(protectedState.predictions[match].carlinhos,[null,null]);
  assert.deepEqual(protectedState.predictions[match].tiba,[0,0]);assert.equal(protectedState.results[match],null);
  const noPair=empty();noPair.predictions[match]=null;
  assert.equal(recoverMissing(noPair,read.sources).state.predictions[match],null);
  const noLegacy=empty();noLegacy.legacy=null;
  assert.equal(recoverMissing(noLegacy,read.sources).state.legacy,null);
  console.log('OK existing nulls, empty pairs, zeroes and conflicting properties are never replaced');

  const priority=empty();priority.legacy={'37-1':[1,0,2,0,null,null]};
  const later=empty();later.predictions[match]={carlinhos:[4,2],tiba:[0,0]};
  const preferred=recoverMissing(priority,[{key:'later',label:'Later copy',state:later}]);
  assert.deepEqual(preferred.state.predictions[match].carlinhos,[1,0]);
  const a=empty(),b=empty();a.results[second]=[1,0];b.results[second]=[3,0];
  assert.deepEqual(recoverMissing(empty(),[{state:a},{state:b}]).state.results[second],[1,0]);
  console.log('OK retained current legacy has priority, then caller source order is honored');

  const guestCurrent=empty();guestCurrent.participants.push({id:'guest-new',name:'Visitante'});
  const guestCopy=empty();guestCopy.participants.push({id:'guest-old',name:'Visitante'},{id:'guest-add',name:'Convidada'},{id:'carlinhos',name:'Outra pessoa'},{id:'constructor',name:'Unsafe'});
  guestCopy.predictions[second]={'guest-old':[2,0],'guest-add':[null,1],constructor:[3,0]};
  const guestRecovered=recoverMissing(guestCurrent,[{state:guestCopy}]).state;
  assert.deepEqual(guestRecovered.predictions[second]['guest-new'],[2,0]);
  assert.deepEqual(guestRecovered.predictions[second]['guest-add'],[null,1]);
  assert.equal(guestRecovered.participants.length,4);
  assert.equal(Object.hasOwn(guestRecovered.predictions[second],'constructor'),false);
  console.log('OK guests use safe identities and unique names, preserving partial predictions');

  const ambiguous=empty();ambiguous.participants.push({id:'carlinhos',name:'Outro Carlinhos'},{id:'guest-one',name:'Mesmo nome'},{id:'guest-two',name:'Mesmo nome'});
  ambiguous.predictions[second]={carlinhos:[9,0],'guest-one':[1,0],'guest-two':[0,1]};
  const ambiguousRecovered=recoverMissing(empty(),[{state:ambiguous}]);
  assert.equal(ambiguousRecovered.recoveredCount,0);assert.equal(ambiguousRecovered.state.participants.length,2);
  assert.equal(Object.hasOwn(ambiguousRecovered.state.predictions,second),false);
  console.log('OK duplicate identities in a partially corrupt backup remain visible history, without automatic identity guesses');

  const viewCurrent=empty();viewCurrent.predictions[match]={carlinhos:[null,null],tiba:[2,null]};viewCurrent.results[match]=[0,0];
  const rows=buildHistoryRows(fixtures,viewCurrent,read.sources);
  assert.equal(rows.length,4);
  const known=rows.find(row=>row.id===match);
  assert.equal(known.label,'São Paulo × Remo');assert.equal(known.unmapped,false);
  assert.deepEqual(known.predictions.filter(pick=>pick.participantId==='carlinhos').map(pick=>pick.values),[[null,null],[0,0]]);
  assert.equal(known.predictions.find(pick=>pick.participantId==='tiba').sourceLabels.length,2);
  assert.deepEqual(known.results.map(result=>result.values),[[0,0],[3,1]]);
  const unknown=rows.find(row=>row.id==='legacy:38-0');
  assert.equal(unknown.fixture,null);assert.equal(unknown.unmapped,true);assert.match(unknown.label,/38-0/);
  assert.equal(unknown.label.includes('Flamengo'),false);
  assert.ok(rows.some(row=>row.id===second));
  console.log('OK history includes every saved round, conflicts and unknown records without inventing a match');

  const blank=empty();blank.predictions[match]={carlinhos:[null,null]};blank.results[match]=[null,null];
  assert.deepEqual(buildHistoryRows(fixtures,blank,[]),[]);
  assert.equal(recoverMissing(empty(),[{state:blank}]).recoveredCount,0);
  assert.equal(recoverMissing(empty(),[{state:blank}]).changed,false);
  const foreign=empty();foreign.predictions['libertadores:2026:final']={carlinhos:[1,0]};
  assert.deepEqual(buildHistoryRows(fixtures,foreign,[]),[]);
  console.log('OK empty-only and foreign competition entries do not claim a recovered Brasileirão result');
  console.log('History data QA aprovado.');
})().catch(error=>{console.error(error);process.exitCode=1;});
