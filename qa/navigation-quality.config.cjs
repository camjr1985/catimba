'use strict';
require('./remote-only.cjs')();
const path=require('node:path');
const {defineConfig}=require('@playwright/test');
if(!process.env.CUX_ARTIFACTS_DIR||!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit isolated source and artifacts are required.');
const artifacts=path.resolve(process.env.CUX_ARTIFACTS_DIR);
module.exports=defineConfig({
 testDir:__dirname,testMatch:/(?:responsividade|cux-regressions|performance|club-theme|standings-quality|borderos-quality|domain-backup|domain-metadata|history-shortcuts|navigation-quality|news-image-fit)\.spec\.cjs$/,workers:1,fullyParallel:false,retries:0,
 timeout:180000,globalTimeout:25*60*1000,expect:{timeout:12000},
 outputDir:path.join(artifacts,'test-results'),
 reporter:[['list'],['json',{outputFile:path.join(artifacts,'results.json')}],['html',{outputFolder:path.join(artifacts,'html'),open:'never'}],[path.join(__dirname,'evidence-reporter.cjs'),{outputDir:artifacts}]],
 metadata:{sourceRef:process.env.CUX_SOURCE_REF,runtimeRef:process.env.CUX_RUNTIME_REF,scope:'Complete existing nine-spec suite plus navigation and image regressions, eleven specs in each of Chromium/Firefox/WebKit; deterministic fixtures; no Google production login.'},
 use:{baseURL:'http://127.0.0.1:8765/',headless:true,viewport:{width:390,height:900},deviceScaleFactor:1,
  locale:'pt-BR',timezoneId:'Europe/Lisbon',serviceWorkers:'block',actionTimeout:15000,navigationTimeout:20000,
  screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}})),
 webServer:{command:`node "${path.join(__dirname,'preview-server.cjs')}"`,url:'http://127.0.0.1:8765/',reuseExistingServer:false,timeout:20000}
});
