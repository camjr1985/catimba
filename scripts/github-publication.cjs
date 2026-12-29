'use strict';
const {setTimeout: realSleep}=require('node:timers/promises');

const READ_BACKOFF_MS=Object.freeze([1000,2000,4000,8000]);
const MAX_TREE_COMMIT_ATTEMPTS=3;
const shaOK=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
const branches=new Set(['codex/news-feed','codex/catimba-live-feed']);
function checkRepo(repo){
  if(!repo||typeof repo.owner!=='string'||!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(repo.owner)||typeof repo.repo!=='string'||!/^[A-Za-z0-9_.-]{1,100}$/.test(repo.repo))throw new Error('invalid-publication-repository');
}
function failure(code,details={}){return Object.assign(new Error(code),{code,...details});}
function budget(sleep){
  if(typeof sleep!=='function')throw new Error('invalid-publication-sleep');
  let index=0,waitedMs=0;
  return{get waitedMs(){return waitedMs;},async pause(error){
    if(index>=READ_BACKOFF_MS.length)throw error;
    const delay=READ_BACKOFF_MS[index++];
    await sleep(delay);waitedMs+=delay;
  }};
}

// Only reads are repeated. The caller has already made at most one ref write.
// A sibling SHA is a real conflict; only the original H or a missing ref can
// be an as-yet-unpropagated observation of this particular publication.
async function confirmPublishedRef({github,repo,branch,expectedSha,previousSha=null,sleep=realSleep}){
  checkRepo(repo);
  if(!branches.has(branch)||!shaOK(expectedSha)||previousSha!==null&&!shaOK(previousSha))throw new Error('invalid-publication-confirmation');
  const repository=Object.freeze({owner:repo.owner,repo:repo.repo});
  const waits=budget(sleep);let attempts=0;
  for(;;){
    attempts++;
    let response;
    try{response=await github.rest.git.getRef({...repository,ref:`heads/${branch}`,headers:{'cache-control':'no-cache'}});}
    catch(error){
      // Do not retry authorization, throttling (including Retry-After), other
      // HTTP failures, or ambiguous network errors within this small budget.
      if(error.status!==404)throw error;
      await waits.pause(failure('published-ref-unavailable',{attempts,waitedMs:waits.waitedMs,status:404}));
      continue;
    }
    const actual=response?.data?.object?.sha;
    if(!shaOK(actual))throw failure('published-ref-invalid',{attempts,waitedMs:waits.waitedMs});
    if(actual===expectedSha)return{sha:expectedSha,attempts,waitedMs:waits.waitedMs};
    const mismatch=failure('published-ref-mismatch',{attempts,waitedMs:waits.waitedMs,expectedSha,actualSha:actual});
    if(actual!==previousSha)throw mismatch;
    await waits.pause(mismatch);
  }
}

function isTreeNotReady(error){
  if(error?.status!==422)return false;
  const message=error.response?.data?.message??error.message;
  return typeof message==='string'&&/^Tree SHA does not exist(?: - https:\/\/docs\.github\.com\/rest\/git\/commits#create-a-commit)?$/.test(message);
}
function checkTree(data,treeSha,expectedEntry){
  if(data?.sha!==treeSha||data.truncated!==false||!Array.isArray(data.tree)||data.tree.length>10000)throw new Error('publication-tree-proof-invalid');
  const matches=data.tree.filter(row=>row?.path===expectedEntry.path);
  if(matches.length!==1||matches[0].mode!=='100644'||matches[0].type!=='blob'||matches[0].sha!==expectedEntry.sha)throw new Error('publication-tree-entry-mismatch');
}

// The only repeated mutation is the exact rejected createCommit request below.
// Ref updates/creation are outside this helper and are never retried here.
async function createCommitAfterTreeCheck({github,repo,branch,params,expectedEntry,assertBaselineHead,sleep=realSleep}){
  checkRepo(repo);
  if(branch!=='codex/catimba-live-feed'||!params||params.owner!==repo.owner||params.repo!==repo.repo||!shaOK(params.tree)||!Array.isArray(params.parents)||params.parents.length!==1||!shaOK(params.parents[0])||typeof params.message!=='string'||params.message.length<1||params.message.length>250||!expectedEntry||expectedEntry.path!=='catimba-live-data.json'||expectedEntry.mode!=='100644'||expectedEntry.type!=='blob'||!shaOK(expectedEntry.sha)||typeof assertBaselineHead!=='function')throw new Error('invalid-tree-commit-confirmation');
  const repository=Object.freeze({owner:repo.owner,repo:repo.repo});
  const request=Object.freeze({...repository,message:params.message,tree:params.tree,parents:Object.freeze([...params.parents])});
  const entry=Object.freeze({path:expectedEntry.path,mode:expectedEntry.mode,type:expectedEntry.type,sha:expectedEntry.sha});
  const waits=budget(sleep);let attempts=0;
  for(;;){
    attempts++;
    try{return await github.rest.git.createCommit({...request,parents:[...request.parents]});}
    catch(error){
      if(!isTreeNotReady(error)||attempts>=MAX_TREE_COMMIT_ATTEMPTS)throw error;
      await waits.pause(error);
      await assertBaselineHead();
      for(;;){
        let tree;
        try{tree=await github.rest.git.getTree({...repository,tree_sha:request.tree,headers:{'cache-control':'no-cache'}});}
        catch(readError){
          if(readError.status!==404)throw readError;
          await waits.pause(readError);await assertBaselineHead();continue;
        }
        checkTree(tree?.data,request.tree,entry);break;
      }
      await assertBaselineHead();
    }
  }
}

module.exports={READ_BACKOFF_MS,MAX_TREE_COMMIT_ATTEMPTS,confirmPublishedRef,createCommitAfterTreeCheck};
