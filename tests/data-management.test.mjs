// Tests SIMULÉS de la gestion des données (archivage, corbeille, restauration, purge, duplication).
// Netlify Blobs est remplacé par un magasin en mémoire ; tout appel réseau fait échouer le test.
// Aucune donnée réelle. Lancer avec : node --test tests/data-management.test.mjs
import {test} from 'node:test'
import {register} from 'node:module'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {FakeStore,getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const net=[]
globalThis.fetch=async url=>{net.push(String(url));throw Error('Réseau interdit pendant les tests : '+url)}
const dm=await import('../netlify/functions/_shared/data-management.mjs')
const pr=await import('../netlify/functions/_shared/prospecting.mjs')
await import('../js/data-management.js')
const cli=globalThis.CDBData

const NOW=Date.UTC(2026,11,20,12),DAY=86400000
const L=n=>String(n).repeat(64).slice(0,64),P=n=>String(n).padStart(24,'0')
const sha=s=>createHash('sha256').update(s).digest('hex')
function lead(id,extra={}){return {id,name:'Client '+id[0],email:'client'+id[0]+'@exemple.fr',form:'Saisie manuelle',stage:'Nouveau',answers:[],sent:[],created:NOW-DAY,priority:'À qualifier',revision:1,...extra}}
async function setup(){
 const db=new FakeStore(),pdb=new FakeStore()
 const call=async(a,now=NOW)=>{const [body,status]=await dm.handleData(a,{db,pdb,now});return {body,status}}
 const L0=async id=>(await db.get('lead/'+id))
 return {db,pdb,call,L0}
}
const item=(r,extra={})=>({type:'lead',id:r.id,revision:r.revision,...extra})

test('Archivage et désarchivage : relance suspendue, consultable, relance dépassée non réactivée',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(1),{due:NOW+2*DAY,cadence:{start:NOW,index:0,stage:'Nouveau'}}),b=lead(L(2),{due:NOW+DAY})
 await db.setJSON('lead/'+a.id,a);await db.setJSON('lead/'+b.id,b)
 let v=await call({action:'dmArchive',items:[item(a),item(b)]})
 assert.equal(v.status,200);assert.equal(v.body.done,2)
 let x=await L0(a.id)
 assert.ok(x.archived);assert.equal(x.due,null);assert.equal(x.cadence,undefined);assert.equal(x.id,a.id);assert.equal(x.revision,2)
 assert.match(x.history[0].text,/Archivé/)
 // Double clic : déjà archivé, aucune écriture supplémentaire.
 const writes=db.writes
 v=await call({action:'dmArchive',items:[item(a)]})
 assert.equal(v.body.results[0].already,true);assert.equal(db.writes,writes)
 // Désarchivage avant l'échéance : relance et cadence rétablies.
 v=await call({action:'dmUnarchive',items:[{type:'lead',id:a.id,revision:2}]})
 x=await L0(a.id);assert.equal(x.archived,undefined);assert.equal(x.due,NOW+2*DAY);assert.equal(x.cadence.stage,'Nouveau')
 // Désarchivage après l'échéance : relance obsolète non réactivée.
 v=await call({action:'dmUnarchive',items:[{type:'lead',id:b.id,revision:2}]},NOW+3*DAY)
 x=await L0(b.id);assert.equal(x.due,null);assert.match(x.history[0].text,/non réactivée/)
})

