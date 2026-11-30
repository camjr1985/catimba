const assert=require('node:assert/strict'),fs=require('node:fs'),{parseMatches}=require('./scripts/update-uefa-reports.cjs');
const clone=value=>JSON.parse(JSON.stringify(value));
(async()=>{
 const {normalizeUEFAReports}=await import('./uefa-match-reports.js'),payload=JSON.parse(fs.readFileSync('uefa-reports-data.json','utf8')),now=Math.max(Date.now(),Date.parse(payload.updatedAt)+1000),snapshot=normalizeUEFAReports(payload,{now});
 assert.ok(snapshot.items.length>=400);assert.ok(snapshot.clubs.length>=150);assert.ok(snapshot.items.filter(row=>row.documentUrl).length>=300);
 assert.ok(snapshot.items.every(row=>row.paidAttendance===null&&row.grossRevenueBRL===null&&row.revenueStatus==='not-published-by-source'));
 const madrid=snapshot.items.find(row=>row.uefaMatchId==='2049625');assert.equal(madrid.totalAttendance,76176);assert.equal(madrid.season,'2026');assert.equal(madrid.uefaSeasonYear,'2027');assert.equal(madrid.seasonLabel,'2026/27');assert.equal(madrid.documentUrl,'https://www.uefa.com/newsfiles/UCL/2027/2049625_FR.pdf');
 const selected=payload.items.findIndex(row=>row.uefaMatchId==='2049625');
 for(const mutate of [row=>row.sourceUrl='https://evil.example/',row=>row.documentUrl=row.documentUrl.replace('/2027/','/2026/'),row=>row.uefaSeasonYear='2026',row=>row.homeId=row.awayId,row=>row.homeCountry='XXX',row=>row.totalAttendance='76176',row=>row.grossRevenueBRL=123,row=>row.paidAttendance=0,row=>row.kickoff='2027-11-24T20:00:00Z']){const p=clone(payload);mutate(p.items[selected]);assert.equal(normalizeUEFAReports(p,{now}).items.length,snapshot.items.length-1);}
 const team=(id,name)=>({id,internationalName:name,isPlaceHolder:false,confederationType:'UEFA',typeIsNational:false,typeTeam:'DOMESTIC',countryCode:'ESP',translations:{displayName:{PT:name},countryName:{PT:'Espanha'}}});
 const raw={id:'2049625',competition:{id:'1',code:'UCL',sex:'MALE'},seasonYear:'2027',homeTeam:team('50051','Real Madrid'),awayTeam:team('50062','PSV'),status:'FINISHED',kickOffTime:{date:'2026-11-24',dateTime:'2026-11-24T20:00:00Z'},matchAttendance:76176};
 const parsed=parseMatches([raw],{seasonYear:'2027',fetchedAt:'2026-11-30T12:00:00Z'});assert.equal(parsed.items[0].totalAttendance,76176);assert.equal(parsed.items[0].documentUrl,null);assert.equal(parsed.clubs.length,2);
 for(const mutate of [row=>row.status='UPCOMING',row=>row.seasonYear='2026',row=>row.competition.id='14',row=>row.matchAttendance=-1,row=>row.homeTeam.isPlaceHolder=true]){const bad=clone(raw);mutate(bad);let data;try{data=parseMatches([bad],{seasonYear:'2027',fetchedAt:'2026-11-30T12:00:00Z'});}catch(error){assert.match(error.message,/No identified UEFA clubs/);continue;}assert.equal(data.items.length,0);}
 console.log('OK official UEFA attendance, exact split-season identity, independent UEFA IDs, confirmed PDF URLs and rejection of invented revenue/paid attendance or mismatched identities.');
})().catch(error=>{console.error(error);process.exitCode=1;});
