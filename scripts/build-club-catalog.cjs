/** Rebuild the browser module and collector JSON from the checked source snapshots. */
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const key=value=>typeof value==='string'?value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''):'';
const legacy=[
 ['20052','athletico-pr','Athletico-PR','3458',['Athletico Paranaense','Atlético Paranaense']],
 ['62194','atletico-mg','Atlético-MG','7632',['Atlético Mineiro']],
 ['61377','bahia','Bahia','9967',[]],['60175','botafogo','Botafogo','6086',['Botafogo-RJ']],
 ['20086','chapecoense','Chapecoense','9318',[]],['20001','corinthians','Corinthians','874',[]],
 ['61590','coritiba','Coritiba','3456',[]],['59849','cruzeiro','Cruzeiro','2022',[]],
 ['20016','flamengo','Flamengo','819',[]],['20014','fluminense','Fluminense','3445',[]],
 ['20013','gremio','Grêmio','6273',[]],['20011','internacional','Internacional','1936',[]],
 ['20385','mirassol','Mirassol','9169',[]],['20002','palmeiras','Palmeiras','2029',[]],
 ['20007','red-bull-bragantino','Red Bull Bragantino','6079',['Bragantino','RB Bragantino']],
 ['20022','remo','Remo','4936',['Clube do Remo']],['20008','santos','Santos','2674',[]],
 ['20005','sao-paulo','São Paulo','2026',['São Paulo FC']],
 ['60646','vasco','Vasco da Gama','3454',['Vasco']],['20018','vitoria','Vitória','3457',['Vitória-BA']]
];
const legacyByCbf=new Map(legacy.map(row=>[row[0],row]));
const displayNames={
 '59897':'América-MG','59896':'Athletic','62261':'Atlético-GO','56654':'Botafogo-SP','63238':'Fortaleza','31514':'Novorizontino','62726':'Londrina','20106':'Operário-PR','31790':'São Bernardo','20010':'Sport',
 '64052':'Amazonas','40387':'Barra','63524':'Botafogo-PB','21918':'Maringá','20065':'Volta Redonda','20379':'Ypiranga-RS',
 '20042':'ABC','63665':'Agro Esporte SAF','20046':'América-RJ','62025':'América-RN','20108':'ASA','20045':'CSA','35522':'CSE','35316':'Atlético Cearense','35775':'Fluminense-PI','64810':'Brasil de Pelotas','53757':'Guaporé','20225':'Guarany de Bagé','21894':'IAPE','37539':'Inhumas','21817':'Ivinhema','35680':'Lagarto','20816':'Cianorte','20050':'Nacional-AM','20041':'Operário-MS','35079':'Operário-MT','63521':'Portuguesa-SP','20805':'Portuguesa-RJ','63322':'Pouso Alegre','59905':'Primavera-MT','21942':'Real Noroeste','62546':'Rio Branco-ES','20353':'Grêmio Atlético Sampaio','32387':'Sampaio Corrêa-RJ','20056':'Sampaio Corrêa-MA','39727':'Santa Catarina','20319':'São José-RS','21638':'São Raimundo-RR','37846':'Serra Branca','62217':'Tirol','64223':'Uberlândia','20287':'União Rondonópolis','20081':'Vitória-ES'
};
const cleanName=name=>name.replace(/\s*[-–]?\s*\bSAF\b\s*$/i,'').trim();
const compact=value=>[...new Set(value.filter(item=>typeof item==='string'&&item.trim()).map(item=>item.trim()))];
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
(async()=>{
 const {STATE_REGIONS,resolveTeamCity}=await import('../football-regions.js');
 const official=read('official-clubs-data.json');
 const research=fs.existsSync(path.join(root,'output','club-news-research.json'))?read('output/club-news-research.json').clubs:[];
 const stateResearch=fs.existsSync(path.join(root,'output','state-club-news-research.json'))?read('output/state-club-news-research.json').clubs:[];
 let clubs=official.clubs.map(source=>{
  const old=legacyByCbf.get(source.cbfId),news=research.find(row=>row.cbfId===source.cbfId);
  const division={'brasileirao':'a','brasileirao-b':'b','brasileirao-c':'c','brasileirao-d':'d'}[source.competition];
  const name=old?.[2]||displayNames[source.cbfId]||cleanName(source.name);
  const membership={competition:source.competition,season:String(source.season),division,sourceUrl:source.sourceUrl,label:`Brasileirão Série ${division.toUpperCase()}`};
  const publisherName=news?.title?.includes('|')?news.title.split('|')[0].trim():null;
  const aliases=compact([source.name,source.fullName,cleanName(source.name),...(old?.[4]||[]),publisherName,name,name.replace(new RegExp(`[- /]${source.uf}$`,'i'),''),`${name}-${source.uf}`]);
  return {id:old?.[1]||`cbf-${source.cbfId}`,name,officialName:source.name,fullName:source.fullName,uf:source.uf,region:STATE_REGIONS[source.uf],city:old?resolveTeamCity({id:old[3]}):null,
   division,divisions:[division],divisionLabel:`Série ${division.toUpperCase()}`,competition:source.competition,season:String(source.season),memberships:[membership],
   cbfId:source.cbfId,cbfIds:[source.cbfId],geId:news?.geId||null,espnId:old?.[3]||null,aliases,logoUrl:source.logoUrl,officialClubSourceUrl:source.sourceUrl,sourceUrl:source.sourceUrl,
   geSlug:news?.geSlug||null,newsUrl:news?.newsUrl||null,newsFeed:news?.newsFeed||null,feedUrl:news?.newsFeed||null,newsCheckedAt:news?.checkedAt||null};
 });
 // Explicit club and CBF sources establish the association/SAF football identity.
 const ituano=clubs.find(club=>club.cbfId==='20281'),ituanoSaf=clubs.find(club=>club.cbfId==='64742');
 if(ituano&&ituanoSaf){
  ituano.cbfIds.push(...ituanoSaf.cbfIds);ituano.aliases=compact([...ituano.aliases,...ituanoSaf.aliases]);
  ituano.legalEntities=[{cbfId:ituano.cbfId,name:ituano.fullName},{cbfId:ituanoSaf.cbfId,name:ituanoSaf.fullName}];
  ituano.identitySourceUrls=['https://ituanofc.com/noticias/coletiva-do-gestor-juninho-paulista','https://www.cbf.com.br/futebol-brasileiro/times/campeonato-brasileiro/serie-c/2026/64742'];
  clubs=clubs.filter(club=>club!==ituanoSaf);
 }
 const agro=clubs.find(club=>club.cbfId==='63665');
 if(agro){agro.aliases=compact([...agro.aliases,'Abecat','Abecat Ouvidorense','Agro Esporte']);agro.identitySourceUrls=['https://www.fgf.esp.br/pt/clubes/view.php?q=240'];}
 const decisao=clubs.find(club=>club.cbfId==='35768');
 if(decisao){decisao.geId='4516';decisao.identitySourceUrls=[decisao.sourceUrl,'https://ftp.fpf-pe.com.br/pt/noticias/view.php?q=12855'];}
 const stateFile=path.join(root,'state-clubs-data.json');
 // State membership is added only from an explicit source record, never from UF alone.
 if(fs.existsSync(stateFile)){
  const states=read('state-clubs-data.json');
  for(const source of states.clubs||[]){
   const stateNews=stateResearch.find(row=>row.cbfId===`ge-${source.geId}`&&row.uf===source.uf&&row.newsUrl);
   const explicit=source.cbfId?clubs.find(club=>club.cbfIds.includes(String(source.cbfId))):null;
   const slug=source.geSlug||source.slug||stateNews?.geSlug||/\/times\/([^/]+)\//.exec(source.newsUrl||source.geUrl||'')?.[1];
   const samePublisher=slug?clubs.filter(club=>club.uf===source.uf&&club.geSlug===slug):[];
   const sameGeId=source.geId?clubs.find(club=>club.geId===String(source.geId)&&club.uf===source.uf):null;
   let club=explicit||sameGeId||(samePublisher.length===1?samePublisher[0]:null);
   if(!club){
    const normalized=key(source.name),sameName=clubs.filter(row=>row.uf===source.uf&&[row.name,row.officialName,...row.aliases].some(alias=>key(alias)===normalized));
    // The state snapshot must carry an identity source before a namesake can be merged.
    if(source.identityConfirmed&&sameName.length===1)club=sameName[0];
    if(!club&&sameName.length===1&&sameName[0].newsUrl){
     const checked=research.find(row=>sameName[0].cbfIds.includes(row.cbfId));
     const publisherName=checked?.title?.split('|')[0].trim();
     if(publisherName&&key(publisherName)===normalized){
      club=sameName[0];club.identitySourceUrls=compact([...(club.identitySourceUrls||[]),club.newsUrl,source.sourceUrl]);
     }
    }
   }
   const paulista=/^(?:paulista|paulistao)(?:-a[1234])?$/.test(source.competition||'');
   const stateDivision=source.division||(paulista?`pau-${/a[1234]/i.exec(source.stateDivision||source.competition)?.[0]?.toLowerCase()||'a1'}`:'estadual');
   const memberships=source.memberships||source.competition&&source.season&&source.sourceUrl?[...(source.memberships||[]),{competition:source.competition,season:String(source.season),division:stateDivision,stateDivision:source.stateDivision||null,sourceUrl:source.membershipSourceUrl||source.sourceUrl,label:source.seasonLabel||source.competition,sourceName:source.membershipSourceName||source.sourceName||source.provider||null,phase:source.membershipPhase||null}]:[];
   if(!club){
    const first=memberships[0]||{},name=source.name;
    const id=source.id||(source.geId?`ge-${source.geId}`:`ge-${source.uf.toLowerCase()}-${slug||key(name)}`);
    club={id,name,officialName:source.officialName||name,fullName:source.fullName||name,uf:source.uf,region:STATE_REGIONS[source.uf],city:source.city||null,
     division:source.division||first.division||null,divisions:[],divisionLabel:source.divisionLabel||first.label||null,competition:source.competition||first.competition||null,season:String(source.season||first.season||states.season||'2026'),memberships:[],
     cbfId:source.cbfId?String(source.cbfId):null,cbfIds:source.cbfId?[String(source.cbfId)]:[],geId:source.geId?String(source.geId):null,fpfId:source.fpfId?String(source.fpfId):null,espnId:source.espnId?String(source.espnId):null,aliases:compact([name,name.replace(new RegExp(`[- /]${source.uf}$`,'i'),''),source.fullName,...(source.aliases||[]),`${name}-${source.uf}`]),
     logoUrl:source.logoUrl||null,officialClubSourceUrl:source.sourceUrl||first.sourceUrl||null,sourceUrl:source.sourceUrl||first.sourceUrl||null,
     geSlug:source.newsUrl||source.geUrl?slug||null:null,publisherSlug:slug||null,newsUrl:source.newsUrl||source.geUrl||null,newsFeed:source.newsFeed||null,feedUrl:source.newsFeed||null,newsCheckedAt:source.newsCheckedAt||null};
    clubs.push(club);
   }
   for(const membership of memberships){
    if(!membership.competition||!membership.sourceUrl||!membership.season)continue;
    if(!club.memberships.some(row=>row.competition===membership.competition&&row.season===String(membership.season)))club.memberships.push({...membership,season:String(membership.season)});
   }
   club.divisions=compact(club.memberships.map(row=>row.division));
   if(source.geId)club.geId=String(source.geId);
   if(source.fpfId)club.fpfId=String(source.fpfId);
   if(!club.newsUrl&&stateNews){club.geSlug=stateNews.geSlug;club.newsUrl=stateNews.newsUrl;club.newsFeed=stateNews.newsFeed||null;club.feedUrl=club.newsFeed;club.newsCheckedAt=stateNews.checkedAt;}
   club.aliases=compact([...club.aliases,source.name,source.fullName,...(source.aliases||[])]);
  }
 }
 const duplicates=new Set(clubs.filter(club=>clubs.filter(other=>key(other.name)===key(club.name)&&other.uf===club.uf).length>1).map(club=>`${key(club.name)}-${club.uf}`));
 for(const club of clubs){
  club.competitions=club.memberships.map(row=>row.competition);
  club.displayName=`${club.name} · ${club.uf} · ${club.divisionLabel||club.memberships[0]?.label||'Estadual'}${duplicates.has(`${key(club.name)}-${club.uf}`)?` · ${club.cbfId?'CBF '+club.cbfId:club.id}`:''}`;
 }
 const stateStamp=fs.existsSync(stateFile)?read('state-clubs-data.json').updatedAt:null;
 const payload={version:1,updatedAt:stateStamp&&stateStamp>official.updatedAt?stateStamp:official.updatedAt,season:'2026',sourceRowCount:official.clubs.length,stateSourceRowCount:fs.existsSync(stateFile)?read('state-clubs-data.json').clubs.length:0,clubs};
 fs.writeFileSync(path.join(root,'club-catalog-data.json'),JSON.stringify(payload,null,2)+'\n');
 const moduleSource=`// Generated by scripts/build-club-catalog.cjs. Sources and collector data: club-catalog-data.json.\nconst catalog=${JSON.stringify(payload)};\n`+fs.readFileSync(path.join(__dirname,'club-catalog-runtime.txt'),'utf8');
 fs.writeFileSync(path.join(root,'club-catalog-runtime.js'),moduleSource);
 fs.writeFileSync(path.join(root,'news-clubs.js'),fs.readFileSync(path.join(__dirname,'club-catalog-facade.txt'),'utf8'));
 console.log(JSON.stringify({clubs:clubs.length,nationalLegalEntities:official.clubs.length,verifiedNewsFeeds:clubs.filter(club=>club.newsFeed).length}));
})().catch(error=>{console.error(error);process.exitCode=1;});
