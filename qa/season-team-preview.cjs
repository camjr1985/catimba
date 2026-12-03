'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit source directory required.');
const root=fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
require(path.join(root,'qa/remote-only.cjs'))();
const officialWidget='https://widgets.sofascore.com/embed/unique-tournament/325/season/87678/topPlayers?numberOfTopPlayers=10&seasonPeriodType=overall&showCompetitionLogo=true&sortBy=rating&widgetTheme=light&widgetTitle=Top+players';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.woff2':'font/woff2'};
const server=http.createServer((request,response)=>{
 if(!['GET','HEAD'].includes(request.method)){response.writeHead(405);response.end();return;}
 let pathname;try{pathname=decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname);}catch{response.writeHead(400);response.end();return;}
 if(pathname==='/_health'){response.writeHead(200,{'content-type':'text/plain'});response.end('ready');return;}
 if(pathname==='/qa/season-team-widget-real.html'){
  const body='<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verificação do widget oficial · Brasileirão2026</title><style>body{margin:0;padding:16px;font:16px sans-serif;background:#fff;color:#111}h1{font-size:20px}iframe{display:block;width:100%;height:900px;border:1px solid #ccc;box-sizing:border-box}</style><h1>Brasileirão2026 · widget oficial Sofascore</h1><p>Probe de disponibilidade. Não é uma classificação copiada nem validação de notas.</p><iframe title="Melhores jogadores segundo o Sofascore · Brasileirão2026" src="'+officialWidget.replace(/&/g,'&amp;')+'"></iframe><p><a href="https://www.sofascore.com/pt/football/tournament/brazil/brasileirao-serie-a/325">Ver no Sofascore</a></p></html>';
  response.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});response.end(request.method==='HEAD'?'':body);return;
 }
 if(pathname==='/'||pathname==='')pathname='/selecao-campeonato.html';
 if(pathname.split('/').some(part=>part.startsWith('.')||part==='output')||pathname.includes('\\')){response.writeHead(403);response.end();return;}
 const file=path.resolve(root,'.'+pathname),ext=path.extname(file).toLowerCase();
 if(!file.startsWith(root+path.sep)||!mime[ext]){response.writeHead(403);response.end();return;}
 try{const real=fs.realpathSync(file);if(!real.startsWith(root+path.sep)||!fs.statSync(real).isFile())throw Error('outside');const body=fs.readFileSync(real);response.writeHead(200,{'content-type':mime[ext],'cache-control':'no-store'});response.end(request.method==='HEAD'?undefined:body);}catch{response.writeHead(404,{'content-type':'text/plain'});response.end('Not found');}
});
server.listen(8765,'127.0.0.1',()=>process.stdout.write('Isolated season-team source ready on127.0.0.1:8765\n'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
