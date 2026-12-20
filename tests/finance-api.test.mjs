import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const db=getStore({name:'cdb-sales-v1'}),host='https://cdbprojects.com',id='b'.repeat(64),token='e'.repeat(64)
const run=(body,authenticated=true)=>handler(new Request(host+'/.netlify/functions/cdb-sales',{method:'POST',headers:{origin:host,'x-cdb':'workspace',cookie:authenticated?'__Host-cdbsales='+token:''},body:JSON.stringify({id,revision:1,...body})}),{deploy:{context:'production',published:true}})
test('API privée, simulation sans effets et blocage des chemins alternatifs',async()=>{
 delete process.env.CDB_FINANCE_CONFIG
 assert.equal((await run({action:'finance',op:'list'},false)).status,401)
 await db.setJSON('session/'+createHash('sha256').update(token).digest('hex'),{until:Date.now()+10000})
 const r={id,stage:'Signé',revision:1,docs:[{kind:'Contrat',key:'k',ref:'CTR-1'},{kind:'Devis',key:'d',ref:'DEV-1'}],testBilling:{a:{status:'paid'}}}
 await db.setJSON('lead/'+id,r)
 await db.setJSON('doc/'+id+'/k',{doc:{kind:'Contrat',ref:'CTR-1',parent:'DEV-1',date:'2026-01-01',net:100,advance:100,balance:0,deposit:100,lines:[{qty:1,price:1,sub:100,rate:[],label:'Test'}],client:'Test',address:'Test',email:'test@example.com'}})
 const req={action:'finance',op:'preview',version:0,contract:'CTR-1',quote:'DEV-1',confirm:true,customerType:'Particulier',date:'2026-01-01',proof:'TEST'}
 const writes=db.writes
 assert.match((await (await run(req)).json()).pdf,/^JVBER/)
 assert.equal((await run({...req,op:'bind'})).status,409)
 for(const a of [{action:'save',stage:'Terminé'},{action:'project',project:'En production'},{action:'project',project:'Livré'},{action:'project',project:'À planifier',tasks:[{state:'Livré'}]},{action:'subscription',plan:'Actif'}]){
  assert.equal((await run({...a,paid:true,finance:{deliver:true,start:true}})).status,409)
 }
 assert.equal(db.writes,writes)
})
