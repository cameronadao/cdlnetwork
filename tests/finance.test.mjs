import {test} from 'node:test'
import assert from 'node:assert/strict'
import {schedule,rights,gate} from '../netlify/functions/_shared/finance-policy.mjs'
for(const deposit of [50,100])test('Verrou serveur '+deposit+' %',()=>{
 const net=280001,advance=Math.round(net*deposit/100)
 const parts=schedule({net,advance,balance:net-advance,deposit})
 assert.equal(parts.reduce((a,b)=>a+b),net)
 const b={jobs:{a:{parts,total:net,proof:'preuve'}},docs:[],flows:[],flags:{}}
 const check=a=>gate({stage:'Signé',testBilling:{test:{status:'paid'}}},a,rights(b,'a'))
 const start={action:'project',project:'En production'},deliver={action:'project',tasks:[{state:'Livré'}]}
 assert.throws(()=>check(start))
 b.flows.push({job:'a',type:'failed',cents:net})
 assert.throws(()=>check(start))
 b.flows.push({job:'a',type:'confirmed',cents:advance})
 check(start)
 assert.throws(()=>check(deliver))
 b.jobs.a.finished=true
 if(deposit===50){
  assert.throws(()=>check(deliver))
  assert.throws(()=>check({action:'save',stage:'Terminé'}))
  b.flows.push({job:'a',type:'confirmed',cents:net-advance})
 }
 check(deliver)
 b.flows.push({job:'a',type:'refund',cents:1})
 assert.throws(()=>check(deliver))
 assert.throws(()=>schedule({net,deposit:30}))
})
import {blank,change,documentData,finance,guard,info} from '../netlify/functions/_shared/finance.mjs'
import {FakeStore} from './helpers/fake-blobs.mjs'
import {pdfDoc} from '../netlify/functions/cdb-sales.mjs'
import '../js/finance.js'
import '../js/finance-export.js'
import {writeFileSync} from 'node:fs'
const id='a'.repeat(64),now=Date.parse('2026-12-20T12:00Z'),date='2026-12-20'
const r={id,revision:1,stage:'Signé',docs:[{kind:'Contrat',key:'k',ref:'CTR-ancien'},{kind:'Devis',ref:'DEV-ancien'}]}
const terms={payment:'Virement',discount:'Escompte test',penalty:'Pénalités test'}
const q={kind:'Contrat',date,client:'Client fictif',address:'Adresse test',email:'test@example.com',ref:'CTR-ancien',parent:'DEV-ancien',net:280001,advance:140001,balance:140000,deposit:50,lines:[{label:'Refonte',rate:[],qty:1,price:2850.01,sub:285001}],fixed:285001,rebate:5000,discountMode:'fixed'}
const bind={op:'bind',quote:q.parent,contract:q.ref,proof:'test',date,customerType:'Pro',siren:'123456782',confirm:true}
const flow={op:'confirmed',date,method:'Virement Revolut',bank:'abc',currency:'EUR',fee:10,cents:q.advance}
function setup(source=q){
 const b=blank()
 function act(a){return change(b,{...a,confirm:true},r,now,source)}
 function issue(d){act({op:'review',doc:d.id});return act({op:'issue',doc:d.id})}
 const first=issue(act(bind))
 return {b,act,issue,first}
}
test('Acompte, finalisation, facture finale, contestation, remboursement et avoir',async()=>{
 const {b,act,issue,first}=setup()
 assert.equal(first.ref,'FAC-2026-0001')
 assert.throws(()=>act({op:'finish'}))
 act({...flow,doc:first.id})
 assert.throws(()=>act({...flow,doc:first.id,bank:' ABC '}))
 const final=issue(act({op:'finish'}))
 assert.equal(final.ref,'FAC-2026-0002')
 assert.throws(()=>act({op:'delivery'}))
 assert.throws(()=>act({...flow,doc:final.id,cents:1}))
 act({...flow,doc:final.id,bank:'DEF',cents:q.balance})
 const parent=b.flows.at(-1).id
 assert.equal(rights(b,id).deliver,true)
 for(const op of ['accept','delivery'])issue(act({op,reason:'Test'}))
 const incident={...flow,doc:final.id,cents:q.balance,fee:0,parent}
 act({...incident,op:'dispute',bank:'DISP'})
 assert.equal(rights(b,id).deliver,false)
 act({...incident,op:'resolved',bank:'RES',parent:b.flows.at(-1).id})
 assert.equal(rights(b,id).deliver,true)
 const refund={...incident,op:'refund',bank:'RETURN',cents:10000}
 act(refund)
 assert.throws(()=>act({...refund,bank:'excess',cents:q.balance}))
 assert.equal(rights(b,id).deliver,false)
 const credit=issue(act({op:'credit',doc:final.id,cents:10000,reason:'Réduction après recette'}))
 assert.equal(credit.ref,'AVR-2026-0001')
 assert.equal(info(b,final,date).due,0)
 const view={...b,docs:b.docs.map(d=>info(b,d,date))},x=CDBFinance.report(view,{})
 assert.deepEqual([x.billed,x.received,x.fees,x.net,x.due],[270001,270001,20,269981,0])
 assert.equal(CDBFinance.report(view,{from:'2026-12-21'}).billed,0)
 assert.equal(CDBFinance.report(view,{client:'absent'}).received,0)
 const rows=CDBFinance.rows(view,x)
 assert.equal(rows.length,8+1)
 assert.match(await CDBExport.csv([['=danger']]).text(),/'=danger/)
 const excel=new Uint8Array(await CDBExport.xlsx(rows).arrayBuffer())
 assert.equal(excel[0],80)
 if(process.env.CDB_LOCAL_FIXTURES)writeFileSync(process.env.CDB_LOCAL_FIXTURES+'/finance.xlsx',excel)
 for(const d of b.docs){
  const pdf=Buffer.from(pdfDoc(documentData(b,d,date,terms)),'base64')
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-')
  if(process.env.CDB_LOCAL_FIXTURES)writeFileSync(process.env.CDB_LOCAL_FIXTURES+'/'+d.kind+'.pdf',pdf)
 }
})
test('Paiement intégral, échéance, règlement partiel et facture immuable',()=>{
 const {b,act,first}=setup({...q,advance:q.net,deposit:100,balance:0})
 assert.equal(info(b,first,'2026-12-21').status,'Échue et non réglée')
 const copy=structuredClone(first)
 act({...flow,doc:first.id,cents:100})
 assert.equal(info(b,first,date).status,'Partiellement réglée')
 assert.throws(()=>act({op:'issue',doc:first.id}))
 act({...flow,bank:'suite',doc:first.id,cents:q.net-100})
 act({op:'finish'})
 assert.equal(b.docs.length,1)
 assert.deepEqual(first,copy)
 assert.equal(rights(b,id).deliver,true)
})
test('Registre concurrent, contrôle de configuration, PDF archivé et verrou serveur',async()=>{
 const db=new FakeStore()
 db.set=db.setJSON.bind(db)
 await db.setJSON('lead/'+id,r);await db.setJSON('doc/'+id+'/k',{doc:q})
 const run=a=>finance(db,{id,...a},now,pdfDoc,'session-test')
 const prev=process.env.CDB_FINANCE_CONFIG
 try{
  delete process.env.CDB_FINANCE_CONFIG
  await assert.rejects(run({...bind,version:0,revision:1}))
  await assert.rejects(guard(db,r,{action:'project',project:'En production'}))
  process.env.CDB_FINANCE_CONFIG=JSON.stringify({...terms,enabled:true,siret:'98933709200013',identityVerified:true,reconciliationVerified:true,seriesVerified:true,eInvoicingChecked:true,franchise293B:true,noEarlyDiscount:true})
  const results=await Promise.allSettled([1,2].map(()=>run({...bind,version:0,revision:1})))
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  const doc=(await run({op:'list'})).docs[0].id
  await run({op:'review',doc,version:1,revision:2,confirm:true})
  await run({op:'issue',doc,version:2,revision:3,confirm:true})
  await assert.rejects(run({op:'issue',doc,version:2,revision:3,confirm:true}))
  const pdf=await run({op:'pdf',doc})
  assert.match(pdf.pdf,/^JVBER/)
  await run({...flow,doc,version:3,revision:4,confirm:true})
  const lead=await db.get('lead/'+id)
  await guard(db,lead,{action:'project',project:'En production'})
  await assert.rejects(guard(db,lead,{action:'save',stage:'Terminé'}))
  assert.deepEqual(await run({op:'pdf',doc}),pdf)
 }finally{if(prev===undefined)delete process.env.CDB_FINANCE_CONFIG;else process.env.CDB_FINANCE_CONFIG=prev}
})
import {commercialNumber} from '../netlify/functions/_shared/finance.mjs'
test('Séries commerciales concurrentes, aperçu sans écriture, année suivante',async()=>{
 const db=new FakeStore()
 assert.equal(await commercialNumber(db,'DEV',date,true),'DEV-2026-APERÇU')
 assert.equal(db.writes,0)
 const refs=await Promise.all([1,2,3].map(()=>commercialNumber(db,'DEV',date,false)))
 assert.deepEqual(refs.sort(),['DEV-2026-0001','DEV-2026-0002','DEV-2026-0003'])
 assert.equal(await commercialNumber(db,'CTR',date,false),'CTR-2026-0001')
 assert.equal(await commercialNumber(db,'DEV','2027-01-01',false),'DEV-2027-0001')
})
test('Refus du double enregistrement, compteurs communs et clôture par avoir',()=>{
 const {b,act,first,issue}=setup({...q,advance:q.net,deposit:100,balance:0})
 const other={...r,id:'b'.repeat(64)}
 assert.throws(()=>change(b,bind,other,now,q))
 const second=change(b,{...bind,quote:'DEV-2',contract:'CTR-2'},other,now,{...q,ref:'CTR-2',parent:'DEV-2'})
 for(const op of ['review','issue'])change(b,{op,doc:second.id,confirm:true},{...r,id:second.job},now,q)
 assert.equal(second.ref,'FAC-2026-0002')
 act({...flow,doc:first.id,cents:10000})
 assert.throws(()=>act({...flow,doc:first.id,cents:10000}))
 issue(act({op:'credit',doc:first.id,cents:q.net,reason:'Annulation'}))
 assert.equal(info(b,first,date).status,'Rectifiée par avoir')
 assert.equal(info(b,first,date).due,-10000)
})
test('Facture intégrale, intégrité des exports et dossier suspendu en cas de conflit',async()=>{
 const {b,first}=setup({...q,advance:q.net,balance:0,deposit:100})
 const bytes=Buffer.from(pdfDoc(documentData(b,first,date,terms)),'base64')
 if(process.env.CDB_LOCAL_FIXTURES)writeFileSync(process.env.CDB_LOCAL_FIXTURES+'/full.pdf',bytes)
 const zip=await CDBExport.zip([[first.ref+'.pdf',bytes]]).arrayBuffer()
 assert.equal(Buffer.from(zip).readUInt32LE(0),0x04034b50)
 assert.ok(Buffer.from(zip).includes(bytes))
 const db=new FakeStore()
 await db.setJSON('finance/v1/ledger',b)
 await assert.rejects(guard(db,{...r,financeLocked:true,financeEvent:'en-attente'},{action:'project',project:'En production'}))
})
