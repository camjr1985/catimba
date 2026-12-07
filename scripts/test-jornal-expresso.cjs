'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const m = require('./update-jornal-expresso.cjs');
const CHANNEL_PAGE = `https://www.youtube.com/channel/${m.CHANNEL_ID}`;
const NOW = Date.parse('2026-12-03T18:00:00.000Z');
const video = {id:'LA5RKz6Tk0c',title:'Flamengo confirma: Boto e Jardim não ficam para 2027 | Jornal do Resenha',publishedAt:'2026-12-03T16:40:00.000Z'};
const newer = {id:'AbC123_-xYz',title:'Mercado e rodada | Jornal Expresso',publishedAt:'2026-12-03T17:00:00.000Z'};
const morning = {id:'53imTgdBpf4',title:'Flamengo 2027: o que muda com as saídas de Boto e Jardim',publishedAt:'2026-12-04T11:00:06.000Z'};
const TODAY = Date.parse('2026-12-04T11:40:00.000Z');
const snapshot = () => ({version:1,channelId:m.CHANNEL_ID,channelUrl:m.CHANNEL_URL,updatedAt:'2026-12-03T17:19:13.910Z',video:{...video,...m.videoUrls(video.id)}});
const escape = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function entry(v, overrides = {}) {
  const {channel = m.CHANNEL_ID,url = m.videoUrls(v.id).watchUrl} = overrides;
  return `<entry><id>yt:video:${v.id}</id><yt:videoId>${v.id}</yt:videoId><yt:channelId>${channel}</yt:channelId><title>${escape(v.title)}</title><link rel="alternate" href="${escape(url)}"/><author><name>Canal Resenha Esporte+</name><uri>${CHANNEL_PAGE}</uri></author><published>${v.publishedAt}</published><updated>2026-12-03T17:00:00+00:00</updated><media:group><media:description><![CDATA[Texto público com <entry> que não é um elemento.]]></media:description></media:group></entry>`;
}
function feed(rows = [video], {rootId = m.CHANNEL_ID.slice(2)} = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/"><id>yt:channel:${rootId}</id><yt:channelId>${rootId}</yt:channelId><title>Canal Resenha Esporte+</title><link rel="alternate" href="${CHANNEL_PAGE}"/><author><name>Canal Resenha Esporte+</name><uri>${CHANNEL_PAGE}</uri></author>${rows.map(v => typeof v === 'string' ? v : entry(v)).join('')}</feed>`;
}
function watch(v = video, extra = '') {
  return `<!doctype html><html><head><meta property="og:url" content="${escape(m.videoUrls(v.id).watchUrl)}"><meta property="og:title" content="${escape(v.title)}"><meta itemprop="datePublished" content="${v.publishedAt}"><meta itemprop="uploadDate" content="${v.publishedAt}">${extra}</head></html>`;
}
function oembed(v = video, extra = {}) {
  return {type:'video',provider_name:'YouTube',provider_url:'https://www.youtube.com/',author_url:m.CHANNEL_URL,title:v.title,html:`<iframe src="https://www.youtube.com/embed/${v.id}?feature=oembed"></iframe>`,...extra};
}
function fake({rows = [video],xml = feed(rows),watchBody,watchType = 'text/html; charset=utf-8',embedded,posterType = 'image/jpeg',posterStatus = 200,errorAt} = {}) {
  const calls = [];
  const fetcher = async (url,{method}) => {
    calls.push({url,method});
    if (errorAt && url.includes(errorAt)) throw new Error('injected secret: email@example.com TOKEN');
    if (url === m.FEED_URL) return {status:200,body:xml};
    const id = /[?&]v=([\w-]{11})$/.exec(url)?.[1] || /%3D([\w-]{11})&format/.exec(url)?.[1] || /\/vi\/([\w-]{11})\//.exec(url)?.[1];
    const v = rows.find(row => typeof row === 'object' && row.id === id) || video;
    if (method === 'HEAD') return {status:posterStatus,headers:{'content-type':posterType},body:''};
    if (url.includes('/oembed?')) return {status:200,body:JSON.stringify(embedded || oembed(v))};
    return {status:200,headers:{'content-type':watchType},body:watchBody ?? watch(v)};
  };
  return {fetcher,calls};
}
const tests = [];
function test(name,run) { tests.push({name,run}); }
function rejects(value,code) { assert.throws(value,error => error.code === code); }

