'use strict';
const VERSION='official-pdf-1';
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const key=s=>fold(s).replace(/\b(?:S\.?A\.?F\.?|F\.?C\.?|C\.?R\.?|S\.?C\.?|S\.?E\.?)\b/g,'').replace(/[^A-Z0-9]/g,'');
function amount(raw){
 if(!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(raw))return null;
 const value=Number(raw.replace(/\./g,'').replace(',','.'));return Number.isSafeInteger(Math.round(value*100))&&Math.abs(value)<1e12?value:null;
}
function quantity(raw){if(!/^(?:\d{1,3}(?:\.\d{3})+|\d+)$/.test(raw))return null;const n=Number(raw.replace(/\./g,''));return Number.isSafeInteger(n)&&n>=0&&n<=1000000?n:null;}
function parseOfficialBordero(text,expected){
 if(typeof text!=='string'||text.length>500000||!expected||!/^20\d{2}-\d{2}-\d{2}$/.test(expected.matchDate||'')||!expected.matchDate.startsWith(String(expected.season)+'-'))throw Error('Invalid bounded report/identity.');
 const pages=text.split('\f'),header=fold(pages[0]).split(/\b(?:LOCALIDADES?|RECEITAS)\b/)[0],date=expected.matchDate.split('-').reverse().join('/');
 if(!header.includes('BOLETIM FINANCEIRO')||!header.includes(date))throw Error('PDF date or type differs from the identified match.');
 const expectedKey=(name,uf)=>key(String(name).replace(new RegExp(`[-–]${uf||'(?!)'}$`,'i'),''));
 const party=part=>key(part.trim().replace(/^JOGO\s*:\s*/,'').split(/\s{2,}/)[0]);
 const candidates=header.split('\n').map(line=>line.split(/\s+[X×]\s+/));
 const teamsMatch=candidates.some(parts=>parts.length===2&&party(parts[0])===expectedKey(expected.home,expected.homeUF)&&party(parts[1])===expectedKey(expected.away,expected.awayUF));
 if(!teamsMatch||key(expected.home)===key(expected.away))throw Error('PDF home/away identity not confirmed.');
 const marker={brasileirao:/SERIE A\b|\bBSA\b/,'serie-b':/SERIE B\b|\bBSB\b/,'serie-c':/SERIE C\b|\bBSC\b/,'serie-d':/SERIE D\b|\bBSD\b/,'copa-brasil':/COPA DO BRASIL/,amazonense:/AMAZONENSE/,'paulista-a2':/PAULISTA\s*-?\s*A2/}[expected.competition];
 if(!marker||!marker.test(header))throw Error('Competition not confirmed by the financial document.');
 const values={totalAttendance:null,paidAttendance:null,ticketsSold:null,stadiumCapacity:null,matchCapacity:null,grossRevenueBRL:null,netRevenue:null,currency:'BRL'},evidence={};
 function set(field,value,page){if(value===null)return;if(values[field]!==null&&values[field]!==value)throw Error('Conflicting financial values in the PDF.');values[field]=value;evidence[field]=page;}
 for(const [index,page] of pages.entries()){
  const lines=fold(page).split('\n');
  for(const line of lines){
   const m=line.match(/R\$\s*(-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})(?!\d)/),money=m?amount(m[1]):null;
   if(/^\s*RENDA\s+BRUTA\b/.test(line)&&money!==null)set('grossRevenueBRL',money,index+1);
   if(/^\s*RENDA\s+LIQUIDA\b/.test(line)&&money!==null)set('netRevenue',money,index+1);
   const definitions=[['totalAttendance',/^(?:\s*TOTAL\s+(?:DE\s+)?PUBLICO(?:\s+PRESENTE)?|\s*PUBLICO\s+TOTAL)\b/],['paidAttendance',/^\s*(?:TOTAL\s+)?PUBLICO\s+PAGANTE\b/],['stadiumCapacity',/CAPACIDADE\s+(?:TOTAL\s+)?DO\s+ESTADIO\b/],['matchCapacity',/CAPACIDADE\s+(?:LIBERADA|AUTORIZADA)\s+(?:PARA\s+O\s+JOGO|DA\s+PARTIDA)\b/],['ticketsSold',/^\s*(?:TOTAL\s+(?:DE\s+)?)?INGRESSOS\s+VENDIDOS\b/]];
   for(const [field,label] of definitions){const match=label.exec(line);if(!match||field==='totalAttendance'&&/PAGANTE/.test(line))continue;
    const tail=line.slice(match.index+match[0].length).split('R$')[0],tokens=tail.match(/\d[\d.]*/g)||[];
    // A three-column CBF total is printed as load, returned and used. Single labelled values are accepted directly.
    const nums=tokens.map(quantity);if(nums.length===1)set(field,nums[0],index+1);else if(nums.length===3&&nums.every(x=>x!==null)&&nums[0]-nums[1]===nums[2])set(field,nums[2],index+1);
   }
  }
  const receipts=fold(page).split(/B1\s*-|B1\s+|ALUGUEIS E SEGUROS/)[0];
  const totals=[...receipts.matchAll(/^\s*TOTAIS\s+(\d[\d.]*)\s+(\d[\d.]*)\s+(\d[\d.]*)\s+R\$\s*([\d.,]+)/gm)];
  for(const match of totals){const [load,returned,used]=match.slice(1,4).map(quantity),gross=amount(match[4]);
   if([load,returned,used].some(x=>x===null)||load-returned!==used||gross===null)continue;
   if(/\bVENDIDOS\b/.test(receipts))set('ticketsSold',used,index+1);
   if(expected.competition==='amazonense'&&/\bUTILIZADOS\b/.test(receipts))set('totalAttendance',used,index+1);
   set('grossRevenueBRL',gross,index+1);
  }
 }
 if(values.grossRevenueBRL!==null&&values.grossRevenueBRL<0)throw Error('Negative gross revenue.');
 if(values.totalAttendance!==null&&values.paidAttendance!==null&&values.paidAttendance>values.totalAttendance)throw Error('Paid attendance exceeds total.');
 if(values.grossRevenueBRL===null||![values.totalAttendance,values.paidAttendance,values.ticketsSold].some(value=>value!==null))throw Error('Unsupported or partial PDF; gross revenue and an explicit quantity are required.');
 return {...values,financialStatus:'parsed-official-pdf',parserVersion:VERSION,evidencePage:Math.min(...Object.values(evidence)),evidencePages:evidence,evidenceNote:expected.competition==='amazonense'?'Total de ingressos utilizados, incluindo gratuidades, conforme o boletim. Capacidade, vendidos e pagantes não são inferidos.':'Valores com rótulos explícitos no boletim; vendidos não são tratados como público presente.'};
}
module.exports={parseOfficialBordero,amount,quantity,VERSION};
