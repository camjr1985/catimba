'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit source directory required.');
const root=fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);require(path.join(root,'qa/remote-only.cjs'))();
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2'};
const server=http.createServer((request,response)=>{
 if(!['GET','HEAD'].includes(request.method)){response.writeHead(405);response.end();return;}
 let pathname;try{pathname=decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname);}catch{response.writeHead(400);response.end();return;}
 if(pathname==='/_health'){response.writeHead(200,{'content-type':'text/plain'});response.end('ready');return;}
 if(pathname==='/'||pathname==='')pathname='/index.html';
 if(pathname.split('/').some(part=>part.startsWith('.')||part==='output')||pathname.includes('\\')){response.writeHead(403);response.end();return;}
 const file=path.resolve(root,'.'+pathname),ext=path.extname(file).toLowerCase();
 if(!file.startsWith(root+path.sep)||!mime[ext]){response.writeHead(403);response.end();return;}
 try{const real=fs.realpathSync(file);if(!real.startsWith(root+path.sep)||!fs.statSync(real).isFile())throw Error('outside');const body=fs.readFileSync(real);response.writeHead(200,{'content-type':mime[ext],'cache-control':'no-store'});response.end(request.method==='HEAD'?undefined:body);}catch{response.writeHead(404,{'content-type':'text/plain'});response.end('Not found');}
});
server.listen(8765,'127.0.0.1',()=>process.stdout.write('Isolated audience and live source ready on127.0.0.1:8765\n'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
