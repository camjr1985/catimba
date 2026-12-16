'use strict';
const REPO='camjr1985/catimba',MIN=60000;
const TARGETS=Object.freeze({
 'news.yml':{minutes:20},'jornal-expresso.yml':{minutes:5},
 'football.yml':{minutes:20},'lineups.yml':{minutes:20},'audience.yml':{minutes:180}
});
const EVENTS=new Set(['push','schedule','workflow_dispatch']),ACTIVE=new Set(['queued','in_progress','requested','waiting','pending']);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
function fail(code){throw Error(code);}
function allowed(context,workflow){return Object.hasOwn(TARGETS,workflow)&&context?.repo?.owner==='camjr1985'&&context?.repo?.repo==='catimba'&&context.ref==='refs/heads/main'&&context.payload?.repository?.full_name===REPO&&context.payload.repository.private===false&&sha(context.sha)&&EVENTS.has(context.eventName);}
async function runs(github,repo,workflow){const {data}=await github.rest.actions.listWorkflowRuns({...repo,workflow_id:workflow,branch:'main',per_page:20});if(!Array.isArray(data.workflow_runs))fail('invalid-runs');return data.workflow_runs.filter(r=>Number.isSafeInteger(r.id)&&r.id>0&&r.head_branch==='main'&&r.head_repository?.full_name===REPO&&EVENTS.has(r.event));}
async function inspect({github,context,workflow,now=Date.now()}){
 if(!allowed(context,workflow)||!Number.isFinite(now))fail('untrusted-recovery-context');const repo=context.repo;
 const {data:definition}=await github.rest.actions.getWorkflow({...repo,workflow_id:workflow});if(definition.path!=='.github/workflows/'+workflow||definition.state!=='active')fail('workflow-unavailable');
 const main=(await github.rest.git.getRef({...repo,ref:'heads/main'})).data.object?.sha;if(!sha(main))fail('invalid-main');if(main!==context.sha)return{due:false,reason:'superseded-main',workflow};
 const before=await runs(github,repo,workflow);let last=null;
 for(const run of before){
  if(last&&run.status==='completed'&&Date.parse(run.updated_at)<=last.at)continue;
  const {data}=await github.rest.actions.listJobsForWorkflowRun({...repo,run_id:run.id,per_page:100});if(!Array.isArray(data.jobs))fail('invalid-jobs');const source=data.jobs.filter(j=>j.name==='update');
  if(source.length>1)fail('ambiguous-source-job');
  if(source.some(j=>ACTIVE.has(j.status))||!data.jobs.length&&ACTIVE.has(run.status))return{due:false,reason:'collector-active',workflow,runId:run.id};
  // football.yml also runs live-only jobs. A skipped table collector is not a
  // successful table update, even if the workflow finished green.
  const checked=source.find(j=>j.status==='completed'&&j.conclusion==='success');if(!checked)continue;
  const at=Date.parse(checked.completed_at);if(!Number.isFinite(at)||at>now+5*MIN)fail('invalid-check-clock');if(last===null||at>last.at)last={at,runId:run.id,jobId:checked.id};
  if(now-at<TARGETS[workflow].minutes*MIN)return{due:false,reason:'collector-fresh',workflow,runId:run.id,checkedAt:new Date(at).toISOString()};
 }
 return{due:true,reason:last?'collector-stale':'no-successful-collector',workflow,checkedAt:last?new Date(last.at).toISOString():null,knownIds:before.map(r=>r.id),requestedHead:context.sha,thresholdMinutes:TARGETS[workflow].minutes};
}
async function recover(options){
 const plan=await inspect(options);if(!plan.due)return plan;const {github,context}=options;
 const head=(await github.rest.git.getRef({...context.repo,ref:'heads/main'})).data.object?.sha;if(head!==context.sha)return{due:false,reason:'superseded-main',workflow:plan.workflow};
 const requestedAt=options.now??Date.now();await github.rest.actions.createWorkflowDispatch({...context.repo,workflow_id:plan.workflow,ref:'main',...(plan.workflow==='football.yml'?{inputs:{live_only:'false'}}:{})});
 return{...plan,requested:true,requestedAt};
}
async function waitForRecovery({github,context,plan,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),maxWaitMs=13*MIN}){
 if(!plan?.requested||!allowed(context,plan.workflow)||!Number.isFinite(plan.requestedAt)||!Array.isArray(plan.knownIds)||!Number.isFinite(maxWaitMs)||maxWaitMs<=0||maxWaitMs>13*MIN)fail('invalid-recovery-wait');
 const deadline=now()+maxWaitMs;let selected=null;
 while(now()<deadline){
  const list=await runs(github,context.repo,plan.workflow);
  if(!selected){const candidates=list.filter(r=>!plan.knownIds.includes(r.id)&&r.event==='workflow_dispatch'&&r.head_sha===plan.requestedHead&&Date.parse(r.created_at)>=plan.requestedAt-5000);if(candidates.length>1)return{confirmed:false,reason:'ambiguous-recovery-run'};selected=candidates[0]||null;}
  else selected=list.find(r=>r.id===selected.id)||selected;
  if(selected?.status==='completed'){
   const {data}=await github.rest.actions.listJobsForWorkflowRun({...context.repo,run_id:selected.id,per_page:100});if(!Array.isArray(data.jobs))fail('invalid-jobs');
   const source=data.jobs.filter(j=>j.name==='update');return{confirmed:source.length===1&&source[0].conclusion==='success',runId:selected.id,url:selected.html_url,conclusion:selected.conclusion,collectorConclusion:source[0]?.conclusion||null};
  }
  await sleep(Math.min(30000,Math.max(0,deadline-now())));
 }
 return{confirmed:false,reason:'verification-timeout',runId:selected?.id||null,url:selected?.html_url||null};
}
module.exports={TARGETS,allowed,inspect,recover,waitForRecovery};
