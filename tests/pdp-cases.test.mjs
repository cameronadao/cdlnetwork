import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cases} from '../scripts/pdp-cases.mjs'
for(const {service,net,steps,deposit} of cases())test('Simulation CRM · '+service,()=>{
 const paid=steps.at(-2),credit=steps.at(-1),last=credit.docs.at(-1)
 assert.equal(paid.docs.reduce((n,x)=>n+x.cents,0),net)
 assert.equal(paid.paid,net)
 assert.equal(paid.deliver,true)
 assert.equal(steps.filter(s=>s.deliver).length,1)
 assert.equal(last.parent,paid.docs.at(-1).ref)
 assert.equal(last.cents,5000)
 assert.equal(credit.paid,net)
 assert.equal(credit.deliver,false)
 if(deposit===50)assert.deepEqual(paid.docs.map(d=>d.cents),[140001,140000])
})
