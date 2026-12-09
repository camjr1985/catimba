const assert=require('node:assert/strict');
(async()=>{
 const {normalizeBorderoValues:n,borderoValueRows:rows}=await import('./bordero-values.js');
 const v={financialStatus:'parsed-official-pdf',totalAttendance:100,paidAttendance:80,ticketsSold:90,stadiumCapacity:200,matchCapacity:150,grossRevenueBRL:1000,netRevenue:-20};
 assert.deepEqual(n(v,{verified:true}),{totalAttendance:100,paidAttendance:80,ticketsSold:90,stadiumCapacity:200,matchCapacity:150,currency:'BRL',grossRevenue:1000,netRevenue:-20,grossRevenueBRL:1000});
 assert.equal(n(v).totalAttendance,null);assert.equal(n({...v,paidAttendance:110},{verified:true}).totalAttendance,null);
 assert.equal(n({totalAttendance:0},{verified:true}).totalAttendance,0);assert.equal(n({totalAttendance:'0'},{verified:true}).totalAttendance,null);
 assert.equal(n({currency:'EUR',grossRevenue:100},{verified:true}).grossRevenueBRL,null);
 assert.equal(n({currency:'EUR',grossRevenue:100},{verified:true}).grossRevenue,100);
 assert.equal(n({totalAttendance:100},{verified:true}).ticketsSold,null);assert.equal(n({ticketsSold:100},{verified:true}).stadiumCapacity,null);
 assert.equal(rows(v).length,7);assert.ok(rows({}).every(row=>row[1].startsWith('Não informad')));
 console.log('OK 11 financial-field checks: independent quantities, unknown versus zero, currency, negative net and unverified inputs');
})().catch(e=>{console.error(e);process.exitCode=1;});