test('Corbeille : suppression logique, restauration sans doublon, double clic idempotent',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(3),{due:NOW+DAY,docs:[{ref:'DEV-2026-3333333333-V1',key:'k',kind:'Devis',net:10000,at:NOW}],reports:[{created:NOW-5,when:NOW-5,subject:'Appel',body:'x'}]})
 await db.setJSON('lead/'+a.id,a)
 const deps=await call({action:'dmDeps',op:'trash',items:[item(a)]})
 assert.equal(deps.body.results[0].ok,true)
 assert.ok(deps.body.results[0].relations.some(t=>/document\(s\) PDF conservé/.test(t)))
 assert.equal((await L0(a.id)).deleted,undefined,'dmDeps n’écrit rien')
 let v=await call({action:'dmTrash',items:[item(a)]})
 assert.equal(v.body.done,1)
 let x=await L0(a.id)
 assert.equal(x.deleted.at,NOW);assert.equal(x.deleted.prev.due,NOW+DAY);assert.equal(x.deleted.expires,NOW+30*DAY);assert.equal(x.due,null)
 assert.equal(x.docs.length,1);assert.equal(x.reports.length,1,'relations conservées')
 v=await call({action:'dmTrash',items:[item(a)]})
 assert.equal(v.body.results[0].already,true)
 const bin=(await call({action:'dmBin'})).body
 assert.equal(bin.items.length,1);assert.equal(bin.items[0].ref,'DOS-33333333');assert.equal(bin.items[0].previous,'Nouveau');assert.equal(bin.items[0].protected,false)
 v=await call({action:'dmRestore',items:[{type:'lead',id:a.id,revision:x.revision}]})
 assert.equal(v.body.done,1)
 x=await L0(a.id)
 assert.equal(x.deleted,undefined);assert.equal(x.due,NOW+DAY);assert.equal(x.id,a.id)
 assert.equal((await db.list({prefix:'lead/'})).blobs.length,1,'aucun doublon créé')
 v=await call({action:'dmRestore',items:[{type:'lead',id:a.id,revision:x.revision}]})
 assert.equal(v.body.results[0].already,true)
 assert.equal((await call({action:'dmBin'})).body.items.length,0)
 assert.ok((await call({action:'dmBin'})).body.audit.every(e=>!JSON.stringify(e).includes('@')),'historique sans e-mail')
})

test('Suppression bloquée : dossier envoyé, payé, signé ou avec signature transmise ; archivage proposé',async()=>{
 const {db,call}=await setup()
 const sent=lead(L(4),{sent:[{key:'f',kind:'Devis',ref:'DEV-2026-4444444444-V1',at:NOW}],stage:'Devis envoyé'})
 const paid=lead(L(5),{payments:{'x-advance':{id:'cs_x',status:'paid'}},stage:'Signé'})
 const env=lead(L(6))
 for(const r of [sent,paid,env])await db.setJSON('lead/'+r.id,r)
 await db.setJSON('sw/env/'+P(1),{id:P(1),lead:env.id,phase:'sent',remote:{id:'doc-1',status:'Sent'},reservation:'2026-12',docs:[],revision:3})
 const v=await call({action:'dmTrash',items:[item(sent),item(paid),item(env)]})
 assert.equal(v.body.done,0);assert.equal(v.body.failed,3)
 assert.match(v.body.results[0].error,/envoyé.*Archive le dossier/)
 assert.match(v.body.results[1].error,/paiement Stripe/)
 assert.match(v.body.results[2].error,/transmise\(s\) à SignWell/)
 // L'archivage reste possible.
 assert.equal((await call({action:'dmArchive',items:[item(paid)]})).body.done,1)
})

test('Suppression définitive : autorisée après corbeille, dépendances revérifiées, prospect dissocié, PDF effacés',async()=>{
 const {db,pdb,call,L0}=await setup()
 const a=lead(L(7),{docs:[{ref:'DEV-2026-7777777777-V1',key:'k7',kind:'Devis',net:100,at:NOW}]})
 await db.setJSON('lead/'+a.id,a);await db.setJSON('doc/'+a.id+'/k7',{pdf:'JVBERi0x'})
 await pdb.setJSON('list/contacts',{items:[{id:P(9),kind:'contacts',firstName:'Ana',email:'ana@x.fr',leadId:a.id,status:'Converti',rev:2}]})
 let v=await call({action:'dmPurge',items:[item(a)],confirm:'SUPPRIMER'})
 assert.match(v.body.results[0].error,/corbeille/,'purge impossible hors corbeille')
 await call({action:'dmTrash',items:[item(a)]})
 const rev=(await L0(a.id)).revision
 v=await call({action:'dmPurge',items:[{type:'lead',id:a.id,revision:rev}]})
 assert.equal(v.status,400,'confirmation renforcée exigée')
 const deps=await call({action:'dmDeps',op:'purge',items:[{type:'lead',id:a.id,revision:rev}]})
 assert.ok(deps.body.results[0].relations.some(t=>/dissocié/.test(t)))
 v=await call({action:'dmPurge',items:[{type:'lead',id:a.id,revision:rev}],confirm:'SUPPRIMER'})
 assert.equal(v.body.done,1)
 assert.equal(await L0(a.id),null);assert.equal(await db.get('doc/'+a.id+'/k7'),null)
 const p=(await pdb.get('list/contacts')).items[0]
 assert.equal(p.leadId,undefined);assert.equal(p.status,'Qualifié');assert.equal(p.rev,3)
 const audit=(await call({action:'dmBin'})).body.audit
 assert.deepEqual(audit.map(e=>e.op).sort(),['Mise à la corbeille','Suppression définitive'])
})

