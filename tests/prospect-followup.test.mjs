import test from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {FakeStore,getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {handleProspecting,read,mutate,followActive}=await import('../netlify/functions/_shared/prospecting.mjs')
const {prospectReminders}=await import('../netlify/functions/_shared/prospect-reminders.mjs')
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const {hash,owner}=await import('../netlify/functions/_shared/pipeline.mjs')
const now=Date.now(),due=now+86400000
function setup(){
 const sales=new FakeStore(),pdb=new FakeStore()
 const call=a=>handleProspecting(a,{sales,pdb,now,leads:async()=>[],apolloReady:true})
 const create=async(kind,fields)=>(await call({action:'prCreate',kind,fields}))[0].id
 const get=async(kind,id)=>(await read(pdb,kind)).list.find(x=>x.id===id)
 const change=async(kind,id,fields)=>call({action:'prFollowup',kind,id,revision:(await get(kind,id)).rev,...fields})
 return {sales,pdb,call,create,get,change}
}
const log={op:'log',type:'Plaquette envoyée',channel:'E-mail',at:now-60000,text:'CDB_Entreprise.pdf envoyé'}
const plan={op:'plan',channel:'E-mail',title:'Relancer après la brochure',due}
test('prospects et entreprises : journal, planification, report, clôture sans dossier',async()=>{
 const e=setup()
 for(const kind of ['contacts','accounts']){
  const id=await e.create(kind,kind==='contacts'?{firstName:'Test',email:'x@example.org'}:{company:'Entreprise test'})
  assert.equal((await e.change(kind,id,log))[1],200)
  assert.equal((await e.change(kind,id,plan))[1],200)
  let r=await e.get(kind,id)
  assert.equal(r.followup.entries[0].text,log.text)
  assert.equal(r.followup.next.due,due)
  assert.equal((await e.call({action:'prFollowup',kind,id,revision:1,...plan}))[1],409)
  assert.equal((await e.change(kind,id,{...plan,due:due+86400000}))[1],200)
  assert.equal((await e.change(kind,id,{op:'done'}))[1],200)
  r=await e.get(kind,id)
  assert.equal(r.followup.next,null);assert.equal(r.followup.entries.length,2)
  assert.equal(r.followup.entries[0].type,'Action effectuée')
  assert.equal((await e.change(kind,id,{op:'done'}))[1],409)
 }
 assert.equal(e.sales.map.size,0)
})
test('validation, archive, opposition et refus : aucune prochaine action autorisée',async()=>{
 const e=setup(),kind='accounts',id=await e.create(kind,{company:'Test'})
 for(const bad of [{...plan,due:'demain'},{...plan,title:' '},{...plan,channel:'inconnu'},{...log,at:now+86400000},{...log,text:'x'.repeat(1201)}])assert.equal((await e.change(kind,id,bad))[1],400)
 await mutate(e.pdb,kind,list=>{list[0].registry={opposition:true}})
 assert.equal((await e.change(kind,id,plan))[1],409)
 assert.equal((await e.change(kind,id,log))[1],200)
 await mutate(e.pdb,kind,list=>{delete list[0].registry;list[0].status='Non intéressé'})
 assert.equal((await e.change(kind,id,plan))[1],409)
 await mutate(e.pdb,kind,list=>{list[0].status='Nouveau';list[0].archived={at:now}})
 assert.equal((await e.change(kind,id,log))[1],409)
 assert.equal(followActive(await e.get(kind,id)),false)
})
test('historique et action restent uniques après conversion et association entreprise',async()=>{
 const e=setup(),kind='contacts',id=await e.create(kind,{firstName:'Test',email:'x@example.org',company:'Test'})
 await e.change(kind,id,log);await e.change(kind,id,plan)
 const r=await e.get(kind,id),[c,status]=await e.call({action:'prConvert',id,revision:r.rev,confirm:true})
 assert.equal(status,200)
 let after=await e.get(kind,id),lead=await e.sales.get('lead/'+c.leadId)
 assert.equal(after.leadId,c.leadId);assert.deepEqual(after.followup,r.followup);assert.equal(lead.due,null)
 assert.equal(followActive(after,lead),true)
 const account=await e.create('accounts',{company:'Test'})
 await e.change('accounts',account,log)
 assert.equal((await e.call({action:'prLinkAccount',kind:'accounts',id:account,revision:(await e.get('accounts',account)).rev,leadId:c.leadId,confirm:true}))[1],200)
 assert.equal((await e.get('accounts',account)).followup.entries.length,1)
 assert.equal((await e.get('accounts',account)).leadId,c.leadId)
 assert.equal((await e.call({action:'prLinkAccount',kind:'accounts',id:account,revision:(await e.get('accounts',account)).rev,leadId:c.leadId,confirm:true}))[1],409)
 await e.sales.setJSON('lead/'+c.leadId,{...lead,stage:'Perdu'})
 assert.equal((await e.change(kind,id,plan))[1],409)
 assert.equal(followActive(after,{...lead,stage:'Perdu'}),false)
 assert.equal(e.sales.map.size,1)
})
test('fusion conserve les journaux, refuse les actions concurrentes, synchronisation conserve le suivi',async()=>{
 const e=setup(),kind='accounts',id=await e.create(kind,{company:'A',domain:'a.example.org'}),other=await e.create(kind,{company:'B',domain:'b.example.org'})
 await e.change(kind,id,log);await e.change(kind,other,log);await e.change(kind,id,plan);await e.change(kind,other,{...plan,title:'Autre action'})
 const merge=async()=>e.call({action:'prResolve',kind,id,target:other,revision:(await e.get(kind,id)).rev,decision:'merge'})
 assert.equal((await merge())[1],409)
 await e.change(kind,other,{op:'cancel'})
 assert.equal((await merge())[1],200)
 const r=await e.get(kind,other)
 assert.equal(r.followup.entries.length,2);assert.equal(r.followup.next.title,plan.title)
 await e.call({action:'prImport',kind,rows:[{company:'B',domain:'b.example.org',notes:'nouvelle note'}],final:true})
 assert.deepEqual((await e.get(kind,other)).followup,r.followup)
})
test('rappels internes uniquement, dédupliqués, opposition et refus exclus',async()=>{
 const e=setup(),kind='accounts'
 const a=await e.create(kind,{company:'Actif'}),b=await e.create(kind,{company:'Opposé'}),c=await e.create(kind,{company:'Refus'})
 for(const id of [a,b,c])await e.change(kind,id,{...plan,due:now-60000})
 await mutate(e.pdb,kind,list=>{list.find(x=>x.id===b).registry={opposition:true};list.find(x=>x.id===c).status='Non intéressé'})
 const stack=[],send=async(...args)=>stack.push(args)
 assert.equal((await prospectReminders({db:e.sales,pdb:e.pdb,now,send})).sent,1)
 assert.equal(stack[0][0],owner);assert.match(stack[0][1],/Actif/)
 assert.equal((await prospectReminders({db:e.sales,pdb:e.pdb,now,send})).sent,0)
 assert.equal(stack.length,1)
})
test('API CRM réelle : authentification, actions et absence de création implicite',async()=>{
 const origin='https://cdbprojects.com',token='d'.repeat(64),db=getStore({name:'cdb-sales-v1'})
 const post=(body,cookie='')=>handler(new Request(origin+'/.netlify/functions/cdb-sales',{method:'POST',headers:{origin,'X-CDB':'workspace',cookie},body:JSON.stringify(body)}),{deploy:{context:'production',published:true}})
 const bad=await post({action:'prFollowup',kind:'accounts',id:'a'.repeat(24),...plan})
 assert.equal(bad.status,401)
 await db.setJSON('session/'+hash(token),{until:Date.now()+60000})
 const cookie='__Host-cdbsales='+token
 const r=await (await post({action:'prCreate',kind:'accounts',fields:{company:'CRM fictif'}},cookie)).json()
 const res=await post({action:'prFollowup',kind:'accounts',id:r.id,revision:1,...plan},cookie)
 assert.equal(res.status,200);assert.equal((await res.json()).followup.next.due,due)
 assert.equal((await db.list({prefix:'lead/'})).blobs.length,0)
})
