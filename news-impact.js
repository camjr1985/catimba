// Deterministic editorial relevance, not search traffic or a claim of popularity.
// No network, storage, generated prose or AI is used by this shared classifier.
const DAY=86400000,WINDOW=7*DAY,SKEW=300000;
const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const plain=value=>fold(value).replace(/[’']/g,'').replace(/[^a-z0-9 -]+/g,' ').replace(/\s+/g,' ').trim();
const has=(text,pattern)=>pattern.test(text);
const clock=value=>Number.isFinite(Number(value))?Number(value):Date.now();
export function newsSourceKey(item){try{const u=new URL(item?.url);if(u.protocol!=='https:'||u.username||u.password||u.port)return '';u.search='';u.hash='';return u.href;}catch{return '';}}
// Match an affirmative outcome, not a nearby negated or conditional clause.
// A later unrelated "não" must not erase "não vence, mas é campeão".
function affirmativeOutcome(title,pattern){
 for(const match of title.matchAll(new RegExp(pattern.source,'g'))){
  const before=title.slice(0,match.index).trim(),after=title.slice(match.index+match[0].length);
  if(/\b(?:nao|nunca|jamais|sem)(?:\s+(?:mais|se|foi|e|esta|sera|torna|sagra)){0,4}$/.test(before))continue;
  if(/\b(?:nega|negou|desmente|desmentiu|descarta|descartou|evita|evitou|afasta|afastou)(?:\s+(?:o|a|um|uma|ser|ter|estar|que|foi|e|seja|ainda|qualquer|suposto|possivel)){0,5}$/.test(before))continue;
  const deniedSubject=/\b(?:nega|negou|desmente|desmentiu|descarta|descartou) que ([a-z0-9-]+(?:\s+[a-z0-9-]+){0,7})$/.exec(before)?.[1];
  if(deniedSubject&&!/\b(?:e|mas|porem|contudo)\b/.test(deniedSubject))continue;
  if(/^(?:festa|entrega|levantamento|celebracao)\b/.test(match[0])&&/\b(?:tera|terao|teria|havera|haveria|fara|farao|planeja|prepara|programa|agenda|pode|podera|deve|devera)(?:\s+(?!(?:e|mas|porem|contudo)\b)[a-z-]+){0,4}$/.test(before))continue;
  if(/\b(?:pode|podera|poderia|deve|devera|deveria|quer|pretende|tenta|busca|sonha|precisa|precisara|vai|iria|sera|seria|tera|terao|teria|havera|haveria|fara|farao)(?:\s+(?:ser|ter|se|tornar|sagrar|voltar|cair|conquistar|garantir|receber|levantar|o|a|um|uma|grande)){0,5}$/.test(before))continue;
  if(/\b(?:se|caso)\b.{0,80}\b(?:vencer|ganhar|empatar|perder|derrotar|tropecar|pontuar|confirmar|conseguir)\b.{0,30}$/.test(before))continue;
  if(/^\s+(?:se|caso|em caso de|desde que|a depender|virtual|virtualmente|provisorio|provisoria|moral|simbolico|nas redes|em simulacao)\b/.test(after))continue;
  return true;
 }
 return false;
}
function historicalOutcomeYear(text,year){
 // A former title/decline is historical. A separate consequence such as
 // "é rebaixado e jogará a Série B em 2027" does not date the confirmed outcome.
 return [...text.matchAll(/\b(?:titulo|taca|trofeu|(?:(?:bi|tri|tetra|penta|hexa|hepta|octa|enea|deca))?campeao|(?:(?:bi|tri|tetra|penta|hexa|hepta|octa|enea|deca))?campea|rebaixado|rebaixada|rebaixamento)\b(?:\s+(?!(?:e|mas|porem|desde|apos|pela|pelo)\b)[a-z-]+){0,7}\s+((?:19|20)\d{2})\b/g)].some(match=>Number(match[1])<year);
}
function postRoundSignals(item,{retrospective,minor,corporate}){
 const title=plain(item?.title),brief=plain(item?.sourceBrief),year=new Date(item?.publishedAt).getUTCFullYear();
 const historicYears=historicalOutcomeYear(title,year);
 const oldBriefTitle=historicalOutcomeYear(brief,year);
 const historical=retrospective||historicYears||oldBriefTitle||/\b(?:ex-campea|ex-campeao|ex campea|ex campeao|nostalgia|nostalgico|homenagem|aniversario|relembra|recorda)\b/.test(title);
 const speculative=/\?|\b(?:boatos?|fake news|noticias? fals[ao]s?|rumores?|possibilidade|especulacao|hipotese|simulacao|projecao|previsao)\b/i.test(fold(item?.title));
 const nonSportTitle=/\b(?:cidadao|cidadania|honoris causa|doutor|honorari[oa])\b/.test(title);
 if(historical||speculative||minor||corporate||nonSportTitle)return null;
 const briefHistorical=historicalOutcomeYear(brief,year)||/\b(?:relembra|relembre|recorda|homenagem|aniversario|ex-campeao|ex campeao)\b/.test(brief);
 // A supplied publication excerpt can explain an actual celebration headline.
 // This identifies coverage of the champion; it does not date the title win.
 const celebration=affirmativeOutcome(title,/\b(?:festeja|festejou|celebra|celebrou|comemora|comemorou)\b/)&&/\b(?:torcida|maracana)\b/.test(title)&&!briefHistorical&&affirmativeOutcome(brief,/\b(?:conseguiu (?:celebrar|festejar|comemorar) (?:o )?titulo|(?:entrega|levantamento|recebimento) d[ao] (?:taca|trofeu)|(?:recebe|recebeu|levanta|levantou|ergue|ergueu) (?:a |o )?(?:taca|trofeu)|(?:festa|celebracao) (?:pelo|do|de) (?:(?:primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|oitavo|nono|decimo|\d+o?) )?titulo)\b/);
 const champion=celebration||affirmativeOutcome(title,/\b(?:(?:e|foi|se torna|se tornou|se sagra|se sagrou) (?:o |a )?(?:(?:bi|tri|tetra|penta|hexa|hepta|octa|enea|deca))?(?:campeao|campea)|(?:conquista|conquistou|garante|garantiu|fatura|faturou|levanta|levantou|ergue|ergueu) (?:o |a )?(?:titulo|taca|trofeu)|(?:celebra|celebrou|comemora|comemorou|festeja|festejou) (?:o |a )?(?:titulo|conquista|taca)|(?:festa|entrega|levantamento|celebracao) (?:d[aoe] )?(?:taca|titulo|trofeu))\b/);
 const relegation=affirmativeOutcome(title,/\b(?:(?:e|foi|esta) (?:o |a )?(?:rebaixado|rebaixada)|(?:cai|caiu|volta|voltou|retorna|retornou|desce|desceu) (?:(?:para|a|pra) )?(?:a )?serie b|(?:tem|teve) (?:a )?queda (?:confirmada|decretada)|rebaixamento (?:(?:e|foi) )?(?:confirmado|decretado)|(?:confirma|confirmou|decreta|decretou) (?:o )?rebaixamento)\b/);
 if(champion)return 'champion';
 if(relegation)return 'relegation';
 // A recent preview is relevant coverage, never proof of a title or a result.
 const cup=/\bcopa do brasil\b/.test(title+' '+brief)||/\/copa-do-brasil\//.test(newsSourceKey(item));
 const decided=/\b(?:vence|venceu|derrotou|derrota (?:o|a)|goleia|goleou|empata|empatou|foi eliminado|e eliminado|conquistou|ganhou|(?:e|foi|se torna|se sagrou) (?:o |a )?(?:campeao|campea|rebaixado|rebaixada))\b/.test(title);
 const preview=/\b(?:onde assistir|horario|escalacoes|provaveis|guia|previa|pre-jogo|pre jogo|se enfrentam|enfrenta|decidem|duelo decisivo|ingressos para)\b|\b(?:disputa|joga|jogam|decide)\b.{0,30}\b(?:final|semifinal|titulo|vaga)\b/.test(title);
 if(cup&&!decided&&preview&&/\b(?:final|semifinal|semifinais|decidem|duelo decisivo)\b|\bdecisao d[ao] (?:copa(?: do brasil)?|competicao|torneio)\b/.test(title))return 'cup-preview';
 return null;
}
function flags(item){
 const title=plain(item?.title),brief=plain(item?.sourceBrief),politics=has(title,/\b(?:bolsonaro|bolsonarismo|lula|governo federal|presidente da republica|eleicoes presidenciais|campanha eleitoral)\b/);
 const actor=subject(item,'market'),actorPosition=actor?brief.indexOf(actor):-1,rolePrefix=/^(?:novo |nova |o |a |ex-)?(?:diretor(?: executivo| de futebol)?|executivo(?: de futebol)?|dirigente|presidente|vice-presidente)\b/;
 const offFieldRole=actorPosition>0&&actorPosition<120&&rolePrefix.test(brief)&&!has(brief.slice(0,actorPosition),/\b(?:disse|afirma|afirmou|relata|confirma|anuncia|avalia)\b/);
 const corporate=offFieldRole||has(title,/\b(?:balancete|balanco financeiro|orcamento|superavit|faturamento|conselho deliberativo|estatuto|eleicao|patrocinador|reestruturacao|estruturar o futebol|estrutura do futebol|montagem da diretoria|recuperacao judicial|dividas?|manter investimento|investimento financeiro|projeto comunidade|fundacao)\b/)||has(title,/\bcargo\b/)&&!has(title,/\b(?:tecnico|treinador|comando)\b/);
 const retrospective=has(title,/\b(?:ha (?:\d+|dez|vinte|trinta) anos|aniversario (?:da |de )?(?:morte|falecimento)|relembre|homenagens?|homenageia|homenageiam|lamenta|lamentam|reagem?|repercussao|repercute|repercutem|repercutiu|se despede de|se despedem de)\b/);
 const background=has(title,/^(?:conheca|entenda|saiba)\b|\b(?:ainda suspenso|teve apelido inspirado|curiosidade|cartola|cartoleiro|fantasy|dicas de apostas)\b/);
 const minor=has(title,/\b(?:feminino|feminina|femininas|femininos|sub-?\d{2}|categorias de base|futebol de base|futebol amador)\b/);
 const denial=has(title,/\b(?:boato|boatos|fake news|noticia falsa|noticias falsas|desmente|desmentiu|nega|negou|descarta|descartou|desmentido)\b/);
 const death=has(title,/\b(?:morre|morreu|falece|faleceu|morto|morta|obito|morte|falecimento)\b/)&&!denial&&!has(title,/\b(?:nao|nunca) (?:morreu|morre|faleceu|esta mort[oa])\b|\bmorre(?:u)? (?:na praia|de (?:amor|amores|rir|inveja))\b|\bgrupo da morte\b/);
 const antidoping=has(title,/\b(?:antidoping|doping)\b/)&&has(title,/\b(?:positiv[oa]|flagrad[oa]|detectad[oa]|resultado analitico adverso|julgamento|notificad[oa])\b/)&&!denial&&!has(title,/\b(?:nao|nunca|sem)\b.{0,32}\b(?:doping|antidoping|positivo|flagrado)\b/);
 const uncertain=has(title,/\b(?:pode|podera|poderia|possivel|possibilidade|especulacao|rumor|rumores|sondagem|sonda|interesse|interessa|mapeia|risco de|teme)\b/);
 const sanction=has(title,/\b(?:punido|punida|punicao confirmada|perde pontos|suspensao aplicada|suspenso por|banido|condenado|transfer bans?)\b/)&&!denial&&(!uncertain||has(title,/\b(?:sofre|sofreu|recebe|recebeu)\b.{0,35}\b(?:punicao|transfer bans?)\b/))&&!has(title,/\b(?:nao|sem)\b.{0,24}\b(?:punicao|suspensao|perde pontos|transfer ban)\b/);
 const injury=has(title,/\b(?:rompe (?:o |os )?(?:ligamento|tendao)|ruptura|fratura|lesao grave|fora da temporada|sera operado|passa por cirurgia)\b/)&&!denial&&!uncertain;
 const postRoundKind=postRoundSignals(item,{retrospective,minor,corporate});
 const decisive=postRoundKind==='champion'||postRoundKind==='relegation'||affirmativeOutcome(title,/\b(?:(?:e|foi|esta) (?:o |a )?(?:eliminado|eliminada)|eliminacao confirmada)\b/)&&!denial&&!uncertain;
 const qualification=has(title,/\b(?:garante vaga|se classifica|vai a final|avanca a final|finalista)\b/)&&!denial&&!uncertain;
 const titleStakes=has(title,/\b(?:decide (?:o )?futuro|garantir (?:a )?permanencia|libertadores ou serie b|pode perder pontos|risco de rebaixamento)\b|\b(?:ultima rodada|rodada final)\b.{0,70}\b(?:rebaixamento|permanencia|vaga|libertadores|titulo)\b/)&&has(title,/\b(?:brasileirao|serie a|serie b|libertadores|rebaixamento|permanencia|pontos|rodada)\b/);
 const suppliedStakes=has(title,/\b(?:milagre|cumprir tabela|ultima rodada|rodada final|reta final)\b/)&&has(brief,/\b(?:vaga direta|vaga na|classificacao|permanencia|rebaixamento|queda para serie b|tudo ou nada|define (?:o )?(?:proprio )?futuro|precisa vencer)\b/);
 // Sporting preparation is useful ahead of an international match; transport,
 // hotel trivia and executive business alone do not turn into a match preview.
 const continentalPreparation=!corporate&&!politics&&!retrospective&&!uncertain&&has(title,/\b(?:intercontinental|mundial de clubes)\b/)&&has(title,/\b(?:preparacao|treina|treinos?|inicia atividades|retoma atividades|programacao de treinos|convocados|inscritos|relacionados|escalacao|elenco confirmado)\b/);
 const stakes=(titleStakes||suppliedStakes||continentalPreparation)&&((item?.clubIds||[]).length>0||has(title,/\b(?:brasileirao|serie a|serie b|libertadores)\b/));
 const departure=has(title,/\b(?:rescinde|rescisao|dispensa|vendido|empresta|emprestimo|nao permanece|nao fica)\b/)&&has(title,/\b(?:contrato|jogador|atleta|goleiro|atacante|volante|zagueiro|lateral|meia|temporada|mercado|20\d{2})\b/)&&!has(title,/\b(?:presidente|diretor|dirigente|executivo|conselheiro)\b|\bnao fica (?:sem|quieto|parado|atras)\b/);
 const marketSpeculative=has(title,/\b(?:tenta|encaminha|negocia|negociacao|sonda|sondagem|sondagens|interesse|interessa|oferecido|mira|pretende contratar|quer contratar)\b/);
 const market=departure||marketSpeculative||has(title,/\b(?:contrata|contratacao|acerta|assina com|anuncia reforco|fecha com|renova|renovacao)\b/);
 const result=has(title,/\b(?:vence|venceu|derrotou|derrota (?:o|a)|goleia|goleou|empata|empatou|artilheiros?|artilharias?|recorde de gols|estabelece recorde|ultima meta|top 10 mundial)\b/);
 let kind='routine',importance=20;
 if(death){kind='death';importance=100;}
 else if(antidoping){kind='antidoping';importance=98;}
 else if(sanction){kind='sanction';importance=90;}
 else if(injury){kind='injury';importance=84;}
 else if(decisive){kind='decisive';importance=82;}
 else if(stakes||postRoundKind==='cup-preview'){kind='stakes';importance=78;}
 else if(qualification){kind='qualification';importance=65;}
 else if(market){kind='market';importance=uncertain||marketSpeculative||denial?35:74;}
 else if(result){kind='performance';importance=52;}
 return{title,kind,importance,politics,corporate,retrospective,background,minor,denial,postRoundKind,continentalPreparation};
}
export function getNewsImpact(item,{now=Date.now()}={}){
 const at=clock(now),stamp=Date.parse(item?.publishedAt),current=Number.isFinite(stamp)&&stamp>=at-WINDOW&&stamp<=at+SKEW,info=flags(item);
 const football=item?.topic==='futebol'||item?.topic==='palmeiras';
 const ageHours=current?Math.max(0,(at-stamp)/3600000):Infinity;
 const stalePreview=info.kind==='stakes'&&ageHours>48,corporateOnly=info.corporate&&info.importance<78,backgroundOnly=info.background&&info.kind!=='stakes',lowPriority=info.politics||corporateOnly||info.retrospective||backgroundOnly||stalePreview;
 const score=current?info.importance+(football?12:0)+((item?.clubIds||[]).length?4:0)-Math.min(75,ageHours*.45)-(info.minor?27:0)-(info.politics?120:0)-(corporateOnly?40:0)-(info.retrospective?32:0)-(backgroundOnly?28:0)-(stalePreview?50:0):-Infinity;
 const postRoundKind=current&&football&&!lowPriority?info.postRoundKind:null;
 return{score,importance:info.importance,kind:info.kind,current,lowPriority,minor:info.minor,postRoundKind};
}
export function scoreNewsImpact(item,options){return getNewsImpact(item,options).score;}
/** Sporting follow-up only; this never certifies a lineup or a result. */
export function isContinentalPreparation(item,options){const info=getNewsImpact(item,options);return info.current&&!info.lowPriority&&['futebol','palmeiras'].includes(item?.topic)&&flags(item).continentalPreparation;}
/** Retention is based on severity, while ordering also decays with age. */
export function isImportantImpact(item,options){const info=getNewsImpact(item,options);return ['futebol','palmeiras'].includes(item?.topic)&&info.current&&info.importance>=80&&!info.lowPriority;}
const IMPACT_HOLD=48*3600000;
function holdTimestamp(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))return NaN;
 const stamp=Date.parse(value);return Number.isFinite(stamp)&&new Date(stamp).toISOString().replace('.000Z','Z')===value.replace('.000Z','Z')?stamp:NaN;
}
/** Hold timestamps describe the first selection, never the latest collection.
 * Expired timestamps remain readable history. A zero-length interval is closed
 * history after a source correction; it can never reserve a headline slot. */
