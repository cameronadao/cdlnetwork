// Test SIMULÉ du point d'entrée cdb-sales.mjs pour les signatures : authentification, routage, ancien bouton
// « Préparer la signature » soumis aux garde-fous. fetch est intercepté : aucun appel réel à SignWell.
// Lancer avec : node --test tests/signwell.test.mjs
import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {getStore} from './helpers/fake-blobs.mjs'

register('./helpers/stub-hooks.mjs',import.meta.url)
process.env.SIGNWELL_API_KEY=['fake','signwell'].join('-')
delete process.env.SIGNWELL_LIVE_ENABLED
const remoteCalls=[]
globalThis.fetch=async url=>{remoteCalls.push(String(url));return Response.json({id:'should-not-happen'})}
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const {default:hook}=await import('../netlify/functions/cdb-signwell-webhook.mjs')
const host='https://cdbprojects.com',prod={deploy:{context:'production',published:true}}
const token='c'.repeat(64),LEAD='d'.repeat(64)
const sales=getStore({name:'cdb-sales-v1'})
await sales.setJSON('session/'+createHash('sha256').update(token).digest('hex'),{until:Date.now()+3600000})
await sales.setJSON('lead/'+LEAD,{id:LEAD,name:'Client',email:'client@x.fr',form:'Saisie manuelle',stage:'Devis accepté',answers:[],sent:[],created:1,priority:'À qualifier',revision:0,docs:[{ref:'CTR-1',key:'k',kind:'Contrat'}]})
await sales.setJSON('doc/'+LEAD+'/k',{pdf:Buffer.from('%PDF-1.4').toString('base64'),doc:{}})
const call=async(body,{cookie='__Host-cdbsales='+token,origin=host}={},context=prod)=>{
 const r=await handler(new Request(host+'/.netlify/functions/cdb-sales',{method:'POST',headers:{origin,cookie,'x-cdb':'workspace','content-type':'application/json'},body:JSON.stringify(body)}),context)
 return {status:r.status,body:await r.json()}
}
test('Accès non authentifié ou hors production refusé pour toutes les actions Signatures',async()=>{
 for(const action of ['sigOverview','sigDownload','sigCreate','sigSend','sigSettings']){
  assert.equal((await call({action,id:'a'.repeat(24),file:'signed'},{cookie:''})).status,401)
  assert.equal((await call({action},{origin:'https://evil.example'})).status,403)
  assert.equal((await call({action},{},{deploy:{context:'deploy-preview',published:true}})).status,403)
 }
 assert.equal(remoteCalls.length,0)
})
test('Session valide : vue d’ensemble sans appel distant, mode test et envois réels bloqués',async()=>{
 const r=await call({action:'sigOverview'})
 assert.equal(r.status,200);assert.equal(r.body.configured,true);assert.equal(r.body.gate.open,false)
 assert.ok(!JSON.stringify(r.body).includes(process.env.SIGNWELL_API_KEY),'clé jamais renvoyée')
 assert.equal(remoteCalls.length,0)
})
test('Ancien bouton « Préparer la signature » : bloqué sans validation des envois réels, aucun appel SignWell',async()=>{
 const r=await call({action:'signDraft',id:LEAD,revision:0,ref:'CTR-1',confirm:true})
 assert.equal(r.status,403);assert.match(r.body.error,/mode test/)
 assert.equal(await sales.get('signature/'+LEAD+'/k',{type:'json'}),null,'aucun verrou orphelin')
 assert.equal(remoteCalls.length,0)
})
test('Webhook : méthode, contexte et signature contrôlés',async()=>{
 const send=(body,context=prod,method='POST')=>hook(new Request(host+'/.netlify/functions/cdb-signwell-webhook',{method,...(method==='POST'?{body}:{})}),context)
 assert.equal((await send(null,prod,'GET')).status,403)
 assert.equal((await send('{}',{deploy:{context:'deploy-preview'}})).status,403)
 assert.equal((await send('pas du json')).status,400)
 delete process.env.SIGNWELL_WEBHOOK_ID
 assert.equal((await send(JSON.stringify({event:{type:'document_completed',time:1,hash:'0'.repeat(64)}}))).status,503)
 process.env.SIGNWELL_WEBHOOK_ID='hook'
 assert.equal((await send(JSON.stringify({event:{type:'document_completed',time:Math.floor(Date.now()/1000),hash:'0'.repeat(64)}}))).status,401)
 assert.equal(remoteCalls.length,0)
})