test('Suppression définitive bloquée par une demande de signature locale liée',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(8))
 await db.setJSON('lead/'+a.id,a)
 await db.setJSON('sw/env/'+P(2),{id:P(2),lead:a.id,phase:'prepared',remote:null,reservation:null,docs:[],revision:1})
 const t=await call({action:'dmTrash',items:[item(a)]})
 assert.equal(t.body.done,1,'corbeille autorisée (réversible)')
 const v=await call({action:'dmPurge',items:[{type:'lead',id:a.id,revision:2}],confirm:'SUPPRIMER'})
 assert.equal(v.body.failed,1);assert.match(v.body.results[0].error,/demandes de signature locales/)
 assert.ok(await L0(a.id))
 const bin=(await call({action:'dmBin'})).body.items
 assert.equal(bin[0].protected,true)
})

test('Signatures : document signé protégé, demande transmise non supprimable, brouillon local supprimable sans toucher au quota',async()=>{
 const {db,call}=await setup()
 const usage={reservations:{'env:x':{state:'confirmed'}},used:4}
 await db.setJSON('sw/usage/2026-12',usage)
 await db.setJSON('sw/env/'+P(3),{id:P(3),lead:L(1),title:'Contrat signé',phase:'sent',remote:{id:'doc-3',status:'Completed'},signedAt:NOW,archive:{sha256:'a'.repeat(64)},docs:[],revision:5})
 await db.setJSON('sw/file/'+P(3)+'/signed',{pdf:'JVBERi0',sha256:'a'.repeat(64)})
 await db.setJSON('sw/env/'+P(4),{id:P(4),lead:L(1),title:'Envoyé',phase:'sent',remote:{id:'doc-4',status:'Sent'},reservation:'2026-12',docs:[],revision:2})
 await db.setJSON('sw/env/'+P(5),{id:P(5),lead:L(1),title:'Local',phase:'prepared',remote:null,reservation:null,docs:[{source:'upload',key:'extra-0'}],revision:1})
 await db.setJSON('sw/file/'+P(5)+'/extra-0',{pdf:'JVBERi0'})
 const env=(id,r)=>({type:'envelope',id:P(id),revision:r})
 let v=await call({action:'dmTrash',items:[env(3,5),env(4,2),env(5,1)]})
 assert.match(v.body.results[0].error,/signé : protégé/);assert.match(v.body.results[1].error,/transmise à SignWell/);assert.equal(v.body.results[2].ok,true)
 assert.equal((await call({action:'dmArchive',items:[env(3,5)]})).body.done,1,'signé : archivage possible')
 v=await call({action:'dmPurge',items:[env(5,2)],confirm:'SUPPRIMER'})
 assert.equal(v.body.done,1)
 assert.equal(await db.get('sw/env/'+P(5)),null);assert.equal(await db.get('sw/file/'+P(5)+'/extra-0'),null)
 assert.deepEqual(await db.get('sw/usage/2026-12'),usage,'quota et réservations inchangés')
 assert.ok(await db.get('sw/file/'+P(3)+'/signed'),'preuve de signature conservée')
 assert.equal((await db.get('sw/env/'+P(3))).archive.sha256,'a'.repeat(64))
 assert.equal(net.length,0,'aucun appel SignWell')
})

