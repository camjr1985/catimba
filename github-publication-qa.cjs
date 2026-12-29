'use strict';
const {spawnSync}=require('node:child_process');
for(const script of ['scripts/test-github-publication.cjs','scripts/test-publish-catimba-live.cjs']){
 const result=spawnSync(process.execPath,[script],{cwd:__dirname,encoding:'utf8',timeout:30000});
 if(result.status!==0||result.error){process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||String(result.error||''));process.exit(1);}
}
console.log('OK bounded Git publication confirmation and live publisher regressions.');
