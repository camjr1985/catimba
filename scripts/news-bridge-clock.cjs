'use strict';

const fs=require('node:fs');
const PAUSE_MS=1200000;
const ALLOWED_CYCLES=Object.freeze([2,3,6]);
const UTC=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
function invalid(code){const error=new Error(code);error.code=code;return error;}
function parseCycles(value){
  if((typeof value!=='string'&&typeof value!=='number')||!ALLOWED_CYCLES.includes(Number(value))||String(Number(value))!==String(value))throw invalid('invalid-cycles');
  return Number(value);
}
function timestamp(value){
  if(!Number.isSafeInteger(value))throw invalid('invalid-clock');
  let iso;try{iso=new Date(value).toISOString();}catch{throw invalid('invalid-clock');}
  if(!UTC.test(iso))throw invalid('invalid-clock');return value;
}
function parseAnchor(value){
  if(typeof value!=='string'||!UTC.test(value))throw invalid('invalid-anchor');
  const parsed=Date.parse(value);if(!Number.isSafeInteger(parsed)||new Date(parsed).toISOString()!==value)throw invalid('invalid-anchor');return parsed;
}
function parseSlot(value){
  if((typeof value!=='string'&&typeof value!=='number')||!Number.isInteger(Number(value))||Number(value)<1||Number(value)>5||String(Number(value))!==String(value))throw invalid('invalid-slot');
  return Number(value);
}
function plan({cycles=6,now=Date.now()}={}){
  return{run:true,anchor:new Date(timestamp(now)).toISOString(),cycles:parseCycles(cycles)};
}
function validatePlanContext(env){
  if(env?.GITHUB_REPOSITORY!=='camjr1985/catimba'||env?.GITHUB_REF!=='refs/heads/main'||env?.BRIDGE_REPO_PRIVATE!=='false')throw invalid('invalid-context');
  return true;
}
async function wait({cycles,anchor,slot,now=()=>Date.now(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
  cycles=parseCycles(cycles);slot=parseSlot(slot);const anchorAt=parseAnchor(anchor),startedAt=timestamp(now());
  if(slot>=cycles)throw invalid('invalid-slot');
  if(anchorAt>startedAt)throw invalid('invalid-anchor');
  // This job starts only after the previous call ended. Never recover old T0 slots.
  // The production delay is fixed; sleep injection exists only for isolated tests.
  await sleep(PAUSE_MS);
  return{run:true,anchor,cycles,slot,startedAt:new Date(startedAt).toISOString(),releasedAt:new Date(timestamp(now())).toISOString(),requestedWaitMs:PAUSE_MS};
}
function outputs(result){
  if(!result||typeof result.run!=='boolean')throw invalid('invalid-output');
  parseAnchor(result.anchor);const cycles=parseCycles(result.cycles);
  return'run='+String(result.run)+'\nanchor='+result.anchor+'\ncycles='+cycles+'\n';
}
function parseArgs(argv,env={}){
  if(!Array.isArray(argv)||!['plan','wait'].includes(argv[0]))throw invalid('invalid-mode');
  const mode=argv[0],args={};for(let n=1;n<argv.length;n+=2){
    const key=argv[n];if(!['--cycles','--anchor','--slot'].includes(key)||Object.hasOwn(args,key)||typeof argv[n+1]!=='string')throw invalid('invalid-arguments');
    args[key]=argv[n+1];
  }
  if(mode==='plan'&&(Object.hasOwn(args,'--anchor')||Object.hasOwn(args,'--slot')))throw invalid('invalid-arguments');
  const values={cycles:parseCycles(args['--cycles']??env.BRIDGE_CYCLES??(mode==='plan'?'6':undefined))};
  if(mode==='wait'){values.anchor=args['--anchor']??env.BRIDGE_ANCHOR;parseAnchor(values.anchor);values.slot=parseSlot(args['--slot']??env.BRIDGE_SLOT);}
  return{mode,values};
}
async function cli({argv=process.argv.slice(2),env=process.env,now=()=>Date.now(),sleep,write}={}){
  const parsed=parseArgs(argv,env);if(parsed.mode==='plan')validatePlanContext(env);let writer=write;
  if(writer!==undefined&&typeof writer!=='function')throw invalid('invalid-arguments');
  if(!writer){
    const file=env.GITHUB_OUTPUT;if(typeof file!=='string'||!file||/[\0\r\n]/.test(file))throw invalid('missing-github-output');
    writer=text=>fs.appendFileSync(file,text,{encoding:'utf8'});
  }
  const result=parsed.mode==='plan'?plan({...parsed.values,now:now()}):await wait({...parsed.values,now,...(sleep?{sleep}:{})});
  writer(outputs(result));return result;
}
module.exports=Object.freeze({PAUSE_MS,ALLOWED_CYCLES,parseCycles,parseAnchor,parseSlot,plan,validatePlanContext,wait,outputs,parseArgs,cli});
if(require.main===module)cli().then(result=>console.log(JSON.stringify(result))).catch(error=>{
  const code=typeof error?.code==='string'&&/^invalid-(?:cycles|clock|anchor|slot|output|mode|arguments|context)$|^missing-github-output$/.test(error.code)?error.code:'bridge-clock-error';
  console.error(code);process.exitCode=1;
});
