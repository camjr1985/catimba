'use strict';
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const {confirmPublishedRef,createCommitAfterTreeCheck}=require('./github-publication.cjs');
const BRANCH='codex/catimba-live-feed', FILE='catimba-live-data.json', LIMIT=16000;
const shaOK=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const blob=text=>{const b=Buffer.from(text);return createHash('sha1').update(Buffer.from(`blob ${b.length}\0`)).update(b).digest('hex');};
function decode(data){
  if(data?.type!=='file'||data.encoding!=='base64'||!Number.isInteger(data.size)||data.size<1||data.size>LIMIT||!shaOK(data.sha)||typeof data.content!=='string')throw new Error('invalid-snapshot-envelope');
  if(data.content.length>8*Math.ceil(LIMIT/3))throw new Error('invalid-snapshot-envelope');
  const encoded=data.content.replace(/\s/g,'');
  if(encoded.length>4*Math.ceil(LIMIT/3)||encoded.length%4!==0||/[^A-Za-z0-9+/=]/.test(encoded))throw new Error('invalid-snapshot-envelope');
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.length!==data.size||bytes.toString('base64')!==encoded)throw new Error('invalid-snapshot-bytes');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(blob(text)!==data.sha)throw new Error('invalid-snapshot-hash');
  return text;
}
async function refreshAndPublish({github,context,core,collectSnapshot,validateSnapshot,sleep}){
  const repo=context.repo;
  if(repo?.owner!=='camjr1985'||repo?.repo!=='catimba'||context.ref!=='refs/heads/main'||!shaOK(context.sha))throw new Error('unauthorized-repository-or-ref');
  const {data:metadata}=await github.rest.repos.get(repo);
  if(metadata.private!==false||metadata.default_branch!=='main')throw new Error('requires-public-main');
  let exists=true,head;
  try{head=(await github.rest.git.getRef({...repo,ref:`heads/${BRANCH}`})).data.object?.sha;}
  catch(error){if(error.status!==404)throw error;exists=false;head=context.sha;}
  if(!shaOK(head))throw new Error('invalid-baseline-head');
  const {data:original}=await github.rest.git.getCommit({...repo,commit_sha:head});
  if(original.sha!==head||!shaOK(original.tree?.sha))throw new Error('invalid-baseline-tree');
  const {data:oldFile}=await github.rest.repos.getContent({...repo,path:FILE,ref:head});
  const oldText=decode(oldFile),previous=JSON.parse(oldText);validateSnapshot(previous);
  const snapshot=await collectSnapshot();validateSnapshot(snapshot);
  if(Date.parse(snapshot.checkedAt)<Date.parse(previous.checkedAt))throw new Error('snapshot-clock-regression');
  const now=Date.now();
  if(Date.parse(snapshot.checkedAt)>now+30000||Date.parse(snapshot.checkedAt)<now-120000)throw new Error('collection-not-current');
  for(const row of snapshot.channels){
    const old=previous.channels.find(x=>x.channelId===row.channelId);
    if(!old||Date.parse(row.checkedAt)<Date.parse(old.checkedAt))throw new Error('channel-clock-regression');
  }
  const text=JSON.stringify(snapshot)+'\n';
  if(Buffer.byteLength(text)>LIMIT)throw new Error('snapshot-too-large');
  const expected=blob(text);
  async function checkHead(){
    try{const {data}=await github.rest.git.getRef({...repo,ref:`heads/${BRANCH}`});if(!exists||data.object?.sha!==head)throw new Error('feed-changed-no-overwrite');}
    catch(error){if(error.status===404&&!exists)return;throw error;}
  }
  await checkHead();let published=head;
  if(!exists||oldFile.sha!==expected){
    const {data:newBlob}=await github.rest.git.createBlob({...repo,content:Buffer.from(text).toString('base64'),encoding:'base64'});
    if(newBlob.sha!==expected)throw new Error('created-blob-mismatch');
    const {data:tree}=await github.rest.git.createTree({...repo,base_tree:original.tree.sha,tree:[{path:FILE,mode:'100644',type:'blob',sha:expected}]});
    if(!shaOK(tree.sha))throw new Error('created-tree-invalid');
    const {data:commit}=await createCommitAfterTreeCheck({github,repo,branch:BRANCH,params:{...repo,message:'Conferir transmissões ao vivo do Catimba, sem IA',tree:tree.sha,parents:[head]},expectedEntry:{path:FILE,mode:'100644',type:'blob',sha:expected},assertBaselineHead:checkHead,sleep});
    if(!shaOK(commit.sha)||commit.tree?.sha!==tree.sha||commit.parents?.length!==1||commit.parents[0].sha!==head)throw new Error('created-commit-mismatch');
    await checkHead();
    if(exists)await github.rest.git.updateRef({...repo,ref:`heads/${BRANCH}`,sha:commit.sha,force:false});
    else await github.rest.git.createRef({...repo,ref:`refs/heads/${BRANCH}`,sha:commit.sha});
    published=commit.sha;
  }
  await confirmPublishedRef({github,repo,branch:BRANCH,expectedSha:published,previousSha:exists?head:null,sleep});
  const readback=decode((await github.rest.repos.getContent({...repo,path:FILE,ref:published})).data);
  if(readback!==text)throw new Error('published-content-mismatch');
  const report={checkedAt:snapshot.checkedAt,head:published,blob:expected,statuses:snapshot.channels.map(({channelId,status,video})=>({channelId,status,videoId:video?.id||null}))};
  core.info(JSON.stringify(report));
  if(snapshot.channels.some(row=>row.status==='unknown'))core.warning('Uma consulta não confirmou o estado do canal. O destaque correspondente permanece oculto.');
  return{snapshot,report};
}
module.exports={refreshAndPublish,decode,blob};
