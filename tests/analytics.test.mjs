import test from 'node:test'
import assert from 'node:assert/strict'
import analytics from '../js/analytics.js'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const today='2026-01-01', now=Date.parse('2025-12-31T23:30:00Z')
const run=rows=>analytics.analyze(rows,today,today,today)
test('Paris, archives, cycle, conversions et montants inconnus',()=>{
 const win={stage:'Terminé',created:now-86400000,amount:2800.12,archived:true,history:[{text:'Contrat envoyé → Signé · note',at:now}],offer:'Web'}
 const x=run([win,{...win,amount:null},{stage:'Perdu',offer:'Web',closedAt:now},{...win,deleted:true},{...win,closedAt:now-86400000},{stage:'Signé'}])
 assert.deepEqual([x.total,x.average,x.cycle,x.unknown.length],[280012,280012,1,1])
 assert.deepEqual(x.groups('offer').map(g=>[g.wins,g.items.length]),[[2,3]])
})
test('prévisions cumulées inclusives, dates absentes et dépassées',()=>{
 const rows=[30,60,90,91,-1].map(n=>({stage:'Devis envoyé',deal:true,amount:10,expectedClose:new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10)}))
 const x=run([...rows,{...rows[0],archived:true},{...rows[0],expectedClose:''}])
 assert.equal(x.potential,6000)
 assert.deepEqual(x.forecast.map(f=>f.weighted),[500,1000,1500])
})
test('Stripe confirmé unique et daté, hors tests',()=>{
 const p={id:'cs_live_a',status:'paid',cents:100,paidAt:now}
 const x=run([{payments:[p,p,{...p,id:'cs_test_b'},{...p,id:'cs_live_c',paidAt:null},{...p,id:'cs_live_d',status:'pending'}]},{stage:'Test',payments:[{...p,id:'cs_live_e'}]}])
 assert.equal(x.received,100)
 assert.equal(x.undated.length,1)
})
test('clôture, réouverture et validation des objectifs',()=>{
 assert.equal(analytics.fields({stage:'Signé',closedAt:now},{stage:'Terminé'},now+1).closedAt,now)
 assert.deepEqual(analytics.fields({stage:'Perdu'},{stage:'Contacté'},now),{closedAt:null,lossReason:''})
 assert.throws(()=>analytics.fields({},{stage:'Perdu',lossReason:'xyz'},now))
 assert.throws(()=>analytics.fields({},{expectedClose:'2026-02-29'},now))
 assert.throws(()=>analytics.goals({'2026-13':100}))
 assert.throws(()=>analytics.goals({'2026':1.2}))
 analytics.goals({'2026':100,'2026-01':10})
})
test('chargement navigateur',()=>{
 const ctx={}
 vm.runInNewContext(readFileSync(new URL('../js/analytics.js',import.meta.url),'utf8'),ctx)
 assert.equal(ctx.CDBAnalytics.weights['Devis envoyé'],50)
})
