'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR||!process.env.CUX_ARTIFACTS_DIR)throw Error('Explicit source and artifacts required.');
const root=path.resolve(process.env.CATIMBA_SOURCE_DIR),artifacts=path.resolve(process.env.CUX_ARTIFACTS_DIR,'widget-real');
require(path.join(root,'qa/remote-only.cjs'))();
const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({
 testDir:__dirname,testMatch:'season-team-widget.spec.cjs',workers:1,fullyParallel:false,retries:0,
 timeout:90000,globalTimeout:3*60*1000,expect:{timeout:12000},outputDir:path.join(artifacts,'test-results'),
 reporter:[['list'],['json',{outputFile:path.join(artifacts,'results.json')}]],
 metadata:{runtimeRef:process.env.CUX_RUNTIME_REF,sourceRef:process.env.CUX_SOURCE_REF,scope:'One normal Chromium load of the official Sofascore iframe without routing, request interception, alternate identity, API extraction or challenge bypass. Availability is independent of synthetic UI coverage.'},
 use:{baseURL:'http://127.0.0.1:8765/',browserName:'chromium',headless:true,viewport:{width:1280,height:1000},deviceScaleFactor:1,locale:'pt-BR',timezoneId:'Europe/Lisbon',serviceWorkers:'block',actionTimeout:15000,navigationTimeout:25000,screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:[{name:'chromium-real-widget'}],
 webServer:{command:`node "${path.join(root,'qa/season-team-preview.cjs')}"`,url:'http://127.0.0.1:8765/_health',reuseExistingServer:false,timeout:20000}
});