export function validateImpactHold(item,{now=Date.now(),activeOnly=false}={}){
 const at=Number(now),published=holdTimestamp(item?.publishedAt),started=holdTimestamp(item?.impactStartedAt),until=holdTimestamp(item?.impactUntil);
 if(!Number.isFinite(at)||!newsSourceKey(item)||![published,started,until].every(Number.isFinite)||published>started||started>at+SKEW||until<started||until>started+IMPACT_HOLD||until>published+WINDOW||!isImportantImpact(item,{now:at})||activeOnly&&(until<=at||until===started))return null;
 return{startedAt:new Date(started).toISOString(),until:new Date(until).toISOString()};
}
/** Copy only validated public metadata; this helper never starts or extends it. */
export function getImpactHoldMetadata(item,options){
 const hold=validateImpactHold(item,options);return hold?{impactStartedAt:hold.startedAt,impactUntil:hold.until}:{};
}
const namesToSkip=new Set('segundo ge imprensa internacional nacional brasil futebol brasileiro brasileira clube jogadores jogador atacante atleta idolo tecnico morre morreu morte morto falece falecido obito caso antidoping doping positivo palmeiras flamengo fluminense botafogo vasco gama sao paulo santos corinthians cruzeiro atletico gremio inter bahia vitoria remo coritiba chapecoense mirassol bragantino libertadores conmebol fifa uefa copa brasileirao boston city torcedores homenagens relembre recorde veja ex'.split(' '));
function subject(item,kind){
 const title=String(item?.title||''),noun=kind==='death'?'(?:morte|falecimento|óbito|obito)':'(?:doping|antidoping)';
 const name='[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\\p{L}’-]+(?:\\s+(?:(?:da|de|do|dos|das)\\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\\p{L}’-]+){0,3}';
 const after=new RegExp('\\b'+noun+'\\s+d[eo]\\s+('+name+')','u').exec(title)?.[1]||(kind==='death'?new RegExp('(?:^|\\s)(?:Morre|Morreu|Falece|Faleceu)\\s+('+name+')','u').exec(title)?.[1]:'');
 if(after&&!namesToSkip.has(plain(after)))return plain(after);
 const names=(title.match(/\b[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\p{L}’-]+/gu)||[]).map(plain).filter(name=>name&&!namesToSkip.has(name));
 return names[0]||'';
}
/** Group follow-up coverage of one identified severe event, not all club news. */
export function impactEventKey(item){
 const info=flags(item),key=newsSourceKey(item)||String(item?.id||'');
 if(['death','antidoping','sanction','injury'].includes(info.kind)){
  const person=subject(item,info.kind);if(person)return info.kind+':'+person;
 }
 return 'article:'+key;
}
