'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit isolated source is required');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {defineConfig}=require('@playwright/test');
if(!process.env.CUX_ARTIFACTS_DIR||!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit isolated source and artifacts are required');
module.exports=defineConfig({
 testDir:__dirname,testMatch:'auth-probe.spec.cjs',workers:1,retries:0,fullyParallel:false,timeout:60000,globalTimeout:600000,
 outputDir:path.join(process.env.CUX_ARTIFACTS_DIR,'test-results'),
 reporter:[['list'],['json',{outputFile:path.join(process.env.CUX_ARTIFACTS_DIR,'results.json')}]],
 use:{headless:true,viewport:{width:390,height:844},locale:'pt-BR',timezoneId:'Europe/Lisbon',serviceWorkers:'block',screenshot:'only-on-failure',trace:'retain-on-failure'},
 projects:['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}}))
});