test('snapshot exato com fonte e data reais',() => {
  const value = snapshot(); assert.equal(m.validateSnapshot(value,{now:NOW}),true);
  const seedPath = path.resolve(__dirname,'..','jornal-expresso-data.json');
  if (fs.existsSync(seedPath)) {const seed=m.jsonSnapshot(fs.readFileSync(seedPath));assert.equal(m.isJournalEntry({...seed.video,programme:seed.programme}),true);assert.equal(seed.channelId,value.channelId);}
});
test('schema fecha chaves extras, URLs e origem da imagem',() => {
  for (const edit of [v => {v.extra=true;},v => {v.video.extra=true;},v => {v.channelId='wrong';},v => {v.channelUrl='https://evil.example/';},v => {v.video.watchUrl += '&autoplay=1';},v => {v.video.thumbnailUrl='https://evil.example/a.jpg';}]) { const v=snapshot();edit(v);assert.throws(()=>m.validateSnapshot(v,{now:NOW})); }
});
test('timestamps rejeitam futuro, dia impossível e inversão',() => {
  for (const value of ['2026-02-31T12:00:00Z','2026-12-03','2026-12-03T24:00:00Z','2026-12-03T12:00:00+15:00']) rejects(()=>m.sourceDate(value),'invalid-date');
  assert.equal(m.sourceDate('2026-12-03T08:40:00-08:00'),video.publishedAt);
  for (const edit of [v=>{v.video.publishedAt='2026-12-03T18:01:00Z';},v=>{v.updatedAt='2026-12-03T16:39:59Z';},v=>{v.updatedAt='2026-12-03T18:05:01Z';},v=>{v.video.publishedAt='2026-12-03T08:40:00-08:00';}]) {const v=snapshot();edit(v);assert.throws(()=>m.validateSnapshot(v,{now:NOW}));}
});
test('só os dois nomes editoriais e nunca cortes/shorts',() => {
  assert.equal(m.isJournalTitle(video.title),true); assert.equal(m.isJournalTitle('JORNAL EXPRESSO: rodada'),true);
  for (const title of ['Resenha esportiva','Final da Libertadores ao vivo','Cortes do Jornal do Resenha','Jornal Expresso #shorts','Short: Jornal Expresso']) assert.equal(m.isJournalTitle(title),false);
});
test('Atom oficial aceita raiz legada somente do canal correto',() => {
  assert.deepEqual(m.parseFeed(feed()),[video]); assert.deepEqual(m.parseFeed(feed([video],{rootId:m.CHANNEL_ID})),[video]);
  rejects(()=>m.parseFeed(feed([video],{rootId:'UC_WRONGCHANNEL'})),'wrong-channel');
});
test('shorts reais são excluídos mesmo com título de jornal',() => {
  assert.deepEqual(m.parseFeed(feed([entry(newer,{url:`https://www.youtube.com/shorts/${newer.id}`}),video])),[video]);
});
test('Atom recusa canal, autor ou vídeo divergentes',() => {
  for (const xml of [feed([entry(video,{channel:'UCwrong'})]),feed().replace(`<uri>${CHANNEL_PAGE}</uri></author><published>`,`<uri>https://www.youtube.com/channel/UCwrong</uri></author><published>`),feed([entry(video,{url:'https://evil.example/watch?v='+video.id})]),feed().replace('<id>yt:video:','<id>yt:video:WRONG'),feed([video,video])]) assert.throws(()=>m.parseFeed(xml));
});
test('XML fecha DTD, entidade externa, namespace e estrutura',() => {
  for (const xml of ['<!DOCTYPE x>'+feed(),feed().replace('</feed>',''),feed().replace('http://www.w3.org/2005/Atom','https://evil.example'),feed().replace('Canal Resenha Esporte+','&xx;'),feed().replace('<title>Canal','<title x="1" x="2">Canal'),feed().replace('</title>','</wrong>')]) assert.throws(()=>m.parseFeed(xml));
  assert.throws(()=>m.parseFeed(' '.repeat(1000001)));
});
test('entidades XML e CDATA não criam falsos elementos',() => {
  const v={...video,title:'Jornal Expresso: Boto & Jardim'}; assert.deepEqual(m.parseFeed(feed([v])),[v]);
  const numeric=feed([v]).replace('Boto &amp; Jardim','Boto &#38; Jardim'); assert.equal(m.parseFeed(numeric)[0].title,v.title);
});
test('metadados públicos reconhecem publicação e offset reais',() => {
  const html=watch().replaceAll(video.publishedAt,'2026-12-03T08:40:00-08:00'); assert.equal(m.verifyWatch(html,video,NOW),true);
});
test('watch exige identidade e data integral compatíveis',() => {
  for (const html of [watch().replace(video.id,'WRONG123456'),watch().replace(escape(video.title),'Outro jornal'),watch().replaceAll(video.publishedAt,'2026-12-02T16:40:00Z'),watch().replaceAll(video.publishedAt,'2026-12-03'),watch().replace(/<meta itemprop="(?:datePublished|uploadDate)"[^>]+>/g,'')]) assert.throws(()=>m.verifyWatch(html,video,NOW));
});
test('upcoming por startDate e BroadcastEvent é recusado',() => {
  for (const extra of ['<meta itemprop="startDate" content="2026-12-03T19:00:00Z">','<meta itemprop="isLiveBroadcast" content="true">','<script type="application/ld+json">{"@type":"VideoObject","publication":{"@type":"BroadcastEvent","isLiveBroadcast":true,"startDate":"2026-12-03T19:00:00Z"}}</script>','<script type="application/ld+json">{"@type":"BroadcastEvent","eventStatus":"https://schema.org/EventScheduled"}</script>']) rejects(()=>m.verifyWatch(watch(video,extra),video,NOW),'upcoming-video');
});
test('live com início passado é elegível, JSON-LD corrompido não',() => {
  assert.equal(m.verifyWatch(watch(video,'<meta itemprop="isLiveBroadcast" content="true"><meta itemprop="startDate" content="2026-12-03T16:40:00Z">'),video,NOW),true);
  rejects(()=>m.verifyWatch(watch(video,'<script type="application/ld+json">INVALID</script>'),video,NOW),'invalid-watch-jsonld');
});
test('scripts comuns não forjam tags meta',() => {
  assert.equal(m.verifyWatch(watch(video,'<script>const text = \'<meta itemprop="startDate" content="2030-01-01T00:00:00Z">\';</script>'),video,NOW),true);
});
test('oEmbed valida título, canal e iframe oficial sem executar',() => {
  assert.equal(m.verifyOembed(oembed(),video),true);
  assert.equal(m.verifyOembed(oembed(video,{author_url:CHANNEL_PAGE}),video),true);
  for (const change of [{author_url:'https://www.youtube.com/@other'},{author_url:m.CHANNEL_URL+'?x=1'},{title:'Jornal de outro canal'},{type:'link'},{provider_name:'Other'},{html:'<iframe src="https://evil.example/embed/'+video.id+'"></iframe>'},{html:'<iframe src="https://www.youtube.com/embed/OTHER123456"></iframe>'}]) assert.throws(()=>m.verifyOembed(oembed(video,change),video));
});
test('coleta realista mantém edição e updatedAt idênticos',async() => {
  const previous=snapshot(),f=fake(); const result=await m.collect({previous,fetcher:f.fetcher,now:NOW});
  assert.equal(result.changed,false);assert.equal(result.reason,'unchanged');assert.equal(result.snapshot,previous);assert.equal(f.calls.length,4);assert.deepEqual(f.calls.map(x=>x.method),['GET','GET','GET','HEAD']);
});
test('nova edição verificada troca somente metadados tipados',async() => {
  const f=fake({rows:[newer,video]});const result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});
  assert.equal(result.changed,true);assert.equal(result.snapshot.video.id,newer.id);assert.equal(result.snapshot.updatedAt,new Date(NOW).toISOString());assert.equal(m.validateSnapshot(result.snapshot,{now:NOW}),true);
});
test('ordem é publicação e não ordem no XML',async() => {
  const f=fake({rows:[video,newer]});const result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});assert.equal(result.snapshot.video.id,newer.id);
});
test('notícia, corte ou live alheia mais nova não substitui jornal',async() => {
  const others=[{...newer,title:'Final do campeonato ao vivo'},{...newer,id:'ZbC123_-xYz',title:'Cortes | Jornal do Resenha'}];
  const f=fake({rows:[...others,video]});const result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});assert.equal(result.reason,'unchanged');assert.equal(result.eligible,1);
});
test('publicação futura é ignorada sem consultar watch',async() => {
  const future={...newer,publishedAt:'2026-12-03T19:00:00.000Z'},f=fake({rows:[future,video]});const result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});assert.equal(result.reason,'unchanged');assert.equal(f.calls.some(x=>x.url.includes(newer.id)),false);
});
test('sem jornal mantém última cópia',async() => {
  const f=fake({rows:[{...newer,title:'Outro programa'}]});const previous=snapshot(),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.reason,'no-journal');assert.equal(result.snapshot,previous);assert.equal(f.calls.length,1);
});
test('nunca rebaixa edição ou desambigua empate por id',async() => {
  const previous=snapshot();
  const older={...newer,publishedAt:'2026-12-02T16:40:00.000Z'},f=fake({rows:[older]});assert.equal((await m.collect({previous,fetcher:f.fetcher,now:NOW})).reason,'older-edition');
  const tie={...newer,publishedAt:video.publishedAt},t=fake({rows:[tie,video]});assert.equal((await m.collect({previous,fetcher:t.fetcher,now:NOW})).reason,'ambiguous-edition');assert.equal(t.calls.length,1);
});
test('data alterada do mesmo vídeo não é aceita',async() => {
  const changed={...video,publishedAt:newer.publishedAt},f=fake({rows:[changed]});assert.equal((await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW})).reason,'publication-date-changed');
});
test('falha de fonte mantém referência sem expor erro sensível',async() => {
  const previous=snapshot(),f=fake({errorAt:'/feeds/'}),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.snapshot,previous);assert.equal(result.reason,'source-unavailable');assert.equal(JSON.stringify(result).includes('email@example.com'),false);
});
test('oEmbed recusado, thumbnail ausente e metadata ruim mantêm edição',async() => {
  for(const options of [{rows:[newer],embedded:oembed(newer,{author_url:'https://evil.example'})},{rows:[newer],posterStatus:404},{rows:[newer],posterType:'text/html'},{rows:[newer],watchBody:watch(video)}]) {const previous=snapshot(),f=fake(options),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,false);assert.equal(result.snapshot,previous);}
});
test('upcoming não provoca rebaixamento para candidato antigo',async() => {
  const f=fake({rows:[newer,video],watchBody:watch(newer,'<meta itemprop="startDate" content="2026-12-03T19:00:00Z">')}),previous=snapshot(); const result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.reason,'upcoming-video');assert.equal(result.snapshot,previous);assert.equal(f.calls.length,2);
});
test('snapshot inválido interrompe antes de qualquer rede',async() => {
  const f=fake(),bad=snapshot();bad.video.id='bad';await assert.rejects(m.collect({previous:bad,fetcher:f.fetcher,now:NOW}));assert.equal(f.calls.length,0);
});
test('semente ausente só pode nascer de fontes verificadas',async() => {
  const f=fake(),result=await m.collect({previous:null,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,true);assert.equal(result.snapshot.video.id,video.id);
  await assert.rejects(m.collect({previous:null,fetcher:fake({errorAt:'/feeds/'}).fetcher,now:NOW}));
});
test('nenhum request para host externo ou API interna',async() => {
  const f=fake();await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});
  assert.deepEqual(f.calls.map(x=>x.url),[m.FEED_URL,m.videoUrls(video.id).watchUrl,m.oembedUrl(video.id),m.videoUrls(video.id).thumbnailUrl]);
  rejects(()=>m.fetchOfficial('https://evil.example/',{method:'GET'}),'source-url-not-allowed');
});
test('limite JSON e decodificação UTF8 estrita',() => {
  assert.throws(()=>m.jsonSnapshot(Buffer.alloc(16001),{now:NOW}));assert.throws(()=>m.jsonSnapshot(Buffer.from([0xff,0xff]),{now:NOW}));
  assert.throws(()=>m.jsonSnapshot(Buffer.from(JSON.stringify({...snapshot(),unexpected:true})),{now:NOW}));
});

