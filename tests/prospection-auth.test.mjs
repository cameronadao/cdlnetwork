// Test SIMULÉ du vrai point d'entrée netlify/functions/cdb-sales.mjs : authentification, contrôle d'accès,
// routage Prospection et absence de régression sur les actions existantes.
// @netlify/blobs, web-push et fetch (Apollo) sont remplacés. Lancer avec :
// node --test tests/prospection-auth.test.mjs
import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {getStore,stores} from './helpers/fake-blobs.mjs'

register('./helpers/stub-hooks.mjs',import.meta.url)
const KEY=['test','apollo','key'].join('-')
process.env.APOLLO_API_KEY=KEY
const apolloCalls=[]
const realFetch=globalThis.fetch
globalThis.fetch=async(url,init)=>{
 if(String(url).startsWith('https://api.apollo.io/')){
  apolloCalls.push({url:String(url),key:init.headers['X-Api-Key']})
  return Response.json({contacts:[{id:'a'.repeat(24),first_name:'Ana',last_name:'Lopez',email:'ana@x.fr'}],pagination:{total_pages:1,total_entries:1}})
 }
 return realFetch(url,init)
}
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const host='https://cdbprojects.com'
const prod={deploy:{context:'production',published:true}}
const token='b'.repeat(64)
const sales=getStore({name:'cdb-sales-v1'})
await sales.setJSON('session/'+createHash('sha256').update(token).digest('hex'),{until:Date.now()+3600000})
await sales.setJSON('lead/'+'e'.repeat(64),{id:'e'.repeat(64),name:'Client',email:'client@x.fr',form:'Saisie manuelle',stage:'Nouveau',answers:[],sent:[],created:1,priority:'À qualifier'})
const req=(body,{origin=host,cookie='__Host-cdbsales='+token,url=host+'/.netlify/functions/cdb-sales',xcdb='workspace',method='POST'}={})=>
 new Request(url,{method,headers:{origin,cookie,'x-cdb':xcdb,'content-type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})})
const call=async(body,opts,context=prod)=>{const r=await handler(req(body,opts),context);return {status:r.status,body:await r.json(),headers:r.headers}}

test('Contrôle d’accès : session, origine, en-tête, contexte de production',async()=>{
 assert.equal((await call({action:'prospects'},{cookie:''})).status,401)
 assert.equal((await call({action:'prospects'},{cookie:'__Host-cdbsales='+'c'.repeat(64)})).status,401)
 assert.equal((await call({action:'prospects'},{origin:'https://evil.example'})).status,403)
 assert.equal((await call({action:'prospects'},{xcdb:'x'})).status,403)
 assert.equal((await call({action:'prospects'},{url:'https://preview--cdb.netlify.app/.netlify/functions/cdb-sales'})).status,403)
 assert.equal((await call({action:'prospects'},{},{deploy:{context:'deploy-preview',published:true}})).status,403)
 assert.equal((await call({action:'prSync',kind:'contacts',page:1},{cookie:''})).status,401)
 assert.equal(apolloCalls.length,0,'aucun appel Apollo sans session')
})
test('Routage authentifié : liste, synchronisation, réponses sans clé, cache privé',async()=>{
 const list=await call({action:'prospects'})
 assert.equal(list.status,200);assert.equal(list.body.apolloReady,true);assert.deepEqual(list.body.contacts,[])
 assert.equal(list.headers.get('cache-control'),'private, no-store')
 const sync=await call({action:'prSync',kind:'contacts',page:1})
 assert.equal(sync.status,200);assert.equal(sync.body.run.created,1);assert.equal(sync.body.nextPage,null)
 assert.equal(apolloCalls.length,1);assert.equal(apolloCalls[0].url,'https://api.apollo.io/api/v1/contacts/search');assert.equal(apolloCalls[0].key,KEY)
 const all=JSON.stringify([list.body,sync.body,(await call({action:'prospects'})).body])
 assert.ok(!all.includes(KEY),'clé absente des réponses')
 const stored=JSON.stringify([...stores.get('cdb-prospects-v1').map.values()])
 assert.ok(!stored.includes(KEY),'clé absente du stockage')
 assert.equal([...stores.get('cdb-sales-v1').map.keys()].filter(k=>k.startsWith('lead/')).length,1,'aucun dossier créé par la synchronisation')
 assert.ok(!stores.get('cdb-prospects-v1').map.has('lead/'+'e'.repeat(64)),'stockage séparé')
})
test('Pas de régression : actions CRM existantes et action inconnue',async()=>{
 const list=await call({action:'list'})
 assert.equal(list.status,200);assert.equal(list.body.rows.length,1);assert.equal(list.body.services.Apollo,true)
 assert.equal((await call({action:'sessionCheck'})).status,200)
 assert.equal((await call({action:'inconnue',id:'nope'})).status,403)
 const created=await call({action:'create',name:'Nouveau Client',email:'nc@x.fr'})
 assert.equal(created.status,200);assert.match(created.body.id,/^[a-f0-9]{64}$/)
 assert.equal((await call({action:'create',name:'',email:'bad'})).status,400)
})

test('Enregistrement isolé des notes du dossier : authentification, révision, mise en forme et absence de modification du suivi',async()=>{
 const id='e'.repeat(64),key='lead/'+id
 const before=await sales.get(key)
 const action={action:'saveNotes',id,revision:before.revision||0,notes:'Note privée',notesRich:[{insert:'Note privée',attributes:{bold:true}},{insert:'\n'}]}
 assert.equal((await call(action,{cookie:''})).status,401)
 assert.equal((await call({...action,revision:undefined})).status,409)
 assert.equal((await call({...action,notesRich:[{insert:'autre\n'}]})).status,400)
 assert.equal((await call(action)).status,200)
 const after=await sales.get(key)
 assert.deepEqual(after,{...before,notes:action.notes,notesRich:action.notesRich,revision:(before.revision||0)+1})
 assert.equal((await call(action)).status,409)
 assert.deepEqual(await sales.get(key),after)
})
