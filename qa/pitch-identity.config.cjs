'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR||!process.env.CUX_ARTIFACTS_DIR)throw Error('Explicit source and artifacts are required.');
const root=path.resolve(process.env.CATIMBA_SOURCE_DIR),artifacts=path.resolve(process.env.CUX_ARTIFACTS_DIR);
require(path.join(root,'qa/remote-only.cjs'))();
const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({
 testDir:__dirname,testMatch:'pitch-identity.spec.cjs',workers:1,fullyParallel:false,retries:0,
 timeout:150000,globalTimeout:22*60*1000,expect:{timeout:12000},outputDir:path.join(artifacts,'test-results'),
 reporter:[['list'],['json',{outputFile:path.join(artifacts,'results.json')}],['html',{outputFolder:path.join(artifacts,'html'),open:'never'}],[path.join(root,'qa/evidence-reporter.cjs'),{outputDir:artifacts}]],
 metadata:{runtimeRef:process.env.CUX_RUNTIME_REF,sourceRef:process.env.CUX_SOURCE_REF,scope:'Club identity delta in actual portal/app/panel/renderer; published catalogue and seed structure, synthetic reporting, crests and guest service. No real Google/Firebase/CounterAPI or pick writes.'},
 use:{baseURL:'http://127.0.0.1:8765/',headless:true,viewport:{width:390,height:844},deviceScaleFactor:1,locale:'pt-BR',timezoneId:'Europe/Lisbon',serviceWorkers:'block',actionTimeout:15000,navigationTimeout:20000,screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}})),
 webServer:{command:`node "${path.join(root,'qa/preview-server.cjs')}"`,url:'http://127.0.0.1:8765/',reuseExistingServer:false,timeout:20000}
});