test('Signatures : une demande placée dans la corbeille est bloquée et masquée côté SignWell',async()=>{
 const sig=await import('../netlify/functions/_shared/signatures.mjs')
 const db=new FakeStore(),calls=[]
 const api=new Proxy({},{get:(_,k)=>async()=>{calls.push(k);throw Error('interdit')}})
 await db.setJSON('lead/'+L(1),lead(L(1)))
 await db.setJSON('sw/env/'+P(6),{id:P(6),lead:L(1),title:'Local',phase:'prepared',remote:null,reservation:null,docs:[],signers:[],revision:2,deleted:{at:NOW}})
 const deps={db,now:NOW,api,env:{SIGNWELL_API_KEY:'k',SIGNWELL_LIVE_ENABLED:'true'}}
 let [body,status]=await sig.handleSignatures({action:'sigCreate',id:P(6),confirm:true},deps)
 assert.equal(status,409);assert.equal(calls.length,0)
 ;[body]=await sig.handleSignatures({action:'sigOverview'},deps)
 assert.equal(body.items.length,0)
 await db.setJSON('lead/'+L(2),lead(L(2),{deleted:{at:NOW}}))
 ;[body,status]=await sig.handleSignatures({action:'sigPrepare',lead:L(2),nonce:'a'.repeat(16)},deps)
 assert.equal(status,409)
})

test('Contact partagé entre plusieurs dossiers : seul le dossier choisi est concerné',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(1),{email:'meme@exemple.fr'}),b=lead(L(2),{email:'Meme@exemple.fr '}),c=lead(L(3),{email:'meme@exemple.fr'})
 for(const r of [a,b,c])await db.setJSON('lead/'+r.id,r)
 const d=await call({action:'dmDeps',op:'trash',items:[item(a)]})
 assert.ok(d.body.results[0].relations.some(t=>/partagé avec 2 autre/.test(t)))
 await call({action:'dmTrash',items:[item(a)]})
 assert.equal((await L0(b.id)).deleted,undefined);assert.equal((await L0(c.id)).revision,1)
})

test('Opportunité liée à une relance : la tâche planifiée ne relance ni ne notifie un dossier supprimé ou archivé',async()=>{
 const sales=getStore({name:'cdb-sales-v1'})
 const a=lead(L(1),{form:'Devis FR',due:Date.now()-1000,stage:'Devis envoyé',cadence:{start:1,index:0,stage:'Devis envoyé'}})
 const b=lead(L(2),{form:'Devis FR',due:Date.now()-1000,stage:'Contacté'})
 await sales.setJSON('lead/'+a.id,{...a,deleted:{at:1,prev:{due:a.due}}})
 await sales.setJSON('lead/'+b.id,{...b,archived:{at:1}})
 const before=net.length
 const {default:reminders}=await import('../netlify/functions/cdb-reminders.mjs')
 await reminders(new Request('https://cdbprojects.com/'),{deploy:{context:'production',published:true}})
 assert.equal(net.length,before,'aucun e-mail de relance envoyé')
 assert.equal((await sales.list({prefix:'notice/'})).blobs.length,0)
 assert.equal((await sales.get('lead/'+a.id)).cadence.index,0,'cadence non avancée')
})

test('Actions groupées : réussites et échecs partiels, limite de lot, éléments invalides',async()=>{
 const {db,call}=await setup()
 const ok1=lead(L(1)),ok2=lead(L(2)),blocked=lead(L(3),{stage:'Signé'}),stale=lead(L(4),{revision:7})
 for(const r of [ok1,ok2,blocked,stale])await db.setJSON('lead/'+r.id,r)
 const v=await call({action:'dmTrash',items:[item(ok1),item(ok2),item(blocked),{type:'lead',id:stale.id,revision:1},{type:'lead',id:L(9),revision:1}]})
 assert.equal(v.status,200);assert.equal(v.body.done,2);assert.equal(v.body.failed,3)
 assert.equal(v.body.results[3].status,409);assert.equal(v.body.results[4].status,404)
 const many=Array.from({length:51},(_,i)=>({type:'lead',id:i.toString(16).padStart(64,'0'),revision:1}))
 assert.equal((await call({action:'dmTrash',items:many})).status,400)
 assert.equal((await call({action:'dmTrash',items:[{type:'lead',id:'../x',revision:1}]})).status,400)
 assert.equal((await call({action:'dmTrash',items:[item(ok1),item(ok1)]})).status,400,'doublon refusé')
})

