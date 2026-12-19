// Tests SIMULÉS : SignWell, Netlify Blobs et le réseau sont remplacés par des doublures.
// Aucun appel réel à SignWell, aucun document envoyé. Lancer avec : node --test tests/signatures.test.mjs
import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {FakeStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const sig=await import('../netlify/functions/_shared/signatures.mjs')
import {signwell,SignWellError,pickDocument} from '../netlify/functions/_shared/signwell.mjs'
const {handleEvent,verifyEvent}=await import('../netlify/functions/cdb-signwell-webhook.mjs')
await import('../js/signatures.js')
const cli=globalThis.CDBSign

const KEY=['fake','signwell','key'].join('-')
const PDF=Buffer.from('%PDF-1.4 document fictif').toString('base64')
const LEAD='a'.repeat(64),TESTLEAD='b'.repeat(64)
const NOW=Date.UTC(2026,11,20,12)
const RESET='2027-01-19'
const OPEN={SIGNWELL_API_KEY:KEY,SIGNWELL_LIVE_ENABLED:'true'}
const nonce=n=>String(n).padStart(32,'0')

// Doublure SignWell : enregistre chaque appel, comportement pilotable.
function fakeApi(){
 const calls=[],docs=new Map()
 let n=0
 const api={calls,docs,fail:null,
  async me(){calls.push(['me']);if(api.fail)throw api.fail;return {account:{plan_tier:'api'},workspace:{name:'CDB'}}},
  async create(body){calls.push(['create',body]);if(api.fail)throw api.fail;const id='doc-'+(++n).toString().padStart(4,'0');docs.set(id,{id,status:'Draft',test_mode:body.test_mode,metadata:body.metadata,recipients:body.recipients});return docs.get(id)},
  async get(id){calls.push(['get',id]);if(api.failGet)throw api.failGet;const d=docs.get(id);if(!d)throw new SignWellError(404,'404');return d},
  async send(id,body){calls.push(['send',id,body]);if(api.fail)throw api.fail;const d=docs.get(id);d.status='Sent';return d},
  async remind(id){calls.push(['remind',id]);return {}},
  async cancel(id){calls.push(['cancel',id]);docs.get(id).status='Canceled';return {}},
  async completedPdf(id){calls.push(['pdf',id]);return Buffer.from('%PDF-1.4 signé fictif')}
 }
 return api
}
async function setup({env=OPEN,quota=25,reset=RESET,live=true,dashboard=0}={}){
 const db=new FakeStore(),api=fakeApi(),alerts=[]
 await db.setJSON('lead/'+LEAD,{id:LEAD,name:'Camille Martin',email:'camille@client.fr',company:'Société Fictive',stage:'Devis accepté',docs:[{ref:'CTR-2026-AAAA-V1',key:'k1',kind:'Contrat'},{ref:'DEV-2026-AAAA-V1',key:'k2',kind:'Devis'}]})
 await db.setJSON('lead/'+TESTLEAD,{id:TESTLEAD,name:'TEST CDB',email:'contact@cdbprojects.com',stage:'Test',docs:[{ref:'DEV-T-V1',key:'t1',kind:'Devis'}]})
 for(const [l,k] of [[LEAD,'k1'],[LEAD,'k2'],[TESTLEAD,'t1']])await db.setJSON('doc/'+l+'/'+k,{pdf:PDF,doc:{}})
 const call=async(a,now=NOW,e=env)=>{const [body,status]=await sig.handleSignatures(a,{db,now,api,env:e,alert:async(...x)=>alerts.push(x)});return {body,status}}
 await call({action:'sigSettings',quota,resetAt:reset,live,confirm:true,revision:0})
 if(dashboard!=null)await call({action:'sigUsage',count:dashboard,confirm:true})
 return {db,api,call,alerts}
}
const prep=(call,extra={},n=1)=>call({action:'sigPrepare',lead:LEAD,nonce:nonce(n),docs:['CTR-2026-AAAA-V1'],signers:[{name:'Camille Martin',email:'camille@client.fr'}],subject:'Signature contrat',message:'Bonjour',mode:'live',...extra})

// ---------- Client HTTP SignWell ----------
test('Client SignWell : clé absente, 401, 403, 429, 500, délai dépassé, clé uniquement en en-tête',async()=>{
 await assert.rejects(signwell('/me',{key:''}),e=>e.status===-1&&!e.uncertain)
 const seen=[]
 const fx=status=>async(url,init)=>{seen.push(init);return new Response(JSON.stringify({error:'détail '+KEY}),{status})}
 for(const s of [401,403,404,422,429])await assert.rejects(signwell('/documents',{key:KEY,method:'POST',body:{a:1},fetchImpl:fx(s)}),e=>e.status===s&&!e.uncertain&&!e.message.includes(KEY))
 await assert.rejects(signwell('/documents',{key:KEY,method:'POST',body:{},fetchImpl:fx(500)}),e=>e.status===500&&e.uncertain)
 await assert.rejects(signwell('/documents/x',{key:KEY,fetchImpl:fx(500)}),e=>e.status===500&&!e.uncertain,'lecture : jamais incertaine')
 await assert.rejects(signwell('/documents',{key:KEY,method:'POST',body:{},fetchImpl:async()=>{throw new DOMException('t','TimeoutError')}}),e=>e.status===0&&e.uncertain)
 assert.equal(seen[0].headers['X-Api-Key'],KEY);assert.ok(!seen[0].body.includes(KEY))
 const ok=await signwell('/me',{key:KEY,fetchImpl:async url=>{assert.equal(url,'https://www.signwell.com/api/v1/me');return Response.json({id:'1'})}})
 assert.equal(ok.id,'1')
 assert.deepEqual(Object.keys(pickDocument({id:'d',status:'Sent',secret:'x',recipients:[{email:'a@b.fr',phone_number:'+33'}]}).recipients[0]),['id','email','status','signedAt'],'aucune donnée brute superflue')
})

// ---------- Quota ----------
test('Seuils : 25 → 20/24/25, quotas inférieurs adaptés',()=>{
 assert.deepEqual(sig.thresholds(25),{warn:20,critical:24,block:25})
 assert.deepEqual(sig.thresholds(3),{warn:2,critical:2,block:3})
 assert.deepEqual(sig.thresholds(1),{warn:0,critical:0,block:1})
 for(const q of [1,2,5,10,25,100]){const t=sig.thresholds(q);assert.ok(t.warn<=t.critical&&t.critical<t.block)}
})
test('Période : date de réinitialisation configurable, avance mensuelle, jamais codée en dur',()=>{
 const s={resetAt:Date.parse(RESET+'T00:00:00Z')}
 const p=sig.period(s,NOW);assert.equal(p.key,'2026-12-19');assert.equal(new Date(p.end).toISOString().slice(0,10),RESET)
 const later=sig.period(s,Date.UTC(2027,1,3));assert.equal(later.key,'2027-01-19')
 assert.equal(sig.period(s,Date.UTC(2026,10,25)).key,'2026-11-19','date antérieure')
 assert.equal(sig.period({resetAt:null},NOW).known,false)
})
test('Niveaux 0, 20, 24, 25 et blocage des envois réels',async()=>{
 for(const [count,level,open] of [[0,'ok',true],[20,'warn',true],[24,'critical',true],[25,'blocked',false]]){
  const {call}=await setup({dashboard:count})
  const v=(await call({action:'sigOverview'})).body
  assert.equal(v.usage.level,level,'niveau à '+count);assert.equal(v.gate.open,open)
  assert.equal(v.usage.estimated,true,'toujours présenté comme une estimation')
 }
 const {call,api}=await setup({dashboard:25})
 const x=(await prep(call)).body.item
 const r=await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(r.status,403);assert.equal(api.calls.filter(c=>c[0]==='create').length,0,'aucun appel facturable')
})
test('Quota inférieur à 25 : blocage au quota configuré',async()=>{
 const {call,api}=await setup({quota:2,dashboard:0})
 for(const n of [1,2]){const x=(await prep(call,{},n)).body.item;assert.equal((await call({action:'sigCreate',id:x.id,confirm:true})).status,200)}
 const x=(await prep(call,{},3)).body.item
 const r=await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(r.status,403);assert.match(r.body.error,/Quota atteint/)
 assert.equal(api.calls.filter(c=>c[0]==='create').length,2)
})
test('Consommation externe inconnue, verrou serveur, paramètre ou date absents : envois réels bloqués',async()=>{
 for(const [opts,re] of [[{dashboard:null},/relever/],[{env:{SIGNWELL_API_KEY:KEY}},/SIGNWELL_LIVE_ENABLED/],[{live:false},/paramètres/],[{reset:null,dashboard:null},/réinitialisation/]]){
  const {call,api}=await setup(opts)
  const x=(await prep(call)).body.item
  const r=await call({action:'sigCreate',id:x.id,confirm:true})
  assert.equal(r.status,403);assert.match(r.body.error,re);assert.equal(api.calls.length,0)
 }
})
test('Réinitialisation de période : nouvelle période, relevé à refaire',async()=>{
 const {call}=await setup({dashboard:25})
 const next=Date.UTC(2027,0,20)
 const v=(await call({action:'sigOverview'},next)).body
 assert.equal(v.usage.period.key,'2027-01-19');assert.equal(v.usage.used,0);assert.equal(v.usage.externalChecked,false)
 assert.equal(v.gate.open,false,'relevé de la nouvelle période requis')
})
test('Relevé manuel : consommation hors CRM prise en compte sans double comptage',async()=>{
 const {call}=await setup({dashboard:5})
 const x=(await prep(call)).body.item
 await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal((await call({action:'sigOverview'})).body.usage.used,6)
 await call({action:'sigUsage',count:6,confirm:true})
 assert.equal((await call({action:'sigOverview'})).body.usage.used,6)
})

// ---------- Préparation, brouillon, envoi ----------
test('Mode test par défaut, absence de clé, préparation sans appel distant',async()=>{
 const {call,api}=await setup({env:{}})
 const r=await prep(call,{mode:undefined})
 assert.equal(r.body.item.mode,'test');assert.equal(r.body.item.phase,'prepared');assert.equal(api.calls.length,0)
 assert.equal((await call({action:'sigCreate',id:r.body.item.id,confirm:true},NOW,{})).status,503)
 assert.equal((await call({action:'sigOverview'},NOW,{})).body.configured,false)
 assert.equal((await call({action:'sigSettings',quota:25,resetAt:null,live:false,revision:99})).status,409)
})
test('Brouillon en mode test : test_mode, regroupement de documents, plusieurs signataires, ordre, métadonnées',async()=>{
 const {call,api,db}=await setup({live:false,dashboard:null})
 const x=(await prep(call,{mode:'test',docs:['CTR-2026-AAAA-V1','DEV-2026-AAAA-V1'],extras:[{name:'CGV.pdf',kind:'CGV',pdf:PDF}],order:true,
  signers:[{name:'Camille Martin',email:'camille@client.fr'},{name:'Alex Durand',email:'alex@client.fr'}]})).body.item
 assert.equal(x.docs.length,3);assert.ok(x.docs.every(d=>/^[a-f0-9]{64}$/.test(d.sha256)))
 const r=await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(r.status,200);assert.equal(r.body.item.phase,'draft')
 const body=api.calls[0][1]
 assert.equal(body.test_mode,true);assert.equal(body.draft,true);assert.equal(body.files.length,3,'une seule enveloppe')
 assert.equal(body.recipients.length,2);assert.equal(body.apply_signing_order,true);assert.equal(body.with_signature_page,true)
 assert.deepEqual(body.metadata,{cdb_envelope:x.id,cdb_lead:LEAD})
 assert.equal([...db.map.keys()].filter(k=>k.startsWith('sw/usage/')).length,0,'aucune réservation en mode test')
})
test('Envoi de test bloqué vers un client, autorisé vers la boîte du studio',async()=>{
 const {call,api}=await setup({live:false,dashboard:null})
 const x=(await prep(call,{mode:'test'})).body.item
 await call({action:'sigCreate',id:x.id,confirm:true})
 const r=await call({action:'sigSend',id:x.id,confirm:true})
 assert.equal(r.status,403);assert.equal(api.calls.filter(c=>c[0]==='send').length,0)
 const y=(await prep(call,{mode:'test',signers:[{name:'Studio',email:'contact@cdbprojects.com'}]},2)).body.item
 await call({action:'sigCreate',id:y.id,confirm:true})
 assert.equal((await call({action:'sigSend',id:y.id})).status,400,'confirmation obligatoire')
 const ok=await call({action:'sigSend',id:y.id,confirm:true})
 assert.equal(ok.status,200);assert.equal(api.calls.find(c=>c[0]==='send')[2].test_mode,true,'test_mode répété à l’envoi')
})
test('Double clic et créations concurrentes : un seul appel SignWell, une seule réservation',async()=>{
 const {call,api,db}=await setup()
 const [a,b]=await Promise.all([prep(call),prep(call)])
 assert.equal(a.body.item.id,b.body.item.id,'nonce identique → même demande')
 const rs=await Promise.all([1,2,3].map(()=>call({action:'sigCreate',id:a.body.item.id,confirm:true})))
 assert.ok(rs.every(r=>r.status===200))
 assert.equal(api.calls.filter(c=>c[0]==='create').length,1)
 const usage=[...db.map.entries()].find(([k])=>k.startsWith('sw/usage/'))[1].data
 assert.equal(Object.keys(usage.entries).length,1);assert.equal(Object.values(usage.entries)[0].state,'confirmed')
})
test('Réservations concurrentes sur deux demandes avec une seule place restante',async()=>{
 const {call,api}=await setup({quota:3,dashboard:2})
 const x=(await prep(call,{},1)).body.item,y=(await prep(call,{},2)).body.item
 const rs=await Promise.all([x,y].map(e=>call({action:'sigCreate',id:e.id,confirm:true})))
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,403])
 assert.equal(api.calls.filter(c=>c[0]==='create').length,1)
})
test('Réponse incertaine : pas de recréation, réservation conservée, réconciliation',async()=>{
 const {call,api}=await setup({dashboard:0})
 const x=(await prep(call)).body.item
 api.fail=new SignWellError(0,'délai',true)
 const r=await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(r.status,502);assert.equal(r.body.uncertain,true);assert.equal(r.body.item.phase,'uncertain')
 api.fail=null
 assert.equal((await call({action:'sigCreate',id:x.id,confirm:true})).body.reused,true)
 assert.equal(api.calls.filter(c=>c[0]==='create').length,1,'aucune recréation automatique')
 let v=(await call({action:'sigOverview'})).body
 assert.equal(v.usage.used,1);assert.equal(v.usage.uncertain,1);assert.equal(v.gate.open,false)
 const y=(await prep(call,{},2)).body.item
 assert.equal((await call({action:'sigCreate',id:y.id,confirm:true})).status,403,'tout envoi réel bloqué tant qu’une opération est incertaine')
 // Document trouvé chez SignWell mais d'une autre demande : refusé.
 api.docs.set('doc-xx',{id:'doc-xx',status:'Draft',metadata:{cdb_envelope:'f'.repeat(24)}})
 assert.equal((await call({action:'sigReconcile',id:x.id,remoteId:'doc-xx',confirm:true})).status,409)
 api.docs.set('doc-ok',{id:'doc-ok',status:'Draft',metadata:{cdb_envelope:x.id}})
 const rec=await call({action:'sigReconcile',id:x.id,remoteId:'doc-ok',confirm:true})
 assert.equal(rec.body.item.phase,'draft')
 v=(await call({action:'sigOverview'})).body
 assert.equal(v.usage.uncertain,0);assert.equal(v.usage.used,1)
})
test('Refus certain (422, 401, 429) : réservation libérée, demande de nouveau préparable',async()=>{
 for(const s of [422,401,429]){
  const {call,api}=await setup({dashboard:0})
  const x=(await prep(call)).body.item
  api.fail=new SignWellError(s,'refus')
  const r=await call({action:'sigCreate',id:x.id,confirm:true})
  assert.equal(r.body.item.phase,'prepared');assert.equal(r.body.uncertain,false)
  assert.equal((await call({action:'sigOverview'})).body.usage.used,0)
 }
})
test('Absence confirmée manuellement : réservation libérée',async()=>{
 const {call,api}=await setup({dashboard:0})
 const x=(await prep(call)).body.item
 api.fail=new SignWellError(503,'x',true)
 await call({action:'sigCreate',id:x.id,confirm:true})
 const r=await call({action:'sigReconcile',id:x.id,notCreated:true,confirm:true})
 assert.equal(r.body.item.phase,'prepared');assert.equal((await call({action:'sigOverview'})).body.usage.used,0)
})
test('Cycle réel simulé : envoi, statut, relance limitée, signature, archive SHA-256, notifications',async()=>{
 const {call,api,alerts}=await setup()
 const x=(await prep(call)).body.item
 await call({action:'sigCreate',id:x.id,confirm:true})
 const s=await call({action:'sigSend',id:x.id,confirm:true})
 assert.equal(s.body.item.phase,'sent');assert.equal(s.body.item.remote.status,'Sent')
 assert.equal(api.calls.find(c=>c[0]==='send')[2].test_mode,false)
 assert.equal((await call({action:'sigOverview'})).body.usage.used,1,'un document, même avec envoi')
 assert.equal((await call({action:'sigRemind',id:x.id,confirm:true})).status,200)
 assert.equal((await call({action:'sigRemind',id:x.id,confirm:true},NOW+3600000)).status,429)
 assert.equal((await call({action:'sigDownload',id:x.id,file:'signed'})).status,409,'pas de PDF signé avant confirmation SignWell')
 const rid=s.body.item.remote.id;api.docs.get(rid).status='Completed'
 const done=await call({action:'sigSync',id:x.id})
 assert.equal(done.body.item.remote.status,'Completed');assert.ok(done.body.item.signedAt)
 const pdf=await call({action:'sigDownload',id:x.id,file:'signed'})
 assert.match(pdf.body.sha256,/^[a-f0-9]{64}$/)
 api.completedPdf=async()=>Buffer.from('%PDF-autre')
 assert.equal((await call({action:'sigDownload',id:x.id,file:'signed'})).body.sha256,pdf.body.sha256,'archive jamais remplacée')
 assert.ok(alerts.some(a=>a[0]==='signed'),'notification interne + boîte du studio (mode réel)')
 const lead=(await call({action:'sigOverview',lead:LEAD})).body.items
 assert.equal(lead.length,1)
})
test('Annulation possible uniquement pour un document envoyé',async()=>{
 const {call}=await setup()
 const x=(await prep(call)).body.item
 await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal((await call({action:'sigCancel',id:x.id,confirm:true})).status,409)
 await call({action:'sigSend',id:x.id,confirm:true})
 const r=await call({action:'sigCancel',id:x.id,confirm:true,reason:'Erreur'})
 assert.equal(r.body.item.remote.status,'Canceled')
})
test('Document modifié depuis la préparation : création refusée',async()=>{
 const {call,db,api}=await setup({live:false,dashboard:null})
 const x=(await prep(call,{mode:'test'})).body.item
 await db.setJSON('doc/'+LEAD+'/k1',{pdf:Buffer.from('%PDF-1.4 autre').toString('base64')})
 assert.equal((await call({action:'sigCreate',id:x.id,confirm:true})).status,409);assert.equal(api.calls.length,0)
})
test('Validation : dossier de test limité au mode test, signataires, documents étrangers',async()=>{
 const {call}=await setup()
 assert.equal((await call({action:'sigPrepare',lead:TESTLEAD,nonce:nonce(9),docs:['DEV-T-V1'],signers:[{name:'S',email:'contact@cdbprojects.com'}],subject:'x',mode:'live'})).status,400)
 assert.equal((await prep(call,{signers:[]},3)).status,400)
 assert.equal((await prep(call,{signers:[{name:'A',email:'a@x.fr'},{name:'B',email:'A@x.fr'}]},4)).status,400)
 assert.equal((await prep(call,{docs:['DEV-T-V1']},5)).status,404)
 assert.equal((await prep(call,{extras:[{name:'x',kind:'CGV',pdf:'PHN2Zz4='}]},6)).status,400,'PDF uniquement')
 assert.equal((await call({action:'sigCreate',id:'../../x',confirm:true})).status,400)
})
test('Compatibilité : anciennes références signature/ et dossiers sans demande intacts',async()=>{
 const {call,db}=await setup()
 await db.setJSON('signature/'+LEAD+'/k1',{id:'old-draft'})
 const before=JSON.stringify([...db.map.entries()].filter(([k])=>k.startsWith('lead/')||k.startsWith('signature/')))
 const x=(await prep(call)).body.item
 await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(JSON.stringify([...db.map.entries()].filter(([k])=>k.startsWith('lead/')||k.startsWith('signature/'))),before,'dossiers et brouillons existants non modifiés')
})