const publicShell = extra => `<!doctype html><html><head><title> - YouTube</title><meta name="viewport" content="width=device-width">${extra || ''}</head><body><main id="content"></main></body></html>`;
test('shell público oficial é reconhecido explicitamente sem inventar data',() => {
  assert.equal(m.verifyWatch(publicShell(),newer,NOW),'public-shell');
  assert.equal(m.verifyWatch(publicShell().replace(' - YouTube','YouTube'),newer,NOW),'public-shell');
  const description='Enjoy the videos and music you love, upload original content, and share it all with friends, family, and the world on YouTube.';
  const exactPlatform=`<meta name="title" content=""><meta name="description" content="${description}">`;
  assert.equal(m.verifyWatch(publicShell(exactPlatform),newer,NOW),'public-shell');
  for(const changed of [exactPlatform.replace('videos','films'),exactPlatform.replace('name="title" content=""','name="title" content="Wrong video"'),exactPlatform.replace('name="description"','itemprop="description"'),exactPlatform.replace('name="title"','property="title"'),exactPlatform.replace('name="title" content=""','name="title"'),exactPlatform + '<meta name="description" content="Different video">']) assert.throws(()=>m.verifyWatch(publicShell(changed),newer,NOW));
});
test('shell sem SEO só atualiza após Atom, oEmbed do canal e HEAD válidos',async() => {
  const platform='<meta name="title" content=""><meta name="description" content="Enjoy the videos and music you love, upload original content, and share it all with friends, family, and the world on YouTube.">';
  const f=fake({rows:[newer],watchBody:publicShell(platform)}),result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});
  assert.equal(result.changed,true);assert.equal(result.watchMode,'public-shell');assert.equal(result.snapshot.video.publishedAt,newer.publishedAt);assert.equal(result.snapshot.video.id,newer.id);assert.equal(f.calls.length,4);assert.deepEqual(f.calls.map(x=>x.method),['GET','GET','GET','HEAD']);
});
test('shell repetido mantém a mesma edição e updatedAt',async() => {
  const previous=snapshot(),f=fake({watchBody:publicShell()}),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,false);assert.equal(result.reason,'unchanged');assert.equal(result.watchMode,'public-shell');assert.equal(result.snapshot,previous);
});
test('shell não dispensa oEmbed, identidade, embed ou fotografia',async() => {
  for(const options of [{embedded:oembed(newer,{author_url:'https://www.youtube.com/@other'})},{embedded:oembed(newer,{title:'Outro Jornal Expresso'})},{embedded:oembed(newer,{html:'<iframe src="https://evil.example/"></iframe>'})},{posterStatus:404},{posterType:'text/html'}]) {
    const previous=snapshot(),f=fake({rows:[newer],watchBody:publicShell(),...options}),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,false);assert.equal(result.snapshot,previous);
  }
});
test('shell exige resposta de documento HTML',async() => {
  const previous=snapshot(),f=fake({rows:[newer],watchBody:publicShell(),watchType:'application/json'}),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,false);assert.equal(result.reason,'invalid-watch-meta');assert.equal(result.snapshot,previous);
});
test('SEO parcial jamais cai no reconhecimento de shell',() => {
  for(const extra of [`<meta property="og:url" content="${m.videoUrls(newer.id).watchUrl}">`,'<meta property="og:type" content="video.other">',`<meta itemprop="datePublished" content="${newer.publishedAt}">`,'<meta itemprop="startDate" content="2026-12-03T19:00:00Z">','<meta itemprop="endDate" content="2026-12-03T19:00:00Z">','<meta name="twitter:title" content="Wrong video">','<meta property="twitter:description" content="Wrong video">','<meta itemprop="name" content="Wrong video">','<meta itemprop="videoId" content="WRONG123456">','<meta itemprop="isFamilyFriendly" content="true">','<meta name="title" content="Wrong video">','<meta name="description" content="Wrong video">','<meta name="identifier" content="Wrong video">']) assert.throws(()=>m.verifyWatch(publicShell(extra),newer,NOW));
});
test('JSON-LD presente ou malformado nunca é ignorado como shell',() => {
  for(const extra of ['<script type="application/ld+json">{}</script>','<script type="application/ld+json">INVALID</script>','<script type="application/ld+json">{"@type":"BroadcastEvent","isLiveBroadcast":true,"startDate":"2026-12-03T19:00:00Z"}</script>']) assert.throws(()=>m.verifyWatch(publicShell(extra),newer,NOW));
});
test('metadados existentes seguem rígidos mesmo com título genérico de página',() => {
  for(const extra of [watch(video),watch(newer).replaceAll(newer.publishedAt,video.publishedAt),watch(newer,'<meta itemprop="startDate" content="2026-12-03T19:00:00Z">')]) assert.throws(()=>m.verifyWatch(publicShell(extra),newer,NOW));
});
test('página genérica de outra origem editorial não se torna shell YouTube',() => {
  for(const title of ['Login - YouTube','Before you continue to YouTube','Video unavailable','Error','Outra página','YouTube | Login']) assert.throws(()=>m.verifyWatch(publicShell().replace(' - YouTube',title),newer,NOW));
  assert.throws(()=>m.verifyWatch(publicShell('<title>YouTube</title>'),newer,NOW));
});
test('consent, login e desafio não são aceitos como shell público',() => {
  for(const extra of ['<form action="https://accounts.google.com/ServiceLogin"></form>','<form action="https://consent.google.com/save"></form>','<form action="/signin"></form>','<form action="/sorry/index"></form>','<p>Before you continue to YouTube</p>','<p>Sign in to confirm you’re not a bot</p>','<p>Our systems have detected unusual traffic</p>','<p>Confirme que você não é um robô</p>','<div class="g-recaptcha"></div>']) rejects(()=>m.verifyWatch(publicShell(extra),newer,NOW),'watch-interstitial');
});
test('canonical disponível no shell deve corresponder ao mesmo vídeo',() => {
  assert.equal(m.verifyWatch(publicShell(`<link rel="canonical" href="${m.videoUrls(newer.id).watchUrl}">`),newer,NOW),'public-shell');
  assert.equal(m.verifyWatch(publicShell('<link rel="canonical" href="undefined">'),newer,NOW),'public-shell');
  for(const extra of [`<link rel="canonical" href="${m.videoUrls(video.id).watchUrl}">`,`<link rel="canonical" href="https://evil.example/">`,`<link rel="canonical" href="${m.videoUrls(newer.id).watchUrl}"><link rel="canonical" href="${m.videoUrls(newer.id).watchUrl}">`,'<link rel="canonical" href="undefinedx">','<link rel="canonical" href="Undefined">','<link rel="canonical" href="null">','<link rel="canonical" href=" undefined ">','<link rel="canonical" href="">','<link rel="canonical">','<link rel="canonical" href="undefined"><link rel="canonical" href="undefined">']) rejects(()=>m.verifyWatch(publicShell(extra),newer,NOW),'watch-identity-mismatch');
  rejects(()=>m.verifyWatch(publicShell(watch(video)+'<link rel="canonical" href="undefined">'),newer,NOW),'watch-identity-mismatch');
});
test('publicação futura continua recusada antes de qualquer shell ou oEmbed',async() => {
  const future={...newer,publishedAt:'2026-12-03T19:00:00.000Z'},previous=snapshot(),f=fake({rows:[future],watchBody:publicShell()}),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,false);assert.equal(result.reason,'no-journal');assert.equal(result.snapshot,previous);assert.equal(f.calls.length,1);
});
test('falha real de metadados preserva cópia e não finge verificação completa',async() => {
  const previous=snapshot(),f=fake({rows:[newer],watchBody:'<html><title>Before you continue to YouTube</title></html>'}),result=await m.collect({previous,fetcher:f.fetcher,now:NOW});assert.equal(result.changed,false);assert.equal(result.reason,'invalid-watch-meta');assert.equal(result.watchMode,'not-checked');assert.equal(result.snapshot,previous);
});
test('caminho com SEO completo distingue verificação de metadados do shell',async() => {
  const f=fake(),result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:NOW});assert.equal(result.reason,'unchanged');assert.equal(result.watchMode,'metadata');
});

