// Official federation identities and competition links checked on 2026-11-30.
// Links are consultation entry points. They do not imply that a match borderô exists.
const rows=[
  ['AC','Acre','norte','Federação de Futebol do Acre','https://ffac.com.br/','https://ffac.com.br/competicoes','Campeonato Acreano'],
  ['AP','Amapá','norte','Federação Amapaense de Futebol','https://fafamapa.com.br/','https://fafamapa.com.br/','Campeonato Amapaense'],
  ['AM','Amazonas','norte','Federação Amazonense de Futebol','https://www.fafamazonas.com.br/site/','https://www.fafamazonas.com.br/site/wap/campeonatos/','Campeonato Amazonense'],
  ['PA','Pará','norte','Federação Paraense de Futebol','https://www.fpfpara.com.br/','https://www.fpfpara.com.br/','Campeonato Paraense'],
  ['RO','Rondônia','norte','Federação de Futebol do Estado de Rondônia','https://www.ffer.com.br/','https://www.ffer.com.br/Publicacao.aspx?id=178274','Campeonato Rondoniense'],
  ['RR','Roraima','norte','Federação Roraimense de Futebol','https://www.futebolroraimense.com.br/','https://www.futebolroraimense.com.br/competi%C3%A7%C3%B5es','Campeonato Roraimense'],
  ['TO','Tocantins','norte','Federação Tocantinense de Futebol','https://ftf.org.br/','https://ftf.org.br/','Campeonato Tocantinense'],
  ['AL','Alagoas','nordeste','Federação Alagoana de Futebol','https://www.fafalagoas.com.br/','https://www.fafalagoas.com.br/competicoes','Campeonato Alagoano'],
  ['BA','Bahia','nordeste','Federação Bahiana de Futebol','https://www.fbf.org.br/','https://www.fbf.org.br/competicoes/1','Campeonato Baiano'],
  ['CE','Ceará','nordeste','Federação Cearense de Futebol','https://www.futebolcearense.com.br/','https://www.futebolcearense.com.br/2023/homepage.asp','Campeonato Cearense'],
  ['MA','Maranhão','nordeste','Federação Maranhense de Futebol','https://futebolmaranhense.com.br/','https://futebolmaranhense.com.br/competicoes/','Campeonato Maranhense'],
  ['PB','Paraíba','nordeste','Federação Paraibana de Futebol','https://federacaopbfutebol.com.br/','https://federacaopbfutebol.com.br/competicoes/campeonatos','Campeonato Paraibano'],
  ['PE','Pernambuco','nordeste','Federação Pernambucana de Futebol','https://www.fpf-pe.com.br/','https://www.fpf-pe.com.br/pt/competicoes','Campeonato Pernambucano'],
  ['PI','Piauí','nordeste','Federação de Futebol do Piauí','https://www.ffp-pi.com.br/','https://www.ffp-pi.com.br/competicoes/','Campeonato Piauiense'],
  ['RN','Rio Grande do Norte','nordeste','Federação Norte-rio-grandense de Futebol','https://fnf.org.br/','https://fnf.org.br/categorias','Campeonato Potiguar'],
  ['SE','Sergipe','nordeste','Federação Sergipana de Futebol','https://fsf-se.com.br/','https://fsf-se.com.br/','Campeonato Sergipano'],
  ['DF','Distrito Federal','centro-oeste','Federação de Futebol do Distrito Federal','https://ffdf.com.br/pt/home/','https://ffdf.com.br/pt/competicoes','Campeonato Brasiliense'],
  ['GO','Goiás','centro-oeste','Federação Goiana de Futebol','https://www.fgf.esp.br/','https://www.fgf.esp.br/pt/competicoes','Campeonato Goiano'],
  ['MT','Mato Grosso','centro-oeste','Federação Mato-grossense de Futebol','https://fmfmt.com.br/','https://fmfmt.com.br/pt/competicoes','Campeonato Mato-grossense'],
  ['MS','Mato Grosso do Sul','centro-oeste','Federação de Futebol de Mato Grosso do Sul','https://futebolms.com.br/','https://futebolms.com.br/','Campeonato Sul-mato-grossense'],
  ['ES','Espírito Santo','sudeste','Federação de Futebol do Estado do Espírito Santo','https://futebolcapixaba.com/','https://futebolcapixaba.com/','Campeonato Capixaba'],
  ['MG','Minas Gerais','sudeste','Federação Mineira de Futebol','https://www.fmf.com.br/','https://www.fmf.com.br/Competicoes/ProxJogos.aspx?d=1','Campeonato Mineiro','bra.camp.mineiro'],
  ['RJ','Rio de Janeiro','sudeste','Federação de Futebol do Estado do Rio de Janeiro','https://www.fferj.com.br/','https://ferj360.azurewebsites.net/futebolcarioca/competicoes.php','Campeonato Carioca','bra.camp.carioca'],
  ['SP','São Paulo','sudeste','Federação Paulista de Futebol','https://www.futebolpaulista.com.br/','https://www.futebolpaulista.com.br/','Campeonato Paulista','bra.camp.paulista'],
  ['PR','Paraná','sul','Federação Paranaense de Futebol','https://federacaopr.com.br/','https://federacaopr.com.br/campeonato/profissional/','Campeonato Paranaense'],
  ['RS','Rio Grande do Sul','sul','Federação Gaúcha de Futebol','https://fgf.com.br/','https://fgf.com.br/competicoes/profissional/23','Campeonato Gaúcho','bra.camp.gaucho'],
  ['SC','Santa Catarina','sul','Federação Catarinense de Futebol','https://fcf.com.br/','https://fcf.com.br/competicoes/profissionais/','Campeonato Catarinense']
];
const editionLinks={
  AM:{'2026':'https://www.fafamazonas.com.br/site/campeonato/campeonato-amazonense-serie-a-2026/4/'},
  PA:{'2026':'https://www.fpfpara.com.br/competicao/95'},
  AL:{'2026':'https://www.fafalagoas.com.br/tabela?ID=1633'},
  MA:{'2026':'https://futebolmaranhense.com.br/competicoes/tabela/1655'},
  RJ:{'2027':'https://www.fferj.com.br/campeonatos/estadual/profissional/serie-a?genero=MASCULINO'}
};
export const BRAZIL_FEDERATIONS=Object.freeze(rows.map(([uf,state,region,name,officialUrl,standingsUrl,competitionLabel,espnLeague=null])=>Object.freeze({uf,state,region,name,officialUrl,standingsUrl,competitionLabel,espnLeague,verifiedAt:'2026-11-30',standingsBySeason:Object.freeze(editionLinks[uf]||{})})));
const byUF=new Map(BRAZIL_FEDERATIONS.map(row=>[row.uf,row]));
export function getFederation(uf){return typeof uf==='string'?byUF.get(uf.toUpperCase())||null:null;}
export function getFederationsByRegion(region=''){return BRAZIL_FEDERATIONS.filter(row=>!region||row.region===region);}
const series=new Map([['brasileirao','a'],['serie-a','a'],['serie-b','b'],['serie-c','c'],['serie-d','d'],['brasileirao-b','b'],['brasileirao-c','c'],['brasileirao-d','d']]);
export function officialBrazilSeriesUrl(competition,season){
  const division=series.get(competition),year=String(season??'');
  return division&&/^202[567]$/.test(year)?`https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-${division}/${year}`:null;
}
/** Only registry URLs are emitted. Never labels an unidentified document as a match borderô. */
export function getOfficialFootballLinks({competition='',season='2026',uf='',region=''}={}){
  const links=[],national=officialBrazilSeriesUrl(competition,season);
  if(national)links.push({label:`Tabela e documentos · CBF Série ${series.get(competition).toUpperCase()} ${season}`,url:national,kind:'competition',sourceName:'CBF'});
  const federation=getFederation(uf);
  for(const row of federation?[federation]:region?getFederationsByRegion(region):[]){
    const edition=row.standingsBySeason[String(season)];
    links.push({label:edition?`${row.competitionLabel} ${season} · fonte oficial`:`Competições oficiais · ${row.state}`,url:edition||row.standingsUrl,kind:'federation',sourceName:row.name,uf:row.uf});
  }
  return links;
}