test('Écritures concurrentes : etag vérifié, aucune perte de modification',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(5))
 await db.setJSON('lead/'+a.id,a)
 const real=db.setJSON.bind(db)
 let once=true
 db.setJSON=async(k,data,opts)=>{if(once&&k==='lead/'+a.id&&opts?.onlyIfMatch){once=false;await real(k,{...(await db.get(k)),notes:'modif parallèle'})}return real(k,data,opts)}
 const v=await call({action:'dmArchive',items:[item(a)]})
 assert.equal(v.body.results[0].status,409)
 const x=await L0(a.id);assert.equal(x.notes,'modif parallèle');assert.equal(x.archived,undefined)
})

test('Accès non authentifié et hors production refusé pour toutes les actions de gestion des données',async()=>{
 const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
 const host='https://cdbprojects.com'
 const req=(body,cookie='')=>new Request(host+'/.netlify/functions/cdb-sales',{method:'POST',headers:{origin:host,cookie,'x-cdb':'workspace','content-type':'application/json'},body:JSON.stringify(body)})
 for(const action of ['dmBin','dmTrash','dmPurge','dmEmpty','dmSettings','dmDuplicate','trashQuote']){
  assert.equal((await handler(req({action,items:[]}),{deploy:{context:'production',published:true}})).status,401,action)
  assert.equal((await handler(req({action}),{deploy:{context:'deploy-preview',published:true}})).status,403,action)
 }
 const token='c'.repeat(64),sales=getStore({name:'cdb-sales-v1'})
 await sales.setJSON('session/'+sha(token),{until:Date.now()+60000})
 const r=await handler(req({action:'dmBin'},'__Host-cdbsales='+token),{deploy:{context:'production',published:true}})
 assert.equal(r.status,200);assert.ok(Array.isArray((await r.json()).items))
})

test('Conservation : purge automatique désactivée par défaut, durée respectée, éléments protégés exclus',async()=>{
 const {db,pdb,call,L0}=await setup()
 const old=lead(L(1),{deleted:{at:NOW-40*DAY,prev:{stage:'Nouveau'}}}),recent=lead(L(2),{deleted:{at:NOW-10*DAY,prev:{stage:'Nouveau'}}}),prot=lead(L(3),{deleted:{at:NOW-40*DAY,prev:{}}})
 for(const r of [old,recent,prot])await db.setJSON('lead/'+r.id,r)
 await db.setJSON('sw/env/'+P(1),{id:P(1),lead:prot.id,phase:'prepared',docs:[],revision:1})
 assert.deepEqual(await dm.autoPurge({db,pdb,now:NOW}),{disabled:true,purged:0})
 assert.ok(await L0(old.id))
 let s=(await call({action:'dmSettings'})).body.settings
 assert.equal(s.autoPurge,false);assert.equal(s.retentionDays,30)
 assert.equal((await call({action:'dmSettings',autoPurge:true,revision:0})).status,400,'confirmation exigée')
 assert.equal((await call({action:'dmSettings',retentionDays:3,revision:0})).status,400)
 s=(await call({action:'dmSettings',autoPurge:true,confirm:true,retentionDays:30,revision:0})).body.settings
 assert.equal(s.autoPurge,true)
 const r=await dm.autoPurge({db,pdb,now:NOW})
 assert.equal(r.purged,1)
 assert.equal(await L0(old.id),null);assert.ok(await L0(recent.id),'conservation non échue');assert.ok(await L0(prot.id),'protégé')
})

