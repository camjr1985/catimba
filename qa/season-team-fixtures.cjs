'use strict';
const clone=value=>JSON.parse(JSON.stringify(value));
const OFFICIAL_WIDGET='https://widgets.sofascore.com/embed/unique-tournament/325/season/87678/topPlayers?numberOfTopPlayers=10&seasonPeriodType=overall&showCompetitionLogo=true&sortBy=rating&widgetTheme=light&widgetTitle=Top+players';
const ROLE_NAMES=['Goleiro','Lateral direito','Zagueiro um','Zagueiro dois','Lateral esquerdo','Volante','Meia um','Meia dois','Atacante um','Atacante dois','Atacante tres'];
function players(prefix='QA'){return ROLE_NAMES.map((role,index)=>({name:prefix+' '+role,club:'Clube QA '+(index+1)}));}
function record(participantId,prefix,revision=1){return{participantId,schemaVersion:1,formation:'4-3-3',players:players(prefix),revision,mutationId:'qa_mutation_'+participantId+'_'+revision,updatedAt:'2026-12-03T12:00:00.000Z'};}
function initialRecords(){return{carlinhos:record('carlinhos','Carlos QA'),tiba:record('tiba','Tiba QA')};}
module.exports={clone,OFFICIAL_WIDGET,ROLE_NAMES,players,record,initialRecords};
