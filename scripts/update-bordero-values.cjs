'use strict';
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {parseOfficialBordero,VERSION}=require('./parse-official-bordero.cjs');
const MAX_PDFS=12,MAX_BYTES=3000000;
function allowedDocument(row){
 try{const u=new URL(row.documentUrl);if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return false;
  if(row.sourceName==='CBF')return u.hostname==='conteudo.cbf.com.br'&&!u.search&&new RegExp(`^/sumulas/${row.season}/[0-9]+b\\.pdf$`).test(u.pathname);
  if(row.sourceName==='Federação Amazonense de Futebol')return u.hostname==='www.fafamazonas.com.br'&&!u.search&&/^\/site\/arquivos\/imagens\/bordero\/[a-zA-Z0-9_-]+\.pdf$/.test(u.pathname);
  if(row.sourceName==='Federação Paulista de Futebol')return u.hostname==='conteudo.fpf.org.br'&&new RegExp(`^/Competicoes/${row.season}/[0-9]+/boletins-financeiros/[0-9]+/boletins/[0-9]+\\.pdf$`).test(u.pathname)&&[...u.searchParams.keys()].every(k=>k==='v');
 }catch{}return false;
}
async function extract(row){
 if(!allowedDocument(row))throw Error('unapproved-document-source');
 const response=await fetch(row.documentUrl,{redirect:'error',headers:{'User-Agent':'CatimbaOfficialReports/1.0'},signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('official-source-unavailable');
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('document-too-large');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw Error('document-too-large');chunks.push(Buffer.from(value));}}finally{await reader.cancel();}
 const bytes=Buffer.concat(chunks);if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('not-a-pdf');
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'catimba-bordero-'));
 try{
  const file=path.join(directory,'report.pdf');await fs.writeFile(file,bytes);
  const result=spawnSync('pdftotext',['-layout',file,'-'],{encoding:'utf8',timeout:10000,maxBuffer:600000,windowsHide:true});
  if(result.status!==0)throw Error('pdf-text-unavailable');
  return {...parseOfficialBordero(result.stdout,row),financialPdfSha256:crypto.createHash('sha256').update(bytes).digest('hex')};
 }finally{await fs.rm(directory,{recursive:true,force:true});}
}
async function enrich(snapshots,{now=Date.now(),read=extract,maxPdfs=MAX_PDFS}={}){
 const stamp=new Date(now).toISOString(),candidates=snapshots.flatMap((snapshot,index)=>(snapshot.items||[]).map((row,position)=>({row,index,position}))).filter(({row})=>{
  if(!allowedDocument(row))return false;
  const checked=Date.parse(row.financialCheckedAt),ttl=row.financialCheckStatus==='parsed'?7*86400000:6*3600000;
  return !Number.isFinite(checked)||checked>now||now-checked>=ttl;
 }).sort((a,b)=>(Number(b.row.sourceName!=='CBF')-Number(a.row.sourceName!=='CBF'))||b.row.matchDate.localeCompare(a.row.matchDate));
 const outputs=structuredClone(snapshots),counts=snapshots.map(()=>({attempted:0,parsed:0,failed:0}));let parsed=0,failed=0,attempted=0;
 // Sequential, strictly bounded requests: no visitor fan-out and no retry loop against unavailable hosts.
 for(const {row,index,position} of candidates.slice(0,maxPdfs)){
  attempted++;counts[index].attempted++;let next={...row,financialCheckedAt:stamp};
  try{const values=await read(row);
   // A partial extraction cannot erase a previously verified numeric fact.
   for(const field of ['totalAttendance','paidAttendance','ticketsSold','stadiumCapacity','matchCapacity','grossRevenueBRL','netRevenue'])if(typeof row[field]==='number'&&Number.isFinite(row[field])&&(values[field]===null||values[field]===undefined))throw Error('partial-read-would-drop-verified-field');
   next={...next,...values,financialFetchedAt:stamp,financialCheckStatus:'parsed'};parsed++;counts[index].parsed++;}
  catch{next.financialCheckStatus='unavailable-or-unsupported';failed++;counts[index].failed++;}
  outputs[index].items[position]=next;
 }
 for(const [index,snapshot] of outputs.entries()){snapshot.financialCoverage={checkedAt:stamp,parserVersion:VERSION,...counts[index],maxPdfs,scope:'registered-official-documents-only'};if(counts[index].parsed)snapshot.updatedAt=stamp;}
 return {outputs,report:{checkedAt:stamp,attempted,parsed,failed,maxPdfs,remaining:Math.max(0,candidates.length-attempted)}};
}
async function main(){
 const root=path.resolve(__dirname,'..'),names=['official-borderos-data.json','official-state-documents-data.json'],snapshots=await Promise.all(names.map(async name=>JSON.parse(await fs.readFile(path.join(root,name),'utf8'))));
 const {outputs,report}=await enrich(snapshots);for(let i=0;i<names.length;i++){const file=path.join(root,names[i]),temp=file+'.tmp';await fs.writeFile(temp,JSON.stringify(outputs[i],null,2)+'\n');await fs.rename(temp,file);}
 console.log(JSON.stringify(report));
}
module.exports={allowedDocument,enrich,extract};if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
