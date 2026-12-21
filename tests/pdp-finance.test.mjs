import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {FakeStore} from './helpers/fake-blobs.mjs'
import {pdp,collect} from '../netlify/functions/_shared/pdp-finance.mjs'
import {ubl} from '../netlify/functions/_shared/pdp-ubl.mjs'
const key='finance/v1/ledger'
const ctx={deploy:{context:'production',published:true},site:{id:'19d3e1ef-4882-44ff-a458-0bcba6fbc791'}}
const env={SUPERPDP_CLIENT_ID:'00000000-0000-4000-8000-000000000001',SUPERPDP_CLIENT_SECRET:'fixture',CDB_PDP_SEND:'enabled',CDB_FINANCE_CONFIG:JSON.stringify({identityVerified:true,siret:'98933709200013',franchise293B:true,seriesVerified:true,eInvoicingChecked:true,reconciliationVerified:true,enabled:true})}
const a={doc:'1',version:1,endpoint:'123456782',street:'1 rue A & B',city:'Paris',zip:'75001'}
const hash=createHash('sha256').update('pdf').digest('hex')
const doc={id:'1',ref:'FAC-2026-0001',kind:'advance',hash,job:'job',date:'2026-12-21',dueDate:'2026-12-21',cents:140001}
const book={version:1,jobs:{job:{service:'Site <test>',client:'Démo & Cie',siren:a.endpoint,customerType:'Pro',quote:'DEV-1',contract:'CTR-1',total:280001}},flags:{},audit:[],docs:[doc]}
async function setup(mode){
 const db=new FakeStore(),uploads=[]
 await db.setJSON(key,book);await db.setJSON('finance/pdf/'+hash,'pdf')
 async function request(url,options){
  const path=url.split('/').at(-1)
  if(path==='token')return Response.json({access_token:'fixture'})
  if(path==='me')return Response.json({id:mode==='wrong'?144508:144506})
  if(path==='validation_reports')return Response.json({data:[{is_valid:mode!=='reject'}]})
  if(path==='invoices'&&options.method==='POST'){
   uploads.push(options.body)
   if(mode==='timeout')throw Error('network')
   return Response.json({id:78})
  }
  if(options.method==='GET')return Response.json({data:path==='invoices'?[{id:1,direction:'in'}]:path==='invoice_events'?[{id:3,invoice_id:1,status_code:'fr:203'}]:[]})
  throw Error('unexpected')
 }
 const run=(op,payload={},e=env)=>pdp(db,{...a,op,...payload},ctx,'session',e,request)
 return {db,uploads,run}
}
test('inbound sync archives once without changing ledger',async()=>{
 const {db,run,uploads}=await setup()
 for(let n=0;n<2;n++)assert.equal((await run('sync')).rows[0].status,'fr:203')
 assert.equal((await db.list({prefix:'finance/pdp/archive/'})).blobs.length,2)
 assert.deepEqual(await db.get(key),book);assert.equal(uploads.length,0)
})
test('pagination rejects a repeated page',async()=>assert.rejects(collect(async()=>({data:[{id:1}]}))))
test('account, switch, invalid UBL and wrong routing fail closed',async()=>{
 for(const mode of ['wrong','reject','disabled','routing']){
  const {run,uploads}=await setup(mode)
  const v=await run('prepare',mode==='routing'?{endpoint:'989337092'}:{},mode==='disabled'?{...env,CDB_PDP_SEND:''}:env)
  assert.ok(v.error);assert.equal(uploads.length,0)
 }
})
test('review tied to address, invoice and session; concurrent sends deposit once',async()=>{
 const {run,uploads,db}=await setup()
 const {ticket}=await run('prepare')
 assert.ok(ticket);assert.equal(uploads.length,0)
 const body={ticket,confirm:doc.ref}
 for(const override of [{city:'Lyon'},{confirm:''},{ticket:'fake'}])assert.ok((await run('send',{...body,...override})).error)
 const results=await Promise.all([run('send',body),run('send',body)])
 assert.equal(results.filter(x=>x.submitted===78).length,1)
 assert.equal(uploads.length,1)
 assert.match(uploads[0],/Démo &amp; Cie/)
 assert.equal((await db.get(key)).flags[doc.ref].pdp.state,'submitted')
})
test('ambiguous receipt blocks retry',async()=>{
 const {run,uploads,db}=await setup('timeout')
 const {ticket}=await run('prepare'),body={ticket,confirm:doc.ref}
 assert.equal((await run('send',body)).error,'uncertain')
 await run('send',body)
 assert.equal(uploads.length,1)
 assert.equal((await db.get(key)).flags[doc.ref].pdp.state,'pending')
})
test('balance deducts exact advance; credit references invoice',()=>{
 const balance={...doc,kind:'balance',parent:doc.ref,ref:'FAC-2026-0002',cents:140000}
 const xml=ubl(book,balance,a)
 assert.match(xml,/PrepaidAmount currencyID="EUR">1400.01/)
 assert.match(xml,/PayableAmount currencyID="EUR">1400.00/)
 const credit=ubl(book,{...balance,kind:'credit',reason:'Correction',cents:5000},a)
 assert.match(credit,/CreditNoteTypeCode>381/);assert.match(credit,/FAC-2026-0001/)
})
test('refuse un ticket expiré',async()=>{
 const {db,run,uploads}=await setup()
 const {ticket}=await run('prepare')
 const k=(await db.list({prefix:'finance/pdp/review/'})).blobs[0].key
 await db.setJSON(k,{ticket,until:1})
 assert.equal((await run('send',{ticket,confirm:doc.ref})).error,'review')
 assert.equal(uploads.length,0)
})
test('un PDF altéré interdit la préparation',async()=>{
 const {db,run}=await setup()
 await db.setJSON('finance/pdf/'+hash,'altéré')
 assert.ok((await run('prepare')).error)
})