test('Prospects : suppression locale, non-réapparition après synchronisation Apollo, réimport explicite',async()=>{
 const {pdb,call}=await setup()
 const apolloId='a1b2c3d4e5f6a7b8c9d0e1f2'
 const raw=[{apolloId,firstName:'Léa',lastName:'Durand',email:'lea@societe.fr',company:'Société'}]
 const sync=async()=>{const [body]=await pr.handleProspecting({action:'prSync',kind:'contacts',page:1},{pdb,sales:new FakeStore(),now:NOW,apolloReady:true,search:async()=>({items:raw,totalPages:1,totalEntries:1}),leads:async()=>[]});return body}
 await sync()
 let list=(await pdb.get('list/contacts')).items
 const id=list[0].id
 let v=await call({action:'dmTrash',items:[{type:'prospect',kind:'contacts',id,revision:list[0].rev}]})
 assert.equal(v.body.done,1)
 await sync()
 list=(await pdb.get('list/contacts')).items
 assert.equal(list.length,1);assert.ok(list[0].deleted,'reste dans la corbeille après synchronisation')
 v=await call({action:'dmPurge',items:[{type:'prospect',kind:'contacts',id,revision:list[0].rev}],confirm:'SUPPRIMER'})
 assert.equal(v.body.done,1)
 const run=await sync()
 assert.equal((await pdb.get('list/contacts')).items.length,0,'non recréé par Apollo')
 assert.equal(run.run.ignored,1)
 const tomb=await pdb.get('meta/tomb-contacts')
 assert.ok(!JSON.stringify(tomb).includes(apolloId),'marqueur sans identifiant en clair')
 assert.equal((await call({action:'dmBin'})).body.tombstones.contacts,1)
 await call({action:'dmUntomb',kind:'contacts',confirm:true})
 await sync()
 assert.equal((await pdb.get('list/contacts')).items.length,1,'réimport explicite possible')
 assert.equal(net.length,0)
})

test('Prospects : archivage, mise à jour refusée dans la corbeille, conversion refusée',async()=>{
 const {pdb,call}=await setup()
 await pdb.setJSON('list/contacts',{items:[{id:P(1),kind:'contacts',firstName:'A',lastName:'B',email:'a@b.fr',status:'Nouveau',rev:1}]})
 assert.equal((await call({action:'dmArchive',items:[{type:'prospect',kind:'contacts',id:P(1),revision:1}]})).body.done,1)
 assert.equal((await call({action:'dmTrash',items:[{type:'prospect',kind:'contacts',id:P(1),revision:2}]})).body.done,1)
 const deps={pdb,sales:new FakeStore(),now:NOW,leads:async()=>[]}
 let [body,status]=await pr.handleProspecting({action:'prUpdate',kind:'contacts',items:[{id:P(1),revision:3}],status:'Qualifié'},deps)
 assert.equal(status,409,'fiche dans la corbeille : mise à jour refusée')
 assert.equal((await pdb.get('list/contacts')).items[0].status,'Nouveau')
 ;[body,status]=await pr.handleProspecting({action:'prConvert',id:P(1),revision:3,confirm:true},deps)
 assert.equal(status,409)
})

test('Devis et contrats en brouillon : corbeille, restauration, purge sans réattribution de référence ; versions envoyées protégées',async()=>{
 const {db,call,L0}=await setup()
 const ref1='DEV-2026-1111111111-V1',ref2='DEV-2026-1111111111-V2'
 const a=lead(L(1),{stage:'Contacté',amount:200,docs:[{ref:ref2,key:'k2',kind:'Devis',net:20000,monthly:0,at:NOW},{ref:ref1,key:'k1',kind:'Devis',net:10000,monthly:0,at:NOW-DAY}]})
 await db.setJSON('lead/'+a.id,a);await db.setJSON('doc/'+a.id+'/k1',{pdf:'JVBERi0x'});await db.setJSON('doc/'+a.id+'/k2',{pdf:'JVBERi0y'})
 const doc=(ref,rev)=>({type:'doc',lead:a.id,ref,revision:rev})
 let v=await call({action:'dmTrash',items:[doc(ref2,1)]})
 assert.equal(v.body.done,1)
 let x=await L0(a.id);assert.equal(x.amount,100,'montant recalculé');assert.equal(x.quoteBin[0].trashedAt,NOW)
 const bin=(await call({action:'dmBin'})).body.items
 assert.equal(bin[0].type,'doc');assert.equal(bin[0].ref,ref2)
 v=await call({action:'dmPurge',items:[doc(ref2,2)],confirm:'SUPPRIMER'})
 assert.equal(v.body.done,1)
 x=await L0(a.id);assert.equal(x.quoteBin.length,0);assert.equal(x.voidRefs.Devis,1);assert.equal(await db.get('doc/'+a.id+'/k2'),null)
 // Version envoyée : protégée.
 await db.setJSON('sent/'+sha(a.id+'Devis'+'JVBERi0x'),{at:NOW})
 v=await call({action:'dmTrash',items:[doc(ref1,3)]})
 assert.match(v.body.results[0].error,/envoyée/)
 // Contrat en brouillon (devis accepté, non envoyé) : supprimable ; contrat joint à une signature : protégé.
 const c=lead(L(2),{stage:'Devis accepté',docs:[{ref:'CTR-2026-2222222222-V1',key:'c1',kind:'Contrat',net:100,at:NOW},{ref:'DEV-2026-2222222222-V1',key:'d1',kind:'Devis',net:100,at:NOW-1}]})
 await db.setJSON('lead/'+c.id,c);await db.setJSON('doc/'+c.id+'/c1',{pdf:'JVBERi0c'})
 await db.setJSON('sw/env/'+P(1),{id:P(1),lead:c.id,phase:'prepared',docs:[{source:'crm',key:'c1'}],revision:1})
 v=await call({action:'dmTrash',items:[{type:'doc',lead:c.id,ref:'CTR-2026-2222222222-V1',revision:1}]})
 assert.match(v.body.results[0].error,/demande de signature/)
 await db.delete('sw/env/'+P(1))
 v=await call({action:'dmTrash',items:[{type:'doc',lead:c.id,ref:'CTR-2026-2222222222-V1',revision:1}]})
 assert.equal(v.body.done,1)
})

