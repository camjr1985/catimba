import {getNewsClub} from './news-clubs.js?v=20261201-dominio-1';

export const MARKET_TYPES=Object.freeze({transferencia:'Transferências',emprestimo:'Empréstimos',tecnico:'Técnicos',renovacao:'Renovações'});
export const MARKET_STATUSES=Object.freeze({confirmado:'Anúncio confirmado',pendente:'Acordo com pendências',negociacao:'Negociação relatada',proposta:'Proposta relatada',interesse:'Interesse relatado',noticia:'Notícia de mercado'});
const WEEK=7*86400000,REVIEW_TTL=86400000;
export const marketFold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
export function marketSourceKey(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.port||u.username||u.password||!['ge.globo.com','palmeiras.com.br','www.palmeiras.com.br'].includes(u.hostname))return '';u.hash='';u.search='';return u.href;}catch{return '';}}
const clean=(value,max)=>typeof value==='string'&&value.length>0&&value.trim()===value&&value.length<=max&&!/[\u0000-\u001f\u007f<>]/.test(value);
export function validateMarketCuration(value,{now=Date.now()}={}){
 if(value?.version!==1||!Array.isArray(value.items)||value.items.length>100||!Number.isFinite(Date.parse(value.updatedAt))||Date.parse(value.updatedAt)>now+300000)throw Error('Seleção de mercado inválida');
 const records=new Map();
 for(const row of value.items){
  const key=marketSourceKey(row?.url),published=Date.parse(row?.publishedAt),reviewed=Date.parse(row?.reviewedAt);
  if(!key||key!==row.url||records.has(key)||!clean(row.title,350)||!clean(row.note,800)||!Number.isFinite(published)||published>now+300000||!Number.isFinite(reviewed)||reviewed<published||reviewed>now+300000||!Object.hasOwn(MARKET_STATUSES,row.status)||row.status==='noticia'||!Array.isArray(row.types)||!row.types.length||row.types.some(t=>!Object.hasOwn(MARKET_TYPES,t))||!Array.isArray(row.clubIds)||row.clubIds.some(id=>!getNewsClub(id)))continue;
  let media=null;
  // A feed image or a photographer credit alone is not a republication grant.
  if(row.media?.authorized===true&&clean(row.media.credit,200)&&clean(row.media.context,250))try{const u=new URL(row.media.url);if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&(u.hostname==='s2-ge.glbimg.com'||['palmeiras.com.br','www.palmeiras.com.br'].includes(u.hostname)&&u.pathname.startsWith('/wp-content/uploads/')))media={url:u.href,credit:row.media.credit,context:row.media.context};}catch{}
  records.set(key,Object.freeze({...row,types:Object.freeze([...new Set(row.types)]),clubIds:Object.freeze([...new Set(row.clubIds)]),media}));
 }
 return records;
}
export function marketInfo(item,records=new Map(),{now=Date.now()}={}){
 const key=marketSourceKey(item?.url),published=Date.parse(item?.publishedAt);
 if(!key||!['futebol','palmeiras'].includes(item.topic)||!Number.isFinite(published)||published<now-WEEK||published>now+300000||!clean(item.title,350))return null;
 const reviewed=records.get(key),matched=reviewed&&reviewed.title===item.title&&Date.parse(reviewed.publishedAt)===published;
 const text=marketFold(item.title);
 if(!matched){
  if(/\b(?:relembra|retrospectiva|enquete|ranking)\b|\b(?:melhor(?:es)?|pior(?:es)?)\s+contratac/.test(text))return null;
  if(/\b(?:patrocin|eleicao|presidente eleito|estadio|ingressos|camisa|televisao|direitos de transmissao)/.test(text))return null;
  if(/\b(?:morre|morte|falec|luto|homenagem)\w*/.test(text))return null;
  const sportingRole=/\b(?:jogador|atleta|atacante|zagueiro|goleiro|volante|meia|lateral|defensor|tecnic[oa]|treinador(?:a)?)\b/.test(text);
  if(/\b(?:bancari\w*|credito bancario|ffu|antecipacao (?:de )?receitas?)\b/.test(text))return null;
  if(/\bemprestim\w*/.test(text)&&!sportingRole&&/\b(?:banco|financeir\w*|receitas?|dividas?|salarios?|dinheiro|milionario|milhoes)\b|\br\$/.test(text))return null;
  if(!sportingRole&&/\b(?:executivo|dirigente|medic[oa]|fisiolog|nutricion|psicolog)\w*/.test(text))return null;
  const strong=/\b(?:contrat[ao]|contratacao|contratacoes|emprestim|emprest[ao]|renova|renovacao|rescind|rescisao|transferencia|transferencias|negocia|negociacao|reforcos?|acerto|acerta|despedida|se despede)\w*|\bfecha(?:do|da|ou)? com\b/.test(text)||/\bassin\w*\s+(?:com|contrato)\b/.test(text)||sportingRole&&/\bassin\w*/.test(text);
  const interest=!/\bsaida (?:de bola|do gol|de campo)\b/.test(text)&&/\b(?:sonda|interesse|proposta|monitora|vender|venda|saida|saidas)\b/.test(text)&&(item.clubIds||[]).some(id=>getNewsClub(id));
  const announced=/\banunci[ao]\w*/.test(text)&&sportingRole;
  if(!strong&&!interest&&!announced)return null;
 }
 const types=matched?[...reviewed.types]:[];
 if(!matched){if(/\b(?:emprestim|emprest[ao]|cedid)\w*/.test(text))types.push('emprestimo');if(/\b(?:tecnic[oa]|treinador(?:a)?|comando tecnico)\b/.test(text))types.push('tecnico');if(/\brenova\w*/.test(text))types.push('renovacao');if(!types.length)types.push('transferencia');}
 const current=matched&&now-Date.parse(reviewed.reviewedAt)<=REVIEW_TTL;
 return Object.freeze({item,types:Object.freeze(types),status:current?reviewed.status:'noticia',note:current?reviewed.note:'',reviewedAt:current?reviewed.reviewedAt:null,media:matched?reviewed.media:null});
}
export function selectMarketNews(items,records,{now=Date.now(),clubId='',type='',status='',query=''}={}){
 const needle=marketFold(query),seen=new Set();
 return (Array.isArray(items)?items:[]).map(item=>marketInfo(item,records,{now})).filter(Boolean).filter(row=>{
  const key=marketSourceKey(row.item.url);if(seen.has(key))return false;seen.add(key);
  return(!clubId||row.item.clubIds?.includes(clubId))&&(!type||row.types.includes(type))&&(!status||row.status===status)&&(!needle||marketFold([row.item.title,...(row.item.clubIds||[]).map(id=>getNewsClub(id)?.name||''),row.note].join(' ')).includes(needle));
 }).sort((a,b)=>Date.parse(b.item.publishedAt)-Date.parse(a.item.publishedAt)||a.item.url.localeCompare(b.item.url));
}
