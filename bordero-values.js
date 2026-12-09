// Financial quantities are separate facts. Missing values are never inferred from another field.
export const BORDEROS_FIELDS=Object.freeze(['totalAttendance','paidAttendance','ticketsSold','stadiumCapacity','matchCapacity']);
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000?value:null;
const money=(value,signed=false)=>typeof value==='number'&&Number.isFinite(value)&&(signed||value>=0)&&Math.abs(value)<=1e12&&Math.abs(value*100-Math.round(value*100))<0.0001?value:null;
export function normalizeBorderoValues(raw,{verified=false}={}){
 const values=Object.fromEntries(BORDEROS_FIELDS.map(field=>[field,verified?count(raw?.[field]):null]));
 if(values.totalAttendance!==null&&values.paidAttendance!==null&&values.paidAttendance>values.totalAttendance){values.totalAttendance=null;values.paidAttendance=null;}
 const currency=raw?.currency===undefined?'BRL':['BRL','EUR','GBP','USD'].includes(raw.currency)?raw.currency:null;
 const grossRevenue=verified&&currency?money(raw?.grossRevenue??(currency==='BRL'?raw?.grossRevenueBRL:null)):null;
 return {...values,currency,grossRevenue,netRevenue:verified&&currency?money(raw?.netRevenue,true):null,grossRevenueBRL:currency==='BRL'?grossRevenue:null};
}
export function borderoValueRows(raw){
 const values=normalizeBorderoValues(raw,{verified:['verified-official-pdf','parsed-official-pdf','official-attendance-only'].includes(raw?.financialStatus)});
 const n=value=>value===null?'Não informado pela fonte':new Intl.NumberFormat('pt-BR').format(value);
 const m=value=>value===null?raw?.sourceName==='UEFA'?'Não publicada pela UEFA':'Não informada pela fonte':new Intl.NumberFormat('pt-BR',{style:'currency',currency:values.currency}).format(value);
 return [['Público total',n(values.totalAttendance)],['Público pagante',n(values.paidAttendance)],['Ingressos vendidos',n(values.ticketsSold)],['Capacidade do estádio',n(values.stadiumCapacity)],['Capacidade liberada para o jogo',n(values.matchCapacity)],['Renda bruta',m(values.grossRevenue)],['Renda líquida',m(values.netRevenue)]];
}
