'use strict';
// No unofficial SofaScore endpoints, credentials, or widget. Explicitly records the unmet access gate.
const fs=require('node:fs');
const {compareMatch}=require('./match-validation.cjs');
const report={version:1,primary:'ESPN',secondary:'SofaScore',...compareMatch(null,null,{authorized:false}),networkRequests:0,widget:false};
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