test('Comptes rendus : modification, corbeille, restauration et purge',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(1),{reports:[{created:NOW-9,when:NOW-9,subject:'Appel',body:'Texte',channel:'Appel',due:NOW+DAY}],due:NOW+DAY})
 await db.setJSON('lead/'+a.id,a)
 let v=await call({action:'dmEdit',type:'report',lead:a.id,at:NOW-9,revision:1,fields:{subject:'Appel corrigé',body:'Nouveau texte',channel:'Visio'}})
 assert.equal(v.status,200)
 let x=await L0(a.id);assert.equal(x.reports[0].subject,'Appel corrigé');assert.equal(x.reports[0].when,NOW-9);assert.equal(x.due,NOW+DAY)
 assert.equal((await call({action:'dmEdit',type:'report',lead:a.id,at:NOW-9,revision:1,fields:{subject:'x',body:'y'}})).status,409,'révision périmée')
 const r={type:'report',lead:a.id,at:NOW-9}
 assert.equal((await call({action:'dmTrash',items:[{...r,revision:2}]})).body.done,1)
 x=await L0(a.id);assert.equal(x.reports.length,0);assert.equal(x.reportBin.length,1)
 assert.equal((await call({action:'dmRestore',items:[{...r,revision:3}]})).body.done,1)
 x=await L0(a.id);assert.equal(x.reports.length,1);assert.equal(x.reports[0].deleted,undefined)
 await call({action:'dmTrash',items:[{...r,revision:4}]})
 assert.equal((await call({action:'dmPurge',items:[{...r,revision:5}],confirm:'SUPPRIMER'})).body.done,1)
 x=await L0(a.id);assert.equal(x.reportBin.length,0);assert.equal(x.reports.length,0)
})

test('Duplication : nouvel identifiant, aucune signature, paiement, Apollo ni historique copié ; double clic sans doublon',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(1),{stage:'Signé',amount:900,docs:[{ref:'x',key:'k',kind:'Devis'}],sent:[{key:'f'}],payments:{p:{id:'cs_1'}},apollo:{name:'X',linkedin:'https://linkedin.com/in/x'},prospect:{id:P(1),apolloId:'abcdefabcdef'},reports:[{subject:'s'}],history:[{at:1,text:'h'}],tasks:[{title:'Maquette',state:'Livré',date:'2026-01-01'}],registry:{name:'SAS X',siren:'123456789'}})
 await db.setJSON('lead/'+a.id,a)
 const nonce='f'.repeat(16)
 const v=await call({action:'dmDuplicate',id:a.id,nonce})
 assert.equal(v.status,200);assert.notEqual(v.body.id,a.id)
 const d=await L0(v.body.id)
 assert.equal(d.stage,'Nouveau');assert.equal(d.amount,900);assert.deepEqual(d.sent,[])
 for(const k of ['docs','payments','apollo','prospect','reports','quoteBin','cadence'])assert.equal(d[k],undefined,k)
 assert.deepEqual(d.tasks,[{title:'Maquette',date:'',state:'Prévu'}]);assert.equal(d.registry.siren,'123456789')
 assert.equal(d.history.length,1);assert.equal(d.duplicateOf,a.id)
 const again=await call({action:'dmDuplicate',id:a.id,nonce})
 assert.equal(again.body.id,v.body.id);assert.equal(again.body.reused,true)
 assert.equal((await db.list({prefix:'lead/'})).blobs.length,2)
})