// ---------- Webhook ----------
const HOOK='hook-id-fictif'
const event=(type,time,docId,envId)=>({event:{type,time,hash:createHmac('sha256',HOOK).update(type+'@'+time).digest('hex')},data:{object:{id:docId,status:'Completed',metadata:{cdb_envelope:envId}}}})
test('Webhook : signature invalide, expirée, non configurée ; contenu jamais pris pour preuve',async()=>{
 const {call,api,db}=await setup()
 const x=(await prep(call)).body.item
 const rid=(await call({action:'sigCreate',id:x.id,confirm:true})).body.item.remote.id
 await call({action:'sigSend',id:x.id,confirm:true})
 const t=Math.floor(NOW/1000),deps={db,now:NOW,api,webhookId:HOOK}
 assert.equal((await handleEvent(event('document_completed',t,rid,x.id),{...deps,webhookId:''}))[0],503)
 const bad=event('document_completed',t,rid,x.id);bad.event.hash='0'.repeat(64)
 assert.equal((await handleEvent(bad,deps))[0],401)
 const forged=event('document_completed',t,rid,x.id);forged.event.type='document_signed'
 assert.equal((await handleEvent(forged,deps))[0],401)
 assert.equal((await handleEvent(event('document_completed',t-2*86400,rid,x.id),deps))[0],401,'rejeu ancien')
 assert.equal(verifyEvent({type:'a',time:1,hash:'zz'},HOOK),false)
 // Authentique mais SignWell indique toujours « Sent » : le contenu « Completed » n'est pas appliqué.
 assert.equal((await handleEvent(event('document_completed',t,rid,x.id),deps))[0],200)
 assert.equal((await call({action:'sigOverview'})).body.items[0].remote.status,'Sent')
})
test('Webhook : doublons, désordre, relecture API, échec puis nouvelle tentative',async()=>{
 const {call,api,db}=await setup()
 const x=(await prep(call)).body.item
 const rid=(await call({action:'sigCreate',id:x.id,confirm:true})).body.item.remote.id
 await call({action:'sigSend',id:x.id,confirm:true})
 const t=Math.floor(NOW/1000),deps={db,now:NOW,api,webhookId:HOOK}
 api.docs.get(rid).status='Completed'
 api.failGet=new SignWellError(500,'x')
 assert.equal((await handleEvent(event('document_completed',t,rid,x.id),deps))[0],503)
 api.failGet=null
 assert.equal((await handleEvent(event('document_completed',t,rid,x.id),deps))[0],200,'retraité après échec')
 const gets=api.calls.filter(c=>c[0]==='get').length
 assert.equal((await handleEvent(event('document_completed',t,rid,x.id),deps))[0],200)
 assert.equal(api.calls.filter(c=>c[0]==='get').length,gets,'doublon ignoré')
 api.docs.get(rid).status='Viewed'
 await handleEvent(event('document_viewed',t-60,rid,x.id),deps)
 assert.equal((await call({action:'sigOverview'})).body.items[0].remote.status,'Completed','statut final conservé')
 assert.equal((await handleEvent(event('document_completed',t+1,'doc-inconnu',x.id),deps))[0],200)
})

