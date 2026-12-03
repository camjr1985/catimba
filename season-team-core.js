export const SEASON_TEAM_ROOM='brasileirao-2026';
export const SEASON_TEAM_PEOPLE=Object.freeze({carlinhos:'Carlinhos',tiba:'Tiba'});
export const SEASON_TEAM_FORMATIONS=Object.freeze({
 '4-3-3':Object.freeze([1,4,3,3]),'4-4-2':Object.freeze([1,4,4,2]),'3-5-2':Object.freeze([1,3,5,2])
});
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const integer=v=>Number.isSafeInteger(v)&&v>=0&&v<Number.MAX_SAFE_INTEGER;
const copy=v=>JSON.parse(JSON.stringify(v));
const fail=code=>Object.assign(new Error(code),{code});
const clean=v=>typeof v==='string'?v.trim().replace(/\s+/gu,' '):'';
const text=(v,max,empty=false)=>typeof v==='string'&&v.length<=max&&(empty||v.length>0)&&v===clean(v)&&!/[\u0000-\u001f\u007f<>]/u.test(v);
export function validSeasonIdentity(v){return record(v)&&typeof v.uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v.uid)&&own(SEASON_TEAM_PEOPLE,v.participantId);}
export function seasonTeamSlots(formation='4-3-3'){
 if(!own(SEASON_TEAM_FORMATIONS,formation))throw fail('invalid-selection');
 const rows=SEASON_TEAM_FORMATIONS[formation],labels=['Goleiro','Defensor','Meio-campista','Atacante'];let index=0;
 return rows.flatMap((count,row)=>Array.from({length:count},(_,column)=>({index:index++,row,column,label:row===0?'Goleiro':`${labels[row]} ${column+1}`})));
}
export function emptySeasonDraft(record=null){return {version:1,roomId:SEASON_TEAM_ROOM,baseRevision:record?.revision||0,generation:0,formation:record?.formation||'4-3-3',players:record?.players?copy(record.players):Array.from({length:11},()=>({name:'',club:''})),pending:null};}
export function seasonSelection(formation,players){
 if(!own(SEASON_TEAM_FORMATIONS,formation)||!Array.isArray(players)||players.length!==11)throw fail('invalid-selection');
 const normalized=players.map(player=>{if(!record(player)||Object.keys(player).some(k=>!['name','club'].includes(k)))throw fail('invalid-selection');const value={name:clean(player.name),club:clean(player.club)};if(!text(value.name,60)||!text(value.club,80,true))throw fail('invalid-selection');return value;});
 if(new Set(normalized.map(v=>v.name.toLocaleLowerCase('pt-BR'))).size!==11)throw fail('duplicate-player');
 return {formation,players:normalized};
}
export function validSeasonRecord(value,participant){
 try{
  if(!record(value)||Object.keys(value).length!==7||Object.keys(value).some(k=>!['participantId','schemaVersion','formation','players','revision','mutationId','updatedAt'].includes(k))||!own(SEASON_TEAM_PEOPLE,participant)||value.participantId!==participant||value.schemaVersion!==1||!integer(value.revision)||value.revision<1||typeof value.mutationId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(value.mutationId)||typeof value.updatedAt!=='string'||!Number.isFinite(Date.parse(value.updatedAt)))return false;
  const normalized=seasonSelection(value.formation,value.players);return normalized.players.every((player,index)=>player.name===value.players[index].name&&player.club===value.players[index].club);
 }catch{return false;}
}
export function seasonSnapshot(value){
 if(!record(value)||Object.keys(value).some(k=>!own(SEASON_TEAM_PEOPLE,k)))throw fail('invalid-server-data');
 const result={};for(const id of Object.keys(SEASON_TEAM_PEOPLE)){if(!own(value,id)||value[id]!==null&&!validSeasonRecord(value[id],id))throw fail('invalid-server-data');result[id]=value[id]===null?null:copy(value[id]);}return result;
}
export function seasonDraftChanged(draft,saved){
 const base=emptySeasonDraft(saved);return draft.formation!==base.formation||draft.players.some((player,index)=>player.name!==base.players[index].name||player.club!==base.players[index].club);
}
function validPending(v,generation){
 try{return record(v)&&Object.keys(v).every(k=>['expectedRevision','mutationId','formation','players','generation'].includes(k))&&integer(v.expectedRevision)&&integer(v.generation)&&v.generation<=generation&&typeof v.mutationId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(v.mutationId)&&Boolean(seasonSelection(v.formation,v.players));}catch{return false;}
}
export function validSeasonDraft(v){
 return record(v)&&Object.keys(v).every(k=>['version','roomId','baseRevision','generation','formation','players','pending'].includes(k))&&v.version===1&&v.roomId===SEASON_TEAM_ROOM&&integer(v.baseRevision)&&integer(v.generation)&&own(SEASON_TEAM_FORMATIONS,v.formation)&&Array.isArray(v.players)&&v.players.length===11&&v.players.every(p=>record(p)&&Object.keys(p).length===2&&typeof p.name==='string'&&p.name.length<=60&&typeof p.club==='string'&&p.club.length<=80&&!/[\u0000-\u001f\u007f]/u.test(p.name+p.club))&&(v.pending===null||validPending(v.pending,v.generation));
}
export function createSeasonDraftStore(storage){
 const available=storage&&typeof storage.getItem==='function'&&typeof storage.setItem==='function';
 const key=identity=>{if(!validSeasonIdentity(identity))throw fail('forbidden');return `catimba:season-team-draft:v1:${encodeURIComponent(identity.uid)}:${SEASON_TEAM_ROOM}:${identity.participantId}`;};
 return {
  read(identity){if(!available)return {draft:null,durable:false};try{const raw=storage.getItem(key(identity));if(raw===null)return{draft:null,durable:true};if(typeof raw!=='string'||raw.length>50000)throw fail('invalid-draft');const value=JSON.parse(raw);if(!validSeasonDraft(value))throw fail('invalid-draft');return{draft:copy(value),durable:true};}catch{return{draft:null,durable:false,invalid:true};}},
  write(identity,draft){if(!available||!validSeasonDraft(draft))return false;try{const encoded=JSON.stringify(draft);storage.setItem(key(identity),encoded);return storage.getItem(key(identity))===encoded;}catch{return false;}},
  clear(identity){if(!available)return false;try{const k=key(identity);if(typeof storage.removeItem!=='function')return false;storage.removeItem(k);return storage.getItem(k)===null;}catch{return false;}}
 };
}
export function newSeasonMutation(cryptoObject=globalThis.crypto){
 if(typeof cryptoObject?.randomUUID!=='function')throw fail('mutation-unavailable');return `selection_${cryptoObject.randomUUID().replace(/-/g,'')}`;
}
export function seasonErrorText(code){return ({'duplicate-player':'Escolha onze jogadores diferentes.','invalid-selection':'Preencha os onze nomes. Use até 60 caracteres no nome e 80 no clube.','conflict':'A seleção publicada mudou. Confira a versão online antes de salvar.','provider-timeout':'A confirmação demorou. Confira o envio ou tente novamente com o mesmo pedido.','forbidden':'Esta conta não pode editar esta seleção.','session-changed':'A conta mudou. Confira o acesso antes de continuar.','invalid-server-data':'Não foi possível conferir os dados publicados.','unavailable':'Não foi possível consultar o serviço agora.'})[code]||'Não foi possível concluir agora. Tente novamente.';}