test('Compatibilité avec les anciennes données : dossier sans révision, ancienne corbeille des devis',async()=>{
 const {db,call,L0}=await setup()
 const old={id:L(3),name:'Ancien',email:'ancien@exemple.fr',form:'Devis FR',stage:'Contacté',answers:[],sent:[],created:1,quoteBin:[{ref:'DEV-2025-3333333333-V1',key:'q',kind:'Devis',net:100,at:1}]}
 await db.setJSON('lead/'+old.id,old)
 const bin=(await call({action:'dmBin'})).body.items
 assert.equal(bin.length,1);assert.equal(bin[0].deletedAt,null)
 assert.equal((await call({action:'dmArchive',items:[{type:'lead',id:old.id,revision:0}]})).body.done,1)
 assert.equal((await L0(old.id)).revision,1)
})

test('Vider la corbeille : confirmation renforcée, éléments protégés conservés',async()=>{
 const {db,call,L0}=await setup()
 const a=lead(L(1),{deleted:{at:NOW,prev:{}}}),b=lead(L(2),{deleted:{at:NOW,prev:{}}})
 await db.setJSON('lead/'+a.id,a);await db.setJSON('lead/'+b.id,b)
 await db.setJSON('sw/env/'+P(1),{id:P(1),lead:b.id,phase:'prepared',docs:[],revision:1})
 assert.equal((await call({action:'dmEmpty',confirm:'oui'})).status,400)
 const v=await call({action:'dmEmpty',confirm:'VIDER LA CORBEILLE'})
 assert.equal(v.body.purged,1);assert.equal(v.body.protected,1)
 assert.equal(await L0(a.id),null);assert.ok(await L0(b.id))
})

test('Navigateur : filtres Actifs / Archivés / Tous, statistiques et calendrier cohérents',()=>{
 const rows=[{id:'a',stage:'Nouveau',due:5},{id:'b',stage:'Signé',archived:{at:1},amount:10},{id:'c',stage:'Contacté',deleted:{at:1}},{id:'d',stage:'Contacté',archived:{at:1}}]
 assert.deepEqual(rows.filter(r=>cli.inScope(r,'Actifs')).map(r=>r.id),['a'])
 assert.deepEqual(rows.filter(r=>cli.inScope(r,'Archivés')).map(r=>r.id),['b','d'])
 assert.deepEqual(rows.filter(r=>cli.inScope(r,'Tous')).map(r=>r.id),['a','b','d'])
 // Pipeline, relances et calendrier : actifs uniquement. Historique (gagné) : archivés inclus, supprimés exclus.
 assert.deepEqual(rows.filter(cli.inPipeline).map(r=>r.id),['a'])
 assert.deepEqual(rows.filter(cli.inHistory).map(r=>r.id),['a','b','d'])
 assert.deepEqual(cli.leadActions({stage:'Nouveau'}),['open','edit','duplicate','archive','trash'])
 assert.deepEqual(cli.leadActions({stage:'Signé',archived:{at:1}}),['open','duplicate','unarchive'])
 assert.deepEqual(cli.envelopeActions({phase:'sent',remote:{status:'Completed'}}),['archive'])
 assert.deepEqual(cli.envelopeActions({phase:'prepared',remote:null}),['archive','trash'])
 assert.deepEqual(cli.chunk([1,2,3,4,5],2),[[1,2],[3,4],[5]])
 assert.equal(cli.keyOf({type:'doc',lead:'l',ref:'r'}),dm.keyOf({type:'doc',lead:'l',ref:'r'}))
})

test('Aucun appel réseau externe pendant l’ensemble des opérations',()=>{
 assert.deepEqual(net,[])
})
