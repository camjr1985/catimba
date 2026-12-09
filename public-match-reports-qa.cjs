const assert=require('node:assert/strict'),fs=require('node:fs');
const clone=value=>JSON.parse(JSON.stringify(value));
(async()=>{
 const api=await import('./public-match-reports.js'),payload=JSON.parse(fs.readFileSync('official-state-documents-data.json','utf8')),now=Math.max(Date.now(),Date.parse(payload.updatedAt)+1000),snapshot=api.normalizePublicMatchReports(payload,{now});
 assert.equal(snapshot.items.length,22);assert.ok(snapshot.items.filter(row=>row.reportId!=='fpf:2026:4474:25').every(row=>row.totalAttendance!==null&&row.grossRevenueBRL!==null&&row.paidAttendance===null));
 const paulista=snapshot.items.find(row=>row.reportId==='fpf:2026:4474:25');assert.equal(paulista.ticketsSold,775);assert.equal(paulista.totalAttendance,null);assert.equal(paulista.grossRevenueBRL,23620);assert.equal(paulista.netRevenue,1228.85);
 const fixture={competition:'pernambucano',season:'2026',kickoff:'2026-03-01T21:00:00Z',home:'Sport',away:'Náutico',homeTeam:{uf:'PE'},awayTeam:{uf:'PE'}};
 const record=api.findPublicMatchReport(snapshot,fixture);assert.equal(record.totalAttendance,24605);assert.equal(record.grossRevenueBRL,1257260);assert.equal(record.sourceName,'Sport Club do Recife');assert.equal(record.evidencePage,2);assert.equal(record.paidAttendance,null);
 for(const change of [{season:'2027'},{competition:'brasileirao-b'},{kickoff:'2026-03-02T21:00:00Z'},{home:'Náutico',away:'Sport'},{awayTeam:{uf:'AL'}}])assert.equal(api.findPublicMatchReport(snapshot,{...fixture,...change}),null);
 const invalids=[row=>row.documentUrl='https://evil.example/report.pdf',row=>row.documentUrl+='?token=1',row=>row.documentUrl=row.documentUrl.replace('https:','http:'),row=>row.totalAttendance=-1,row=>row.paidAttendance=row.totalAttendance+1,row=>row.grossRevenueBRL='1257260',row=>row.season='2027',row=>row.evidencePage=0,row=>row.matchDate='2026-02-30'];
 for(const mutate of invalids){const p=clone(payload);mutate(p.items[0]);assert.equal(api.normalizePublicMatchReports(p,{now}).items.length,21);}
 const duplicates=clone(payload);duplicates.items.push(clone(duplicates.items[0]));assert.equal(api.normalizePublicMatchReports(duplicates,{now}).items.length,22);
 const ambiguous={...snapshot,items:[record,{...record,reportId:'other:verified'}]};assert.equal(api.findPublicMatchReport(ambiguous,fixture),null);
 console.log('OK 21 primary reports, source/page/date/edition/team/UF matching, valid zero/missing paid attendance, duplicate/ambiguity and hostile URL/number rejection.');
})().catch(error=>{console.error(error);process.exitCode=1;});
