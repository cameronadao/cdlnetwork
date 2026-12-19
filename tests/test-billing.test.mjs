import test from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {invoice,checkout} from '../netlify/functions/_shared/test-billing.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {pdfDoc}=await import('../netlify/functions/cdb-sales.mjs')
const now=Date.parse('2026-12-19T10:00:00Z'),key='sk_test_fake'
const a={ref:'DEV-1',part:'advance',due:'2026-12-23',create:true}
function fixture(){
 const r={id:'a'.repeat(64),stage:'Signé',email:'private@example.org',docs:[{kind:'Devis',ref:a.ref,net:59000,advance:17700,balance:41300,monthly:4900}]}
 r.testBilling={'DEV-1-advance':invoice(r,a,now),'DEV-1-balance':invoice(r,{...a,part:'balance'},now)}
 return r
}
function stripe(changes={},calls=[]){
 let token
 return async(url,opt)=>{
  calls.push(opt)
  if(opt.body)token=opt.body.get('metadata[cdb_test_invoice]')
  return Response.json({metadata:{cdb_test_invoice:token},amount_total:17700,currency:'eur',livemode:false,id:'cs_test_fake',status:'open',payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/cs_test_fake',...changes})
 }
}
test('échéances uniques et montant du devis uniquement',()=>{
 const r=fixture(),x=invoice(r,{...a,cents:1},now)
 assert.equal(x.cents,17700)
 assert.equal(x.cents+r.testBilling['DEV-1-balance'].cents,59000)
 assert.equal(invoice(r,a,now),x)
 delete r.testBilling
 for(const change of [{due:'2026-12-18'},{due:'2027-02-29'},{ref:'old'},{part:'monthly'}])assert.throws(()=>invoice(r,{...a,...change},now))
 assert.throws(()=>invoice({...r,stage:'Nouveau'},a,now))
})
test('aucune requête réelle, anticipée ou non confirmée',async()=>{
 const calls=[],req=stripe({},calls),r=fixture()
 for(const k of ['sk_live_fake','rk_live_fake',''])await assert.rejects(checkout(r,a,now,k,req))
 for(const change of [{part:'balance'},{create:false}])await assert.rejects(checkout(r,{...a,...change},now,key,req))
 await assert.rejects(checkout({...r,stage:'Devis accepté'},a,now,key,req))
 assert.equal(calls.length,0)
})
for(const bad of [{livemode:true},{amount_total:1},{currency:'usd'},{metadata:{}},{id:'cs_live_fake'},{url:'https://checkout.stripe.com.evil.example/'},{payment_status:'paid'}])
 test('session rejetée '+Object.keys(bad),async()=>assert.rejects(checkout(fixture(),a,now,key,stripe(bad))))
test('double clic, relecture puis solde, sans donnée client ni effet sur le paiement réel',async()=>{
 const calls=[],changes={},req=stripe(changes,calls),r=fixture()
 const x=await checkout(r,a,now,key,req)
 await checkout(r,a,now,key,req)
 assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key'])
 assert.equal(calls[0].body.has('customer_email'),false)
 r.testBilling['DEV-1-advance']=x
 Object.assign(changes,{status:'complete',payment_status:'paid'})
 const paid=await checkout(r,{...a,create:false},now,key,req)
 assert.equal(calls[2].body,undefined)
 assert.equal(paid.status,'paid')
 r.testBilling['DEV-1-advance']=paid
 const balance=await checkout(r,{...a,part:'balance'},now,key,stripe({amount_total:41300}))
 assert.equal(balance.cents,41300)
 assert.equal(r.payments,undefined)
})
for(const lang of ['FR','EN'])test('aperçu PDF TEST '+lang,()=>{
 const x=fixture().testBilling['DEV-1-advance']
 const doc={lang,ref:x.number,invoice:x,date:x.date,client:'Client',address:'Adresse',email:'client@example.org',parent:x.ref,lines:[],scope:'Mission',terms:'Conditions',net:59000,advance:17700,balance:41300}
 const pdf=Buffer.from(pdfDoc(doc),'base64').toString('latin1')
 for(const t of [lang==='FR'?'Facture TEST':'TEST invoice',x.due,x.number])assert.ok(pdf.includes(Buffer.from(t).toString('hex')))
})