test('edição da manhã verificada é aceita só pela tupla integral, sem abrir títulos gerais',() => {
  assert.equal(m.isJournalTitle(morning.title),false);assert.equal(m.isJournalEntry(morning),true);
  for(const changed of [{...morning,id:newer.id},{...morning,title:morning.title+'!'},{...morning,title:morning.title.toUpperCase()},{...morning,publishedAt:'2026-12-04T11:00:07.000Z'}]) assert.equal(m.isJournalEntry(changed),false);
  for(const title of ['Jornal da Manhã','Outro programa de manhã',morning.title+' | Corte',morning.title+' #shorts']) assert.equal(m.isJournalEntry({...morning,title}),false);
});

test('snapshot da manhã mantém data original e canal fixo',() => {
  const value={version:1,channelId:m.CHANNEL_ID,channelUrl:m.CHANNEL_URL,updatedAt:new Date(TODAY).toISOString(),video:{...morning,...m.videoUrls(morning.id)}};
  assert.equal(m.validateSnapshot(value,{now:TODAY}),true);assert.equal(value.video.publishedAt,morning.publishedAt);
  for(const edit of [v=>{v.channelId='UCwrong';},v=>{v.channelUrl='https://www.youtube.com/@other';},v=>{v.video.publishedAt='2026-12-04T11:00:07.000Z';},v=>{v.video.title+='!';}]){const changed=JSON.parse(JSON.stringify(value));edit(changed);assert.throws(()=>m.validateSnapshot(changed,{now:TODAY}));}
  assert.throws(()=>m.validateSnapshot(value,{now:Date.parse(morning.publishedAt)-1}));
});

