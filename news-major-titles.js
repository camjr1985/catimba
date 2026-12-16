import {getNewsClub} from './news-clubs.js?v=20261201-dominio-1';
import {getNewsImpact} from './news-impact.js?v=d1207';
const fold=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export const MAJOR_MATCH_PATH=/^\/futebol\/(?:futebol-internacional\/)?(?:copa-intercontinental|copa-do-mundo-de-clubes|liga-dos-campeoes)\/jogo\/\d{2}-\d{2}-20\d{2}\/[a-z0-9-]+\.ghtml$/;
export function affirmativeMajorTitle(title,url=''){
 const text=fold(title),words=text.replace(/[^a-z0-9 -]/g,' ');
 if(/\?|\b(?:nao|nunca|nega|desmente|pode|podera|poderia|sera|seria|busca|tenta|sonha|relembra|relembre|lembra|aniversario|ex-jogador|ex-atleta|contrata|contratado|reforco|todos os campeoes|veja lista|ranking|sub-?\d+|feminino|feminina|futsal|volei|basquete|africana|asiatica|afc|caf|concacaf)\b/.test(text))return false;
 let matchPath=false;try{matchPath=MAJOR_MATCH_PATH.test(new URL(url||'https://invalid.test/').pathname);}catch{return false;}
 if(!/\b(?:mundial|intercontinental|champions league|liga dos campeoes)\b/.test(words)&&!matchPath)return false;
 return /\b(?:(?:e|foi|se torna|se tornou|se sagra|se sagrou) (?:o |a )?(?:(?:bi|tri|tetra|penta|hexa|hepta|octa|enea|deca))?campe(?:ao|a)|(?:conquista|conquistou|vence|venceu|ganha|ganhou|fatura|faturou|levanta|levantou) (?:o |a )?(?:titulo|taca|trofeu|mundial|intercontinental|champions|liga dos campeoes))\b/.test(words);
}
export function isCompletedInternationalReport(item){
 try{const u=new URL(item?.url);if(u.protocol!=='https:'||u.hostname!=='ge.globo.com'||u.username||u.password||u.port||!MAJOR_MATCH_PATH.test(u.pathname)||!affirmativeMajorTitle(item.title,item.url))return false;const [d,m,y]=u.pathname.split('/jogo/')[1].split('/')[0].split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d&&(!item.publishedAt||new Date(item.publishedAt).toISOString().slice(0,10)===date.toISOString().slice(0,10));}catch{return false;}
}
export function isMajorInternationalTitle(item,{now=Date.now()}={}){
 const age=Number(now)-Date.parse(item?.publishedAt),info=getNewsImpact(item,{now});
 if(!['futebol','palmeiras'].includes(item?.topic)||!Number.isFinite(age)||age<0||age>48*3600000||!info.current||info.lowPriority||info.minor||!affirmativeMajorTitle(item.title,item.url))return false;
 const title=fold(item.title),year=new Date(item.publishedAt).getUTCFullYear();if([...title.matchAll(/\b(?:19|20)\d{2}\b/g)].some(m=>Number(m[0])<year))return false;
 return (item.clubIds||[]).some(id=>{const club=getNewsClub(id);return club&&[club.name,club.officialName,...(club.aliases||[])].filter(n=>typeof n==='string'&&n.length>=3).some(n=>(' '+title.replace(/[^a-z0-9]+/g,' ')+' ').includes(' '+fold(n).replace(/[^a-z0-9]+/g,' ')+' '));});
}
