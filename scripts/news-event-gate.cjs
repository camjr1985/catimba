'use strict';
const crypto=require('node:crypto');
const REPO='camjr1985/catimba',INTERVAL_MS=20*60*1000;
const UPSTREAM=Object.freeze({
 'Qualidade do Catimba':'.github/workflows/quality.yml',
 'Atualizar tabelas e documentos oficiais':'.github/workflows/football.yml',
 'Atualizar inscritos dos canais':'.github/workflows/audience.yml',
 'Atualizar escalações prováveis do Catimba':'.github/workflows/lineups.yml',
 'Conferir lives do Catimba':'.github/workflows/live-highlight.yml',
 'Atualizar Jornal Expresso do Resenha':'.github/workflows/jornal-expresso.yml',
 'Manter o Catimba atualizado':'.github/workflows/maintenance.yml'
});
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
function invalid(code){throw Object.assign(Error(code),{code});}
function trusted(context){
 const p=context?.payload,r=p?.repository;
 if(context?.repo?.owner!=='camjr1985'||context?.repo?.repo!=='catimba'||r?.full_name!==REPO||r?.private!==false||context?.ref!=='refs/heads/main'||!sha(context?.sha))return false;
 if(context.eventName==='workflow_dispatch')return true;
 const w=p.workflow_run;
 return context.eventName==='workflow_run'&&w?.conclusion==='success'&&w.head_branch==='main'&&w.head_repository?.full_name===REPO&&['push','schedule','workflow_dispatch'].includes(w.event)&&Number.isSafeInteger(w.workflow_id)&&w.workflow_id>0&&sha(w.head_sha)&&Object.hasOwn(UPSTREAM,w.name);
}
async function verifyNewsEvent({github,context}={}){
 if(!trusted(context))return{eligible:false,reason:'untrusted-event'};
 const repo={owner:'camjr1985',repo:'catimba'};
 if(context.eventName==='workflow_run'){
  const w=context.payload.workflow_run,{data}=await github.rest.actions.getWorkflow({...repo,workflow_id:w.workflow_id});
  if(data.id!==w.workflow_id||data.path!==UPSTREAM[w.name]||data.state!=='active')return{eligible:false,reason:'untrusted-workflow'};
 }
 const main=(await github.rest.git.getRef({...repo,ref:'heads/main'})).data.object;
 if(!sha(main?.sha))invalid('invalid-main');
 if(main.sha!==context.sha||context.eventName==='workflow_run'&&context.payload.workflow_run.head_sha!==main.sha)return{eligible:false,reason:'superseded-main'};
 return{eligible:true,reason:'trusted-event'};
}
async function checkNewsDue({github,context,now=Date.now()}={}){
 if(!Number.isFinite(now))invalid('invalid-clock');
 const verified=await verifyNewsEvent({github,context});if(!verified.eligible)return{due:false,reason:verified.reason};
 const repo={owner:'camjr1985',repo:'catimba'};
 const head=(await github.rest.git.getRef({...repo,ref:'heads/codex/news-feed'})).data.object;
 if(!sha(head?.sha))invalid('invalid-feed-head');
 const file=(await github.rest.repos.getContent({...repo,path:'news-data.json',ref:head.sha})).data;
 if(file.type!=='file'||file.path!=='news-data.json'||!['base64','none'].includes(file.encoding)||!Number.isSafeInteger(file.size)||file.size<2||file.size>4000000||!sha(file.sha))invalid('invalid-feed-file');
 const encoded=file.encoding==='base64'?file:(await github.rest.git.getBlob({...repo,file_sha:file.sha})).data;
 if(encoded.encoding!=='base64'||encoded.size!==file.size||typeof encoded.content!=='string'||encoded.sha!==file.sha)invalid('invalid-feed-blob');
 const bytes=Buffer.from(encoded.content,'base64');
 if(bytes.length!==file.size||crypto.createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex')!==file.sha)invalid('feed-hash-mismatch');
 let data;try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{invalid('invalid-feed-json');}
 const stamp=typeof data.updatedAt==='string'?Date.parse(data.updatedAt):NaN;
 if(data.version!==1||!Array.isArray(data.items)||!Number.isFinite(stamp)||new Date(stamp).toISOString().replace('.000Z','Z')!==data.updatedAt.replace('.000Z','Z')||stamp>now+300000)invalid('invalid-feed-clock');
 const ageMs=Math.max(0,now-stamp);
 return{due:ageMs>=INTERVAL_MS,reason:ageMs>=INTERVAL_MS?'edition-due':'edition-fresh',feedHead:head.sha,updatedAt:data.updatedAt,ageSeconds:Math.floor(ageMs/1000),intervalSeconds:INTERVAL_MS/1000,event:context.eventName,upstream:context.payload.workflow_run?.name||null};
}
module.exports={checkNewsDue,verifyNewsEvent,trusted,UPSTREAM,INTERVAL_MS};
