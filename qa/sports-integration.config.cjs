'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR||!process.env.CUX_ARTIFACTS_DIR)throw Error('Explicit runtime and artifacts required');
const root=path.resolve(process.env.CATIMBA_SOURCE_DIR),artifacts=path.resolve(process.env.CUX_ARTIFACTS_DIR);
require(path.join(root,'qa/remote-only.cjs'))();
const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({testDir:__dirname,testMatch:'sports-integration.spec.cjs',workers:1,fullyParallel:false,retries:0,timeout:180000,globalTimeout:15*60*1000,expect:{timeout:12000},outputDir:path.join(artifacts,'test-results'),
 reporter:[['list'],['json',{outputFile:path.join(artifacts,'results.json')}],['html',{outputFolder:path.join(artifacts,'html'),open:'never'}],[path.join(root,'qa/evidence-reporter.cjs'),{outputDir:artifacts}]],
 metadata:{runtimeRef:process.env.CUX_RUNTIME_REF,sourceRef:process.env.CUX_SOURCE_REF,scope:'Three combined cases in the actual portal/app/router. Real captured ESPN fixtures and dates; synthetic guest service, news, crests and counters. No real Auth, private data or score writes.'},
 use:{baseURL:'http://127.0.0.1:8765/',headless:true,viewport:{width:390,height:900},deviceScaleFactor:1,locale:'pt-BR',timezoneId:'Europe/Lisbon',serviceWorkers:'block',actionTimeout:15000,navigationTimeout:20000,screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}})),
 webServer:{command:`node "${path.join(root,'qa/preview-server.cjs')}"`,url:'http://127.0.0.1:8765/',reuseExistingServer:false,timeout:20000}
});
