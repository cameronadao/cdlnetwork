// Migration messagerie : API réelle simulée, aucune requête ni donnée de production.
import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const {hash,owner}=await import('../netlify/functions/_shared/pipeline.mjs')
const db=getStore({name:'cdb-sales-v1'}),host='https://cdbprojects.com',id='b'.repeat(64),token='e'.repeat(64),hook='d'.repeat(64)
const context={deploy:{context:'production',published:true}}
const request=async(body,{suffix='',session=true}={})=>{
 const res=await handler(new Request(host+'/.netlify/functions/cdb-sales'+suffix,{method:'POST',headers:{origin:host,'x-cdb':'workspace',cookie:session?'__Host-cdbsales='+token:''},body:JSON.stringify(body)}),context)
 return {status:res.status,body:await res.json()}
}
const legacy={iv:'fake-iv',value:'fake-encrypted-token',tag:'fake-tag'}
await db.setJSON('connections/zoho-v1',legacy)
await db.setJSON('session/'+hash(token),{until:Date.now()+3600000})
await db.setJSON('hooks/'+hash(hook),{i:0})
await db.setJSON('lead/'+id,{id,name:'Client test',email:'client@example.test',form:'Saisie manuelle',stage:'Nouveau',revision:1,answers:[],sent:[],created:1,priority:'À qualifier',history:[{at:1,text:'Historique existant'}]})
Object.assign(process.env,{ZOHO_DC:'com',ZOHO_CLIENT_ID:'old-test-id',ZOHO_CLIENT_SECRET:'old-test-secret',ZOHO_REFRESH_TOKEN:'old-test-token',ZOHO_ACCOUNT_ID:'123',CAL_API_KEY:'fake-cal',APOLLO_API_KEY:'fake-apollo',SIGNWELL_API_KEY:'fake-signwell',OPENAI_API_KEY:'fake-openai',RESEND_API_KEY:'fake-resend',RESEND_FROM_EMAIL:'CDB Projects <downloads@transactional.cdbprojects.com>'})
const calls=[]
const fetchOriginal=globalThis.fetch
const previous=process.env.CDB_FINANCE_CONFIG
delete process.env.CDB_FINANCE_CONFIG
const now=Date.now()
globalThis.fetch=async (url,init={})=>{
 const parsed=new URL(url)
 if(parsed.hostname==='api.cal.com'){
  calls.push({type:'cal',status:parsed.searchParams.get('status')})
  return Response.json({data:[{start:new Date(now+3600000).toISOString(),title:'Rendez-vous test',attendees:[{email:'client@example.test'}]},{start:new Date(now).toISOString(),title:'Autre contact',attendees:[{email:'other@example.test'}]}]})
 }
 if(parsed.hostname==='api.resend.com'){
  calls.push({type:'resend',body:JSON.parse(init.body)})
  return Response.json({id:'simulated-resend-id'})
 }
 calls.push({type:'unexpected',host:parsed.hostname})
 throw new Error('Réseau interdit dans ce test')
}

test('La liste ne charge ni n’expose les anciens accès ; les actions Zoho sont refusées sans appel ni écriture',async()=>{
 const writes=db.writes
 const list=await request({action:'list'})
 assert.equal(list.status,200)
 assert.deepEqual(Object.keys(list.body.services).sort(),['Apollo','Cal','OpenAI','SignWell'])
 assert.equal(list.body.services.Cal,true);assert.equal(list.body.zoReady,undefined)
 assert.equal(list.body.rows[0].history[0].text,'Historique existant')
 assert.equal((await request({action:'zoConnect',code:'1000.fake123456789'})).status,403)
 assert.equal((await request({action:'channel',channel:'Zoho',id,revision:1})).status,403)
 assert.equal((await request({action:'channel',channel:'iCloud',id,revision:1})).status,403)
 assert.equal(db.writes,writes);assert.deepEqual(await db.get('connections/zoho-v1'),legacy)
 assert.equal(calls.length,0)
})
test('Cal.com conserve ses trois états et filtre les participants',async()=>{
 const cal=await request({action:'channel',channel:'Cal',id,revision:1})
 assert.equal(cal.status,200);assert.equal(cal.body.items.length,3)
 assert.deepEqual(cal.body.items.map(x=>x.status).sort(),['Annulé','Passé','À venir'].sort())
 assert.ok(cal.body.items.every(x=>x.subject==='Rendez-vous test'))
 assert.deepEqual(calls.splice(0).map(x=>x.status).sort(),['cancelled','past','upcoming'])
})
test('Journal manuel : nouvel échange et historique existant conservés, sans requête mail',async()=>{
 const result=await request({action:'save',id,revision:1,stage:'Nouveau',notes:'Note locale',channel:'E-mail',log:'Réponse reçue dans Apple Mail',amount:null,due:null})
 assert.equal(result.status,200)
 const lead=await db.get('lead/'+id)
 assert.equal(lead.history[0].text,'E-mail · Réponse reçue dans Apple Mail')
 assert.equal(lead.history[1].text,'Historique existant')
 assert.equal(lead.notes,'Note locale');assert.equal(lead.revision,2);assert.equal(calls.length,0)
})
test('Resend : code de connexion et notification Fillout de test, sans relance client ni duplication',async()=>{
 const login=await request({action:'login'},{session:false})
 assert.equal(login.status,200)
 const first=calls.shift();assert.equal(first.type,'resend');assert.equal(first.body.subject,'CDB Workspace · Connexion');assert.deepEqual(first.body.to,[owner]);assert.equal(first.body.reply_to,owner)
 const form={formId:'eipRPNyo7Rus',submissionId:'migration-unit-test',questions:[{name:'Nom complet',value:'TEST CDB Migration'},{name:'E-mail',value:owner},{name:'Entreprise',value:'CDB Projects'}]}
 const submit=await request(form,{suffix:'?hook='+hook,session:false})
 assert.equal(submit.status,200)
 const notice=calls.shift();assert.equal(notice.type,'resend');assert.match(notice.body.subject,/Nouvelle demande · Devis FR/);assert.deepEqual(notice.body.to,[owner]);assert.equal(notice.body.reply_to,owner)
 const lead=await db.get('lead/'+hash(form.formId+':'+form.submissionId))
 assert.equal(lead.stage,'Test');assert.equal(lead.due,null)
 assert.equal((await request(form,{suffix:'?hook='+hook,session:false})).status,200)
 assert.equal(calls.length,0)
})
test('Interface : quatre intégrations, mode manuel et cache JavaScript actualisé',async()=>{
 const source=await readFile(new URL('../js/workspace.js',import.meta.url),'utf8')
 const html=await readFile(new URL('../workspace.html',import.meta.url),'utf8')
 assert.doesNotMatch(source,/zoho|zoConfigured|zoReady|zoConnect/i)
 assert.match(source,/const connectionKeys=\['Cal','Apollo','SignWell','OpenAI'\]/)
 assert.match(source,/E-mails · suivi manuel/);assert.match(source,/Apple Mail \(iCloud\+\)/)
 assert.match(source,/Ajouter au journal/);assert.match(source,/Enregistrer le suivi/)
 assert.ok(Number(html.match(/workspace\.js\?v=crm(\d+)/)?.[1])>=37);assert.match(html,/data-management\.js\?v=dm3/)
 globalThis.fetch=fetchOriginal
 if(previous!==undefined)process.env.CDB_FINANCE_CONFIG=previous
})