test('Atom e oEmbed oficiais promovem a manhã com quatro verificações e sem renomear edição',async() => {
  const f=fake({rows:[morning,video]}),result=await m.collect({previous:snapshot(),fetcher:f.fetcher,now:TODAY});
  assert.equal(result.changed,true);assert.equal(result.reason,'updated');assert.equal(result.watchMode,'metadata');
  assert.deepEqual(result.snapshot.video,{...morning,...m.videoUrls(morning.id)});assert.equal(result.eligible,2);assert.equal(f.calls.length,4);
  assert.equal(result.snapshot.video.title.includes('2ª'),false);
});

test('oEmbed da exceção exige título exato, tupla e autor oficiais',() => {
  assert.equal(m.verifyOembed(oembed(morning),morning),true);
  for(const extra of [{author_url:'https://www.youtube.com/@other'},{title:morning.title+'!'},{title:morning.title.toUpperCase()},{html:`<iframe src="https://www.youtube.com/embed/${newer.id}"></iframe>`}]) assert.throws(()=>m.verifyOembed(oembed(morning,extra),morning));
  assert.throws(()=>m.verifyOembed(oembed(morning),{...morning,publishedAt:newer.publishedAt}));
});

test('entrada da manhã com identidade Atom trocada não chega a watch ou oEmbed',async() => {
  const previous=snapshot(),f=fake({rows:[morning],xml:feed([entry(morning,{channel:'UCwrong'})])}),result=await m.collect({previous,fetcher:f.fetcher,now:TODAY});
  assert.equal(result.changed,false);assert.equal(result.snapshot,previous);assert.equal(f.calls.length,1);
});

