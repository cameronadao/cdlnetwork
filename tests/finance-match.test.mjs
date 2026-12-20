import test from 'node:test'
import assert from 'node:assert/strict'
import '../js/finance-match.js'
const b={today:'2026-12-20',flows:[],docs:[{kind:'advance',ref:'FAC-2026-0001',due:140001,date:'2026-12-12',job:'A',id:'B'}]}
const h=CDBMatch.template.join(';')+'\r\n'
const row='pi_A;2026-12-18;"Devis; FAC-2026-0001";1400,01;12,30;EUR;Succeeded'
const run=(s,book=b)=>CDBMatch.match(h+s,book,'Stripe')
test('CSV Stripe, décimales, frais et aucune écriture',()=>{
 const [x]=run(row)
 assert.equal(x.cents,140001);assert.equal(x.fee,1230);assert.equal(x.doc,'B')
 assert.equal(b.flows.length,0)
})
test('CSV Revolut et exclusion des transactions non confirmées',()=>{
 const csv='Transaction ID,Completed Date,Reference,Amount,Fee,Currency,State\nrev1,18/12/2026,FAC-2026-0001,1400.01,0,EUR,COMPLETED'
 assert.equal(CDBMatch.match(csv,b,'Virement Revolut')[0].date,'2026-12-18')
 for(const value of ['Pending','Failed','Refunded','Disputed','Created'])assert.ok(run(row.replace('Succeeded',value))[0].reason)
})
test('Doublons, montant partiel, devise et références ambiguës',()=>{
 assert.ok(run(row+'\n'+row).every(x=>x.reason))
 assert.ok(run(row+'\n'+row.replace('pi_A','pi_b')).every(x=>x.reason))
 assert.ok(run(row,{...b,flows:[{bank:'PI_A'}]})[0].reason)
 for(const [a,v] of [['EUR','USD'],['1400','1300'],['12,30','-1'],['Devis','FAC-2026-0002'],['12-18','12-31'],['12-18','02-31']])assert.ok(run(row.replace(a,v))[0].reason)
 assert.throws(()=>run(row+'"'))
 assert.throws(()=>CDBMatch.match(h.replace('ID','Date')+row,b,'Stripe'))
})
test('Indicateurs complémentaires de simulation, remboursement ou litige',()=>{
 for(const [key,v] of [['Livemode','false'],['Amount Refunded','40'],['Disputed','true']]){
  assert.ok(CDBMatch.match(h.trim()+';'+key+'\n'+row+';'+v,b,'Stripe')[0].reason)
 }
})
