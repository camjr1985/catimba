'use strict';
const assert=require('node:assert/strict'),{parseOfficialBordero:parse,amount}=require('./scripts/parse-official-bordero.cjs'),{allowedDocument,enrich}=require('./scripts/update-bordero-values.cjs');
// Small synthetic layouts with independently checked facts from the official FAF and FPF PDFs.
const faf={competition:'amazonense',season:'2026',home:'Nacional-AM',away:'Amazonas',homeUF:'AM',awayUF:'AM',matchDate:'2026-03-21',sourceName:'Federação Amazonense de Futebol',documentUrl:'https://www.fafamazonas.com.br/site/arquivos/imagens/bordero/20260330174918boletim__amazonense_serie_a_2026_21.pdf'};
const a='BOLETIM FINANCEIRO\nNACIONAL  x  AMAZONAS    ESTÁDIO\nData: 21/03/2026\nCAMPEONATO AMAZONENSE SÉRIE A 2026\nLOCALIDADE  CARGA  DEVOLVIDOS  UTILIZADOS  PREÇO  ARRECADAÇÃO\nTOTAIS  2906  0  2906  R$ 41.260,00\nB1 - Aluguéis e seguros\nRENDA LÍQUIDA (RECEITA - DESPESA) R$ -66.121,39';
const fpf={...faf,competition:'paulista-a2',home:'Juventus-SP',away:'Taubaté',homeUF:'SP',awayUF:'SP',matchDate:'2026-01-21',sourceName:'Federação Paulista de Futebol',documentUrl:'https://conteudo.fpf.org.br/Competicoes/2026/4474/boletins-financeiros/25/boletins/25.pdf?v=410fb0b4-9e71-4f57-8fa2-ebadf0b8a19f'};
const b='BOLETIM FINANCEIRO\nData: 21/01/2026\nJogo: Juventus x Taubaté\nCompetição: Paulista - A2- Profissional\nLOCALIDADES A VENDA DEVOLVIDOS VENDIDOS PREÇO ARRECADAÇÃO\nTOTAIS 775 0 775 R$ 23.620,00\nB1 - ALUGUÉIS E SEGUROS\nSeguro Público Pagante - FPF R$ 7,75\n5% INSS Renda Bruta R$ 1.181,00\fRENDA LÍQUIDA (RECEITA - DESPESA) R$ 1.228,85';
const one=parse(a,faf),two=parse(b,fpf);assert.equal(one.totalAttendance,2906);assert.equal(one.paidAttendance,null);assert.equal(one.grossRevenueBRL,41260);assert.equal(one.netRevenue,-66121.39);assert.equal(one.stadiumCapacity,null);
assert.equal(two.ticketsSold,775);assert.equal(two.totalAttendance,null);assert.equal(two.paidAttendance,null);assert.equal(two.grossRevenueBRL,23620);assert.equal(two.netRevenue,1228.85);assert.equal(two.evidencePages.netRevenue,2);
for(const patch of [{home:'Amazonas',away:'Nacional-AM'},{home:'Nacional de Patos'},{matchDate:'2026-03-22'},{competition:'paulista-a2'}])assert.throws(()=>parse(a,{...faf,...patch}));
assert.throws(()=>parse(a.replace('2906  0  2906','2906  0  2905').replace(/RENDA LÍQUIDA.*/,''),faf));
assert.throws(()=>parse(a+'\nRENDA BRUTA R$ 1,00',faf));
assert.equal(parse(a+'\nCapacidade do estádio: 10000\nCapacidade liberada para o jogo: 5000',faf).matchCapacity,5000);
assert.equal(amount('1.234,56'),1234.56);assert.equal(amount('1,234.56'),null);
assert.equal(parse(b.replace('775 0 775','0 0 0').replace('23.620,00','0,00'),fpf).ticketsSold,0);
for(const url of ['http://conteudo.cbf.com.br/sumulas/2026/142371b.pdf','https://conteudo.cbf.com.br.evil.test/sumulas/2026/142371b.pdf','https://127.0.0.1/report.pdf','https://conteudo.cbf.com.br:8443/sumulas/2026/142371b.pdf'])assert.equal(allowedDocument({...faf,sourceName:'CBF',documentUrl:url}),false);
assert.equal(allowedDocument(faf),true);assert.equal(allowedDocument(fpf),true);
(async()=>{
 const now=Date.parse('2026-12-09T19:00Z'),seed={version:1,updatedAt:'2026-11-30T00:00Z',items:[{...faf,...one},fpf]},before=JSON.stringify(seed);let calls=0;
 const result=await enrich([seed],{now,maxPdfs:1,read:async()=>{calls++;throw Error('offline');}});
 assert.equal(calls,1);assert.equal(JSON.stringify(seed),before);assert.equal(result.outputs[0].items[0].grossRevenueBRL,41260);assert.equal(result.outputs[0].updatedAt,seed.updatedAt);
 assert.equal(result.outputs[0].financialCoverage.failed,1);assert.equal(result.outputs[0].items[0].financialCheckStatus,'unavailable-or-unsupported');
 const retry=await enrich(result.outputs,{now:now+1000,maxPdfs:1,read:async()=>{calls++;return two;}});assert.equal(retry.report.attempted,1);assert.equal(retry.outputs[0].items[1].ticketsSold,775);
 const blocked=await enrich([{...seed,items:[{...faf,...one,financialCheckedAt:new Date(now).toISOString(),financialCheckStatus:'parsed'}]}],{now:now+1000,read:async()=>{throw Error('must not fetch cached PDF');}});assert.equal(blocked.report.attempted,0);
 console.log('OK official PDF identities, independent sold/attendance/capacity, gross/net, genuine zero, malicious URLs, bounded work, cooldown and preserved evidence on failure');
})().catch(e=>{console.error(e);process.exitCode=1;});