test('manhã futura ou variante de data não substitui a última edição',async() => {
  const previous=snapshot(),f=fake({rows:[morning]}),future=await m.collect({previous,fetcher:f.fetcher,now:Date.parse(morning.publishedAt)-1});
  assert.equal(future.reason,'no-journal');assert.equal(future.snapshot,previous);assert.equal(f.calls.length,1);
  const altered={...morning,publishedAt:'2026-12-04T11:00:07.000Z'},g=fake({rows:[altered]}),different=await m.collect({previous,fetcher:g.fetcher,now:TODAY});assert.equal(different.reason,'no-journal');assert.equal(different.snapshot,previous);
});

test('shorts e outros uploads mais novos não se tornam edições da manhã',async() => {
  const previous=snapshot(),short=fake({rows:[morning],xml:feed([entry(morning,{url:`https://www.youtube.com/shorts/${morning.id}`})])}),s=await m.collect({previous,fetcher:short.fetcher,now:TODAY});assert.equal(s.reason,'no-journal');assert.equal(s.snapshot,previous);
  const unrelated={...newer,title:'Outro vídeo qualquer',publishedAt:'2026-12-04T11:30:00.000Z'},f=fake({rows:[unrelated,morning]}),result=await m.collect({previous,fetcher:f.fetcher,now:TODAY});assert.equal(result.snapshot.video.id,morning.id);assert.equal(result.eligible,1);
});

test('reconsulta da manhã não inventa nova publicação ou updatedAt',async() => {
  const previous={version:1,channelId:m.CHANNEL_ID,channelUrl:m.CHANNEL_URL,updatedAt:'2026-12-04T11:05:00.000Z',video:{...morning,...m.videoUrls(morning.id)}};
  const f=fake({rows:[morning]}),result=await m.collect({previous,fetcher:f.fetcher,now:TODAY});assert.equal(result.changed,false);assert.equal(result.reason,'unchanged');assert.equal(result.snapshot,previous);assert.equal(f.calls.length,4);
});

(async() => {
  for(const row of tests) {await row.run();process.stdout.write(`ok ${row.name}\n`);}
  process.stdout.write(`${tests.length}/${tests.length} testes do Jornal Expresso passaram.\n`);
})().catch(error=>{process.stderr.write(`${error.stack}\n`);process.exitCode=1;});
