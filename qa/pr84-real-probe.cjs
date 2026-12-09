const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const root=process.env.CATIMBA_SOURCE_DIR,{enrich}=require(path.join(root,'scripts/update-bordero-values.cjs'));
 const data=JSON.parse(fs.readFileSync(path.join(root,'official-state-documents-data.json'))),cbf=JSON.parse(fs.readFileSync(path.join(root,'official-borderos-data.json')));
 const items=[data.items.find(r=>r.reportId==='faf-am:2026:39'),data.items.find(r=>r.reportId==='fpf:2026:4474:25'),...cbf.items.slice(-2)].map(r=>{const x={...r};delete x.financialCheckedAt;return x;});
 const seed={version:1,items,updatedAt:data.updatedAt},before=JSON.stringify(seed),result=await enrich([seed],{maxPdfs:4});assert.equal(JSON.stringify(seed),before);
 const [faf,fpf]=result.outputs[0].items;assert.equal(faf.financialCheckStatus,'parsed');assert.equal(faf.totalAttendance,2906);assert.equal(faf.grossRevenueBRL,41260);assert.equal(fpf.financialCheckStatus,'parsed');assert.equal(fpf.ticketsSold,775);assert.equal(fpf.totalAttendance,null);assert.equal(fpf.grossRevenueBRL,23620);
 fs.writeFileSync(path.join(process.env.CUX_ARTIFACTS_DIR,'pr84-real-extraction.json'),JSON.stringify({...result,sourceRef:process.env.CUX_SOURCE_REF,readOnly:true},null,2));
 console.log('REAL_OFFICIAL_PDF_RESULT',JSON.stringify(result.report));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