// ---------- Interface (cœur sans DOM) ----------
test('Interface : catégories, compteurs et préremplissage',()=>{
 assert.equal(cli.category({phase:'prepared'}),'Préparé')
 assert.equal(cli.category({phase:'draft',remote:{status:'Draft'}}),'Brouillon')
 assert.equal(cli.category({phase:'sent',remote:{status:'Viewed'}}),'En attente')
 assert.equal(cli.category({phase:'sent',remote:{status:'Completed'}}),'Signé')
 assert.equal(cli.category({phase:'uncertain'}),'À réconcilier')
 const c=cli.counts([{phase:'sent',sentAt:1,remote:{status:'Declined'}},{phase:'sent',sentAt:1,remote:{status:'Expired'}}])
 assert.equal(c.sent,2);assert.equal(c.declined,1);assert.equal(c.expired,1)
 const p=cli.prefill({name:'Camille Martin',email:'Camille@Client.fr',company:'Fictive',docs:[{ref:'CTR-1'}]})
 assert.equal(p.signer.email,'camille@client.fr');assert.equal(p.signer.first,'Camille');assert.match(p.subject,/CTR-1/)
 assert.equal(cli.prefill({}).signer.name,'')
})

test('Envoi incertain : aucune relance automatique, réconciliation par simple lecture',async()=>{
 const {call,api}=await setup()
 const x=(await prep(call)).body.item
 await call({action:'sigCreate',id:x.id,confirm:true})
 api.fail=new SignWellError(0,'délai',true)
 const r=await call({action:'sigSend',id:x.id,confirm:true})
 assert.equal(r.body.item.phase,'uncertain-send');api.fail=null
 assert.equal((await call({action:'sigSend',id:x.id,confirm:true})).status,409,'pas de nouvel envoi')
 assert.equal((await call({action:'sigCreate',id:x.id,confirm:true})).body.reused,true,'pas de recréation')
 assert.equal((await call({action:'sigOverview'})).body.gate.open,false)
 api.docs.get(r.body.item.remote.id).status='Sent'
 const rec=await call({action:'sigReconcile',id:x.id,confirm:true})
 assert.equal(rec.body.item.phase,'sent')
 assert.equal(api.calls.filter(c=>c[0]==='send').length,1);assert.equal(api.calls.filter(c=>c[0]==='create').length,1)
})
test('Anciennes références : listées et consultées en lecture seule, sans écriture ni recréation',async()=>{
 const {call,api,db}=await setup()
 const k1='1'.repeat(64),k2='2'.repeat(64)
 await db.setJSON('signature/'+LEAD+'/'+k1,{id:'legacy-doc'});await db.setJSON('signature/'+LEAD+'/'+k2,{pending:true})
 api.docs.set('legacy-doc',{id:'legacy-doc',status:'Draft'})
 const v=(await call({action:'sigOverview',lead:LEAD})).body
 assert.deepEqual(v.legacy.map(x=>[x.id,x.pending]).sort(),[['legacy-doc',false],[null,true]].sort())
 const writes=db.writes
 const r=await call({action:'sigLegacy',lead:LEAD,key:k1})
 assert.equal(r.body.status,'Draft');assert.equal(r.body.confirmed,true)
 const p=await call({action:'sigLegacy',lead:LEAD,key:k2})
 assert.equal(p.body.pending,true)
 assert.equal(db.writes,writes,'aucune écriture');assert.deepEqual(api.calls.map(c=>c[0]),['get'],'une seule lecture, aucune création')
 assert.equal((await call({action:'sigLegacy',lead:LEAD,key:'../x'})).status,400)
})
test('Envois réels désactivés par défaut et compteur présenté comme estimation',async()=>{
 assert.equal(sig.DEFAULTS.live,false);assert.equal(sig.DEFAULTS.dashboard,null)
 const db=new FakeStore()
 const [v]=await sig.handleSignatures({action:'sigOverview'},{db,now:NOW,api:fakeApi(),env:{SIGNWELL_API_KEY:KEY}})
 assert.equal(v.settings.live,false);assert.equal(v.settings.serverLive,false);assert.equal(v.gate.open,false);assert.equal(v.usage.estimated,true)
})
test('Brouillon : une création réussie après un refus efface la « Dernière erreur »',async()=>{
 const {call,api}=await setup()
 const x=(await prep(call,{mode:'test'})).body.item
 api.fail=new SignWellError(401,'Brouillon TEST · POST /documents · HTTP 401 · Vérification du compte requise')
 const ko=await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(ko.status,502);assert.match(ko.body.item.error,/Vérification du compte/)
 api.fail=null
 const ok=await call({action:'sigCreate',id:x.id,confirm:true})
 assert.equal(ok.status,200);assert.equal(ok.body.item.phase,'draft');assert.equal(ok.body.item.error,undefined)
 assert.equal(api.calls.at(-1)[1].test_mode,true,'mode TEST conservé')
})
