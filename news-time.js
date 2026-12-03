import {getNewsClub} from './news-clubs.js?v=20261201-dominio-1';

// These are display references chosen for the portal, never replacements for
// the publisher's UTC publication timestamp or claims about a photo's date.
export const NEWS_TIME_ZONES=Object.freeze({
  'America/Sao_Paulo':'Brasília',
  'Europe/Lisbon':'Lisboa',
  'America/New_York':'Nova York'
});
const BRAZIL='America/Sao_Paulo',EUROPE='Europe/Lisbon',USA='America/New_York';
const fold=value=>typeof value==='string'?value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[_\s]+/g,'-'):'';
const BRAZIL_COUNTRIES=new Set(['br','bra','brasil','brazil']);
const USA_COUNTRIES=new Set(['us','usa','eua','united-states','united-states-of-america','estados-unidos','estados-unidos-da-america']);
const EUROPE_COUNTRIES=new Set(['europa','europe','pt','prt','portugal','es','esp','spain','espanha','gb','gbr','uk','united-kingdom','reino-unido','england','inglaterra','scotland','escocia','wales','gales','northern-ireland','irlanda-do-norte','fr','fra','france','franca','de','deu','ger','germany','alemanha','it','ita','italy','italia','nl','nld','netherlands','holanda','paises-baixos','be','bel','belgium','belgica','ch','che','switzerland','suica','at','aut','austria','ie','irl','ireland','irlanda','dk','dnk','denmark','dinamarca','se','swe','sweden','suecia','no','nor','norway','noruega','fi','fin','finland','finlandia','gr','grc','greece','grecia','pl','pol','poland','polonia','cz','cze','czechia','republica-tcheca','czech-republic','hr','hrv','croatia','croacia','rs','srb','serbia','servia','ro','rou','romania','romenia','hu','hun','hungary','hungria','ua','ukr','ukraine','ucrania','is','isl','iceland','islandia','si','svn','slovenia','eslovenia','sk','svk','slovakia','eslovaquia','bg','bgr','bulgaria','ba','bih','bosnia-and-herzegovina','bosnia-e-herzegovina','al','alb','albania','me','mne','montenegro','mk','mkd','north-macedonia','macedonia-do-norte','lt','ltu','lithuania','lituania','lv','lva','latvia','letonia','ee','est','estonia','mt','mlt','malta','lu','lux','luxembourg','luxemburgo','cy','cyp','cyprus','chipre','md','mda','moldova','moldavia']);
const EUROPE_COMPETITIONS=new Set(['premier-league','la-liga','serie-a-italiana','bundesliga','ligue-1','liga-portugal','champions-league','europa-league','conference-league','eng.1','esp.1','ita.1','ger.1','fra.1','por.1','uefa.champions','uefa.europa','uefa.europa.conf']);
const USA_COMPETITIONS=new Set(['mls','major-league-soccer','usa.1','usa.open','us-open-cup','nwsl','usa.nwsl']);
const result=(timeZone,basis)=>({timeZone,label:NEWS_TIME_ZONES[timeZone],basis});
const tokens=value=>Array.isArray(value)?value.filter(item=>typeof item==='string').map(fold):[];
function countryTokens(value){
  if(typeof value==='string')return [fold(value)];
  if(value&&typeof value==='object'&&!Array.isArray(value))return ['code','key','name','label','abbreviation'].flatMap(key=>typeof value[key]==='string'?[fold(value[key])]:[]);
  return [];
}
function competitions(value){
  if(!value||typeof value!=='object')return [];
  return [fold(value.competition),fold(value.league),...tokens(value.competitions),...(Array.isArray(value.memberships)?value.memberships.flatMap(row=>row&&typeof row==='object'?[fold(row.competition),fold(row.league)]:[]):[])].filter(Boolean);
}
function configured(item){
  const zone=item?.displayTimeZone;
  return typeof zone==='string'&&Object.hasOwn(NEWS_TIME_ZONES,zone)&&item?.displayTimeZoneLabel===NEWS_TIME_ZONES[zone]?result(zone,'configured-metadata'):null;
}
function explicitUS(item){
  const title=typeof item?.title==='string'?item.title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase():'';
  if(/\b(?:estados unidos|united states|eua|usa)\b/.test(title))return true;
  try{
    const url=new URL(item?.url);if(url.protocol!=='https:'||url.username||url.password||url.port)return false;
    const path=decodeURIComponent(url.pathname).toLowerCase();
    return /(?:^|\/)(?:mls|estados-unidos|futebol-dos-estados-unidos|united-states)(?:\/|$)/.test(path)||/\/league\/_\/name\/usa\.1(?:\/|$)/.test(path);
  }catch{return false;}
}
function explicitBrazil(item){
  const title=typeof item?.title==='string'?item.title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase():'';
  if(/\bselecao(?:\s+(?:feminina|masculina|olimpica|sub-?\d{1,2}))*\s+brasileira\b/.test(title)||/^brasil\s+\d{1,2}\s*(?:x|×|a|-)\s*\d{1,2}\b/.test(title))return 'brazil-national-story';
  return /\bno brasil\b/.test(title)?'brazil-explicit-story':'';
}
/** Strong story/club evidence takes precedence over optional display metadata. */
export function resolveNewsTimeZone(item){
  const value=item&&typeof item==='object'?item:{},clubs=(Array.isArray(value.clubIds)?value.clubIds:[]).filter(id=>typeof id==='string').map(getNewsClub).filter(Boolean);
  if(clubs.some(club=>typeof club.uf==='string'&&/^[A-Z]{2}$/.test(club.uf)&&!club.id.startsWith('world-')))return result(BRAZIL,'brazil-club');
  const clubCountries=clubs.flatMap(club=>countryTokens(club.country));
  if(clubCountries.some(country=>BRAZIL_COUNTRIES.has(country)))return result(BRAZIL,'brazil-club-country');
  const countries=['country','countryCode','newsCountry','storyCountry'].flatMap(key=>countryTokens(value[key]));
  if(countries.some(country=>BRAZIL_COUNTRIES.has(country)))return result(BRAZIL,'brazil-country');
  if(clubCountries.some(country=>USA_COUNTRIES.has(country)))return result(USA,'us-club-country');
  if(countries.some(country=>USA_COUNTRIES.has(country)))return result(USA,'us-country');
  const articleCompetitions=competitions(value),clubCompetitions=clubs.flatMap(competitions);
  if([...articleCompetitions,...clubCompetitions].some(competition=>USA_COMPETITIONS.has(competition)))return result(USA,'us-competition');
  const region=fold(value.region);
  if(USA_COUNTRIES.has(region))return result(USA,'us-region');
  if(clubCountries.some(country=>EUROPE_COUNTRIES.has(country)))return result(EUROPE,'europe-club-country');
  if(countries.some(country=>EUROPE_COUNTRIES.has(country)))return result(EUROPE,'europe-country');
  if([...articleCompetitions,...clubCompetitions].some(competition=>EUROPE_COMPETITIONS.has(competition)))return result(EUROPE,'european-competition');
  if(['europe','europa'].includes(region))return result(EUROPE,'europe-region');
  const brazilStory=explicitBrazil(value);
  if(brazilStory==='brazil-national-story')return result(BRAZIL,brazilStory);
  if(explicitUS(value))return result(USA,'us-explicit-story');
  if(brazilStory)return result(BRAZIL,brazilStory);
  const metadata=configured(value);if(metadata)return metadata;
  if(BRAZIL_COUNTRIES.has(region))return result(BRAZIL,'brazil-edition');
  return result(EUROPE,'fallback');
}
const formatters=new Map();
export function formatNewsPublication(item,{dateStyle='short'}={}){
  const value=item?.publishedAt;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))return '';
  const stamp=Date.parse(value);if(!Number.isFinite(stamp)||new Date(stamp).toISOString().replace('.000Z','Z')!==value.replace('.000Z','Z'))return '';
  const {timeZone,label}=resolveNewsTimeZone(item),style=dateStyle==='long'?'long':'short',key=timeZone+'|'+style;
  if(!formatters.has(key))formatters.set(key,new Intl.DateTimeFormat('pt-BR',{timeZone,dateStyle:style,timeStyle:'short',hourCycle:'h23'}));
  return formatters.get(key).format(new Date(stamp))+' ('+label+')';
}
const SOURCES=new Map([
  ['ge.globo.com',{label:'ge',suffix:'ge'}],
  ['tntsports.com.br',{label:'TNT Sports',suffix:'TNT(?: Sports)?'}],['www.tntsports.com.br',{label:'TNT Sports',suffix:'TNT(?: Sports)?'}],['tntsports.com',{label:'TNT Sports',suffix:'TNT(?: Sports)?'}],['www.tntsports.com',{label:'TNT Sports',suffix:'TNT(?: Sports)?'}],
  ['lance.com.br',{label:'Lance!',suffix:'(?:Lance!?|Lancenet)'}],['www.lance.com.br',{label:'Lance!',suffix:'(?:Lance!?|Lancenet)'}],
  ['palmeiras.com.br',{label:'Palmeiras · oficial',suffix:'Palmeiras(?:\\s*[·-]\\s*oficial)?'}],['www.palmeiras.com.br',{label:'Palmeiras · oficial',suffix:'Palmeiras(?:\\s*[·-]\\s*oficial)?'}],
  ['espn.com',{label:'ESPN',suffix:'ESPN(?: Brasil)?'}],['www.espn.com',{label:'ESPN',suffix:'ESPN(?: Brasil)?'}],['espn.com.br',{label:'ESPN',suffix:'ESPN(?: Brasil)?'}],['www.espn.com.br',{label:'ESPN',suffix:'ESPN(?: Brasil)?'}]
]);
function imageCredit(value,source){
  if(typeof value!=='string'||!value.trim()||value.length>500||/[<>\u0000-\u001f\u007f]/u.test(value)||/https?:\/\//i.test(value)||/cr[eé]dito n[aã]o informado|n[aã]o informado pela fonte|sem cr[eé]dito|cr[eé]dito indispon[ií]vel/i.test(value))return '';
  let credit=value.trim().replace(/^(?:foto|cr[eé]dito)\s*:\s*/i,'');
  if(source){credit=credit.replace(new RegExp('(?:\\s*[·|–—-]\\s*|\\s+)(?:via|fonte:)\\s*'+source.suffix+'\\s*$','i'),'').trim();if(new RegExp('^(?:fonte:\\s*)?'+source.suffix+'$','i').test(credit))return '';}
  return credit.slice(0,250);
}
/** Attribution is the real article publisher plus the supplied photo credit. */
export function newsImageAttribution(item){
  let source=null;
  try{const url=new URL(item?.url);if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port)source=SOURCES.get(url.hostname)||null;}catch{}
  const base='Fonte: '+(source?.label||'publicação original'),credit=imageCredit(item?.imageCredit,source);
  return base+(credit?' · Foto: '+credit:'');
}
