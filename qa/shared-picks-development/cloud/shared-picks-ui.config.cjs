'use strict';
require('../../remote-only.cjs')();
const path=require('node:path');
const {defineConfig}=require('@playwright/test');
const artifacts=process.env.CUX_ARTIFACTS_DIR;
if(!artifacts||!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit isolated source and artifacts are required');
module.exports=defineConfig({
 testDir:path.resolve(__dirname,'../..'),testMatch:/(?:\.browser\.spec\.cjs|history-shortcuts\.spec\.cjs)$/,
 outputDir:path.join(artifacts,'test-results'),reporter:[['list'],['json',{outputFile:path.join(artifacts,'results.json')}],['html',{outputFolder:path.join(artifacts,'html'),open:'never'}]],
 workers:1,retries:0,fullyParallel:false,timeout:60000,globalTimeout:15*60*1000,expect:{timeout:10000},
 use:{baseURL:'http://127.0.0.1:8765',headless:true,viewport:{width:390,height:844},locale:'pt-BR',timezoneId:'Europe/Lisbon',screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}})),
 webServer:{command:`node "${path.resolve(__dirname,'../../preview-server.cjs')}"`,url:'http://127.0.0.1:8765/',timeout:20000,reuseExistingServer:false}
});
