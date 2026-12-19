import test from 'node:test'
import assert from 'node:assert/strict'
import recurring from '../js/recurring.js'
import {stripeSubscription,updateSubscription} from '../netlify/functions/_shared/recurring.mjs'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const today='2027-01-25'
const r={revision:3,stage:'Signé',plan:'Actif',monthly:49.99,renewal:'2027-01-31'}
const summary=(rows=[r])=>recurring.summary(rows,today)
test('montants en centimes, exclusions et prévisions',()=>{
 const s=summary([r,{...r,stage:'Terminé',monthly:89,planEnd:'2027-02-28'},...[{archived:true},{deleted:true},{stage:'Test'},{plan:'Suspendu'},{plan:'Résilié'},{planEnd:'2026-12-01'},{stage:'Contacté'}].map(p=>({...r,...p}))])
 assert.equal(s.mrr,13899);assert.equal(s.arr,166788)
 assert.deepEqual(s.forecast.map(f=>f.amount),[13899,13899,...Array(10).fill(4999)])
})
test('un 31 revient au 31 après février',()=>{
 const a={revision:3,advance:true}
 const feb=updateSubscription(r,a,today)
 assert.equal(feb.renewal,'2027-02-28')
 assert.equal(updateSubscription({...r,...feb},a,today).renewal,'2027-03-31')
 assert.equal(updateSubscription({...r,renewal:'2028-01-31'},a,today).renewal,'2028-02-29')
})
test('rappels J-7, retard et échéances absentes',()=>{
 assert.equal(summary().alerts.length,1)
 assert.equal(summary([{...r,renewal:'2027-02-02'}]).alerts.length,0)
 const s=summary([{...r,renewal:'2027-01-02'},{...r,renewal:''}])
 assert.equal(s.alerts.length,2);assert.equal(s.forecast[0].amount,0);assert.equal(s.forecast[1].amount,4999)
})
test('suspension et résiliation internes',()=>{
 for(const plan of ['Suspendu','Résilié']){
  const patch=updateSubscription(r,{revision:3,plan,renewal:'',planEnd:''},today)
  assert.equal(summary([{...r,...patch}]).mrr,0)
 }
})
test('refus des dates impossibles, conflits et fins dépassées',()=>{
 for(const patch of [{revision:2},{planEnd:'2026-01-01'},{renewal:'2027-02-29'},{plan:'Other'}])assert.throws(()=>updateSubscription(r,{...r,planEnd:'',...patch},today))
 assert.throws(()=>updateSubscription({...r,planEnd:'2027-02-01'},{revision:3,advance:true},today))
})
test('Stripe en lecture seule et données minimales',async()=>{
 const x=await stripeSubscription('sub_abc','sk_test_fake',123,async(url,o)=>{
  assert.equal(o.method,'GET');assert.ok(url.endsWith('/subscriptions/sub_abc'))
  return Response.json({id:'sub_abc',livemode:false,status:'active',customer:'private',items:{data:[{current_period_end:987}]}})
 })
 assert.equal(x.end,987000);assert.equal(x.customer,undefined)
 assert.equal(summary([{...r,stripeSubscriptionTest:x}]).mrr,4999)
})
test('aucune clé réelle ni réponse de production acceptée',async()=>{
 let calls=0
 const mock=async()=>{calls++;return Response.json({id:'sub_abc',livemode:true,status:'active'})}
 await assert.rejects(stripeSubscription('sub_abc','sk_live_fake',12,mock))
 await assert.rejects(stripeSubscription('../','sk_test_fake',12,mock))
 assert.equal(calls,0)
 await assert.rejects(stripeSubscription('sub_abc','sk_test_fake',12,mock))
})
test('chargement du module navigateur',()=>{
 const context={}
 vm.runInNewContext(readFileSync(new URL('../js/recurring.js',import.meta.url),'utf8'),context)
 assert.equal(context.CDBRecurring.summary([r],today).mrr,4999)
})
