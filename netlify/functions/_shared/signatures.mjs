// Signatures électroniques SignWell : enveloppes, quota, garde-fous financiers, réconciliation.
// Stockage : magasin cdb-sales-v1, préfixe sw/ (aucune donnée existante modifiée ni migrée).
//  sw/settings              paramètres (quota, date de réinitialisation, envois réels, relevé manuel)
//  sw/usage/<début période>  réservations de quota par enveloppe (écriture atomique par etag)
//  sw/env/<id>              enveloppe (dossier, documents, signataires, phase locale, statut SignWell)
//  sw/file/<id>/<nom>        PDF ajoutés et PDF signés archivés (écrits une seule fois, jamais modifiés)
//  sw/hook/<empreinte>       événements webhook déjà traités
//  sw/notice/<horodatage>    notifications internes
// Principes : rien n'est envoyé sans confirmation, mode test par défaut, envois réels bloqués tant que
// l'environnement, les paramètres, la date de réinitialisation et le relevé de consommation ne sont pas validés.
// Une réponse incertaine ne libère jamais la réservation et ne relance jamais la création.
import {createHash,randomBytes} from 'node:crypto'
import {signwellApi,SignWellError,pickDocument,CANCELLABLE,REMINDABLE,FINAL} from './signwell.mjs'

export const actions=new Set(['sigLegacy','sigOverview','sigPing','sigSettings','sigUsage','sigPrepare','sigCreate','sigSend','sigSync','sigReconcile','sigRemind','sigCancel','sigDiscard','sigDownload'])
export const DEFAULTS={quota:25,resetAt:null,live:false,dashboard:null,revision:0}
export const LIMITS={signers:5,docs:6,extras:3,bytes:4400000,subject:255,message:4000,history:60,notices:40,remindEvery:24*3600000}
const KINDS=['Devis','Contrat','CGV','Annexe','Avenant','Autre']
const sha=b=>createHash('sha256').update(b).digest('hex')
const str=(v,n=180)=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim().slice(0,n)
const email=v=>{const s=str(v,254).toLowerCase();return /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[a-z]{2,63}$/.test(s)?s:''}
const fail=(error,status=400)=>[{error},status]
const ok=(x,status=200)=>[x,status]
const envKey=id=>'sw/env/'+id
const idOk=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v)
const leadOk=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const pdfOk=b=>typeof b==='string'&&b.startsWith('JVBERi0')&&/^[A-Za-z0-9+/]+=*$/.test(b)
const get=(db,k)=>db.get(k,{type:'json'})

// ---------- Quota ----------
export function thresholds(quota){
 const block=quota,critical=Math.max(0,quota-1),warn=Math.min(critical,Math.floor(quota*0.8))
 return {warn,critical,block}
}
const addMonth=(t,n=1)=>{const d=new Date(t);const day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return d.getTime()}
// Période mensuelle courante d'après la date de réinitialisation saisie (jamais codée en dur).
export function period(settings,now){
 if(!Number.isFinite(settings?.resetAt))return {known:false}
 let end=settings.resetAt
 for(let i=0;i<240&&end<=now;i++)end=addMonth(end)
 let start=addMonth(end,-1)
 for(let i=0;i<240&&start>now;i++){end=start;start=addMonth(end,-1)}
 return {known:true,start,end,key:new Date(start).toISOString().slice(0,10)}
}
async function readSettings(db){
 const e=await db.getWithMetadata('sw/settings',{type:'json'})
 return {s:{...DEFAULTS,...(e?.data||{})},etag:e?.etag}
}
async function ledger(db,key){
 const e=await db.getWithMetadata('sw/usage/'+key,{type:'json'})
 return {l:e?.data||{entries:{}},etag:e?.etag}
}
const counted=l=>Object.values(l.entries).filter(x=>x.state!=='released')
// Consommation : réservations locales + relevé manuel du tableau de bord SignWell (consommation externe).
export function usageOf(s,p,l){
 const items=counted(l),local=items.length
 const uncertain=items.filter(x=>x.state==='uncertain').length
 const d=p.known&&s.dashboard?.period===p.key?s.dashboard:null
 const used=d?Math.max(local,d.count+Math.max(0,local-d.localAtCheck)):local
 const t=thresholds(s.quota)
 const level=used>=t.block?'blocked':used>=t.critical?'critical':used>=t.warn?'warn':'ok'
 return {quota:s.quota,local,uncertain,used,remaining:Math.max(0,s.quota-used),level,thresholds:t,externalChecked:!!d,dashboard:d,period:p.known?{start:p.start,end:p.end,key:p.key}:null,estimated:true}
}
export function gate(s,u,p,envVars=process.env,ignoreQuota=false){
 const reasons=[]
 if(envVars.SIGNWELL_LIVE_ENABLED!=='true')reasons.push('Envois réels désactivés côté serveur (SIGNWELL_LIVE_ENABLED).')
 if(!s.live)reasons.push('Envois réels désactivés dans les paramètres.')
 if(!p.known)reasons.push('Date de réinitialisation du quota à renseigner.')
 else if(!u.externalChecked)reasons.push('Consommation SignWell de la période à relever dans le tableau de bord.')
 if(!ignoreQuota&&u.used>=s.quota)reasons.push('Quota atteint : '+u.used+'/'+s.quota+'.')
 if(u.uncertain)reasons.push('Opération incertaine à réconcilier avant tout nouvel envoi réel.')
 return {open:!reasons.length,reasons}
}
export async function quotaState(db,now,envVars){
 const {s}=await readSettings(db),p=period(s,now)
 const u=p.known?usageOf(s,p,(await ledger(db,p.key)).l):usageOf(s,p,{entries:{}})
 return {s,p,u,g:gate(s,u,p,envVars)}
}
// Réservation atomique avant toute opération potentiellement facturable (idempotente par enveloppe).
export async function reserve(db,ref,now,envVars){
 for(let i=0;i<8;i++){
  const {s,p,u,g}=await quotaState(db,now,envVars)
  if(!p.known)throw new QuotaError('Date de réinitialisation du quota à renseigner.')
  const {l,etag}=await ledger(db,p.key)
  const cur=l.entries[ref]
  if(cur&&cur.state!=='released'){
   // Réservation existante (brouillon déjà compté) : les verrous restent vérifiés, sauf le plafond.
   const g2=gate(s,u,p,envVars,true)
   if(!g2.open)throw new QuotaError(g2.reasons.join(' '))
   return {period:p.key,reused:true}
  }
  if(!g.open)throw new QuotaError(g.reasons.join(' '))
  if(usageOf(s,p,l).used+1>s.quota)throw new QuotaError('Quota atteint.')
  l.entries[ref]={state:'reserved',at:now}
  const w=await db.setJSON('sw/usage/'+p.key,l,etag?{onlyIfMatch:etag}:{onlyIfNew:true})
  if(w.modified)return {period:p.key,reused:false,used:u.used+1}
 }
 throw new QuotaError('Réservation concurrente : réessaie dans un instant.',409)
}
export async function settle(db,periodKey,ref,state,now){
 for(let i=0;i<8;i++){
  const {l,etag}=await ledger(db,periodKey)
  const cur=l.entries[ref]
  if(!cur||!etag)return false
  // Une réservation confirmée n'est jamais libérée ; elle peut seulement redevenir incertaine (envoi non confirmé).
  if(cur.state==='confirmed'&&!['confirmed','uncertain'].includes(state))return false
  l.entries[ref]={...cur,state,at:now}
  if((await db.setJSON('sw/usage/'+periodKey,l,{onlyIfMatch:etag})).modified)return true
 }
 return false
}
export class QuotaError extends Error{constructor(m,status=403){super(m);this.status=status}}

// ---------- Enveloppes ----------
async function mutate(db,id,fn){
 for(let i=0;i<8;i++){
  const e=await db.getWithMetadata(envKey(id),{type:'json'})
  if(!e)throw new QuotaError('Demande introuvable.',404)
  const next=await fn(structuredClone(e.data))
  if(!next)return e.data
  next.revision=(next.revision||0)+1
  if((await db.setJSON(envKey(id),next,{onlyIfMatch:e.etag})).modified)return next
 }
 throw new QuotaError('Demande modifiée en parallèle. Actualise.',409)
}
const log=(x,now,text)=>{x.history=[{at:now,text:str(text,300)},...(x.history||[])].slice(0,LIMITS.history);return x}
async function notice(db,now,kind,text,x,deps){
 const k='sw/notice/'+String(now).padStart(15,'0')+'-'+randomBytes(4).toString('hex')
 await db.setJSON(k,{at:now,kind,text:str(text,300),env:x?.id||null,lead:x?.lead||null,mode:x?.mode||null})
 // Notification externe (boîte du studio) uniquement pour les demandes réelles, jamais en mode test.
 if(x?.mode==='live'&&deps?.alert)await deps.alert(kind,text,x).catch(()=>{})
}
const summary=x=>x
const STATUS_RANK={Draft:0,Created:0,Sending:1,Sent:2,Pending:2,Viewed:3,Bounced:3,Error:3,Blocked:3,Completed:9,'Manually completed':9,Declined:9,Canceled:9,Expired:9}
// Applique un document relu chez SignWell (source de vérité). Jamais depuis un contenu de webhook seul.
export async function applyRemote(db,id,doc,now,deps,source='Synchronisation'){
 let changed=null,wasUncertain=null
 const x=await mutate(db,id,x=>{
  if(!x.remote?.id||doc.id!==x.remote.id)throw new QuotaError('Référence SignWell différente de la demande.',409)
  if(doc.metadata?.cdb_envelope&&doc.metadata.cdb_envelope!==x.id)throw new QuotaError('Métadonnées SignWell incohérentes.',409)
  const old=x.remote.status
  // Événements reçus dans le désordre : un statut final n'est jamais remplacé par un statut antérieur.
  if(FINAL.includes(old)&&!FINAL.includes(doc.status))return null
  if((STATUS_RANK[doc.status]??5)<(STATUS_RANK[old]??0))return null
  x.remote={...x.remote,status:doc.status,checkedAt:now,confirmed:true,recipients:doc.recipients}
  if(doc.status!=='Draft'&&doc.status!=='Created'&&!x.sentAt)x.sentAt=now
  if(['Completed','Manually completed'].includes(doc.status)&&!x.signedAt)x.signedAt=Date.parse(doc.completed)||now
  if(['draft','sending','uncertain-send'].includes(x.phase)&&doc.status!=='Draft'){if(x.phase==='uncertain-send')wasUncertain=x.reservation;x.phase='sent';delete x.error}
  if(old!==doc.status){changed={old,now:doc.status};log(x,now,source+' · '+(old||'—')+' → '+doc.status)}
  else x.history=x.history||[]
  return x
 })
 if(wasUncertain)await settle(db,wasUncertain,'env:'+id,'confirmed',now)
 if(changed)await syncLead(db,x,now).catch(()=>null)
 if(changed){
  const map={Sent:['sent','Document envoyé'],Completed:['signed','Document signé'],'Manually completed':['signed','Document marqué signé'],Declined:['declined','Document refusé'],Expired:['expired','Document expiré'],Canceled:['canceled','Demande annulée']}
  const m=map[changed.now]
  if(m)await notice(db,now,m[0],m[1]+' · '+x.title,x,deps)
 }
 return x
}
// Reflète sur le dossier commercial un statut SignWell relu chez SignWell (jamais un contenu de webhook seul).
// Les étapes du pipeline ne bougent que pour une demande réelle ; une demande TEST laisse seulement une trace.
export async function syncLead(db,x,now){
 if(!x?.lead||!x.remote?.id)return null
 const status=x.remote.status,signed=['Completed','Manually completed'].includes(status),sent=x.phase==='sent'&&!FINAL.includes(status)
 const contract=(x.docs||[]).some(d=>/^CTR-/.test(typeof d==='string'?d:d?.ref||''))
 for(let i=0;i<3;i++){
  const key='lead/'+x.lead,e=await db.getWithMetadata(key,{type:'json'}),r=e?.data
  if(!r||r.deleted)return null
  const before=r.stage,info={env:x.id,mode:x.mode,status,at:now,signedAt:x.signedAt||null,archived:!!x.archive}
  const same=r.signature&&r.signature.env===info.env&&r.signature.status===info.status&&r.signature.archived===info.archived
  let text=''
  if(x.mode==='live'&&contract&&!r.archived){
   if(signed&&['Devis accepté','Contrat envoyé'].includes(r.stage)){r.stage='Signé';r.closedAt=now;r.due=null;delete r.cadence;text='Signature confirmée par SignWell'}
   else if(sent&&r.stage==='Devis accepté'){r.stage='Contrat envoyé';r.due=now+2*86400000;r.cadence={start:now,index:0,stage:'Contrat envoyé',days:[2,5]};text='Envoi pour signature confirmé par SignWell'}
  }
  if(same&&!text)return r
  r.signature=info
  if(text||!same)r.history=[{at:now,text:[before!==r.stage?before+' → '+r.stage:'',text||'SignWell · '+status+(x.mode==='test'?' (test)':'')].filter(Boolean).join(' · ')},...(r.history||[])].slice(0,200)
  r.revision=(r.revision||0)+1
  if((await db.setJSON(key,r,{onlyIfMatch:e.etag})).modified)return r
 }
 return null
}
// Anciennes références signature/<dossier>/<document> créées par le bouton historique (préservées telles quelles).
async function legacyRefs(db,lead){
 const {blobs}=await db.list({prefix:'signature/'+(lead?lead+'/':'')})
 const out=[]
 for(const b of blobs){
  const [,l,key]=b.key.split('/')
  if(!leadOk(l)||!/^[a-f0-9]{64}$/.test(key||''))continue
  const [v,r]=await Promise.all([get(db,b.key),get(db,'lead/'+l)])
  if(!v)continue
  out.push({legacy:true,lead:l,key,ref:r?.docs?.find(d=>d.key===key)?.ref||'Document '+key.slice(0,8),client:str(r?.name||r?.email),id:v.id?str(v.id,64):null,pending:!v.id})
 }
 return out
}
async function loadEnv(db,id){if(!idOk(id))throw new QuotaError('Demande invalide.',400);const x=await get(db,envKey(id));if(!x)throw new QuotaError('Demande introuvable.',404);return x}
async function filesOf(db,x){
 const out=[]
 for(const d of x.docs){
  const v=d.source==='crm'?await get(db,'doc/'+x.lead+'/'+d.key):await get(db,'sw/file/'+x.id+'/'+d.key)
  if(!v?.pdf||sha(Buffer.from(v.pdf,'base64'))!==d.sha256)throw new QuotaError('Document '+d.name+' modifié ou introuvable depuis la préparation.',409)
  out.push({name:d.name+'.pdf',file_base64:v.pdf})
 }
 return out
}
function testRecipientsOk(x,envVars){
 const allowed=new Set([(envVars.SIGNWELL_OWNER_EMAIL||'contact@cdbprojects.com').toLowerCase(),...String(envVars.SIGNWELL_TEST_RECIPIENTS||'').split(',').map(email).filter(Boolean)])
 return x.signers.every(s=>allowed.has(s.email))
}
function errorOf(e){
 if(e instanceof QuotaError)return fail(e.message,e.status)
 if(e instanceof SignWellError)return fail(e.message,e.status===-1?503:e.status===0||e.status>=500?502:e.status===429?429:e.status===401||e.status===403?502:400)
 return fail('Opération non confirmée. Vérifie avant de réessayer.',502)
}

export async function handleSignatures(a,deps){
 const {db,now}=deps,api=deps.api||signwellApi,envVars=deps.env||process.env,configured=!!envVars.SIGNWELL_API_KEY
 try{
  if(a.action==='sigOverview'){
   const q=await quotaState(db,now,envVars)
   const {blobs}=await db.list({prefix:'sw/env/'})
   // Demandes placées dans la corbeille du CRM : visibles uniquement dans la Corbeille.
   let items=(await Promise.all(blobs.map(b=>get(db,b.key)))).filter(x=>x&&!x.deleted)
   if(a.lead!=null){if(!leadOk(a.lead))return fail('Dossier invalide.');items=items.filter(x=>x.lead===a.lead)}
   const notes=(await db.list({prefix:'sw/notice/'})).blobs.map(b=>b.key).sort().reverse().slice(0,LIMITS.notices)
   const conn=await get(db,'sw/conn')
   const legacy=await legacyRefs(db,a.lead)
   return ok({configured,connection:conn,settings:{quota:q.s.quota,resetAt:q.s.resetAt,live:q.s.live,revision:q.s.revision,serverLive:envVars.SIGNWELL_LIVE_ENABLED==='true',webhook:!!envVars.SIGNWELL_WEBHOOK_ID},usage:q.u,gate:q.g,
    items:items.sort((x,y)=>y.created-x.created).map(summary),legacy,notices:(await Promise.all(notes.map(k=>get(db,k)))).filter(Boolean)})
  }
  if(a.action==='sigPing'){
   if(!configured)return fail('SIGNWELL_API_KEY absente.',503)
   try{
    const me=await api.me()
    const conn={ok:true,at:now,plan:str(me?.account?.plan_tier||me?.workspace?.plan_tier,40),workspace:str(me?.workspace?.name||me?.account?.name,80)}
    await db.setJSON('sw/conn',conn)
    return ok(conn)
   }catch(e){await db.setJSON('sw/conn',{ok:false,at:now,error:e instanceof SignWellError?e.message:'Erreur'});throw e}
  }
  if(a.action==='sigSettings'){
   const {s,etag}=await readSettings(db)
   if(a.revision!==s.revision)return fail('Paramètres modifiés entre-temps. Actualise.',409)
   const quota=a.quota
   if(!Number.isInteger(quota)||quota<1||quota>1000)return fail('Quota entre 1 et 1000 documents.')
   let resetAt=null
   if(a.resetAt){if(!/^\d{4}-\d\d-\d\d$/.test(a.resetAt)||!Number.isFinite(resetAt=Date.parse(a.resetAt+'T00:00:00Z')))return fail('Date de réinitialisation invalide.')}
   if(typeof a.live!=='boolean')return fail('Paramètre invalide.')
   if(a.live&&!s.live&&a.confirm!==true)return fail('Confirmation requise pour autoriser les envois réels.')
   const next={...s,quota,resetAt,live:a.live,revision:s.revision+1}
   if(s.resetAt!==resetAt)next.dashboard=null
   if(!(await db.setJSON('sw/settings',next,etag?{onlyIfMatch:etag}:{onlyIfNew:true})).modified)return fail('Paramètres modifiés en parallèle.',409)
   return ok({revision:next.revision})
  }
  if(a.action==='sigUsage'){
   // Relevé manuel du compteur affiché dans le tableau de bord SignWell (aucun endpoint de quota documenté).
   const {s,etag}=await readSettings(db),p=period(s,now)
   if(!p.known)return fail('Renseigne d’abord la date de réinitialisation.')
   if(!Number.isInteger(a.count)||a.count<0||a.count>100000||a.confirm!==true)return fail('Indique le nombre de documents API affiché par SignWell pour la période.')
   const local=counted((await ledger(db,p.key)).l).length
   const next={...s,dashboard:{count:a.count,at:now,period:p.key,localAtCheck:local},revision:s.revision+1}
   if(!(await db.setJSON('sw/settings',next,etag?{onlyIfMatch:etag}:{onlyIfNew:true})).modified)return fail('Paramètres modifiés en parallèle.',409)
   const u=usageOf(next,p,(await ledger(db,p.key)).l)
   if(u.level!=='ok')await notice(db,now,u.level==='blocked'?'quota-blocked':'quota-warn','Quota SignWell '+u.used+'/'+u.quota,null,deps)
   return ok({usage:u})
  }
  if(a.action==='sigLegacy'){
   // Consultation en lecture seule d'une ancienne référence : aucune écriture, aucune création distante.
   if(!leadOk(a.lead)||typeof a.key!=='string'||!/^[a-f0-9]{64}$/.test(a.key))return fail('Référence invalide.')
   const ref=await get(db,'signature/'+a.lead+'/'+a.key)
   if(!ref)return fail('Référence introuvable.',404)
   if(!ref.id)return ok({pending:true,status:'Création non confirmée · à vérifier dans SignWell'})
   if(!configured)return fail('SIGNWELL_API_KEY absente.',503)
   const doc=pickDocument(await api.get(ref.id))
   return ok({id:doc.id,status:doc.status,checkedAt:now,confirmed:true})
  }
  if(a.action==='sigPrepare'){
   if(!leadOk(a.lead)||typeof a.nonce!=='string'||!/^[a-f0-9]{16,64}$/.test(a.nonce))return fail('Requête invalide.')
   const id=createHash('sha256').update(a.lead+':'+a.nonce).digest('hex').slice(0,24)
   const prior=await get(db,envKey(id))
   if(prior)return ok({item:summary(prior),reused:true})
   const lead=await get(db,'lead/'+a.lead)
   if(!lead)return fail('Dossier introuvable.',404)
   if(lead.deleted||lead.archived)return fail('Dossier archivé ou dans la corbeille. Restaure-le avant de préparer une signature.',409)
   const mode=a.mode==='live'?'live':'test'
   if(mode==='live'&&lead.stage==='Test')return fail('Un dossier de test reste en mode test.')
   const refs=Array.isArray(a.docs)?a.docs:[],extras=Array.isArray(a.extras)?a.extras:[]
   if(!refs.length&&!extras.length||refs.length+extras.length>LIMITS.docs||extras.length>LIMITS.extras||new Set(refs).size!==refs.length)return fail('Sélectionne entre 1 et '+LIMITS.docs+' documents.')
   const docs=[],files=[]
   let bytes=0
   for(const ref of refs){
    const m=lead.docs?.find(d=>d.ref===ref)
    if(!m)return fail('Document '+str(ref,60)+' introuvable dans ce dossier.',404)
    const v=await get(db,'doc/'+lead.id+'/'+m.key)
    if(!pdfOk(v?.pdf))return fail('PDF '+m.ref+' indisponible.')
    bytes+=v.pdf.length
    docs.push({source:'crm',key:m.key,ref:m.ref,kind:m.kind,name:m.ref,sha256:sha(Buffer.from(v.pdf,'base64'))})
   }
   for(const [i,f] of extras.entries()){
    if(!KINDS.includes(f?.kind)||!str(f.name,80)||!pdfOk(f.pdf))return fail('Pièce jointe '+(i+1)+' : PDF, type et nom requis.')
    bytes+=f.pdf.length
    const k='extra-'+i
    files.push([k,{pdf:f.pdf}])
    docs.push({source:'upload',key:k,ref:str(f.name,80),kind:f.kind,name:str(f.name,80).replace(/\.pdf$/i,''),sha256:sha(Buffer.from(f.pdf,'base64'))})
   }
   if(bytes>LIMITS.bytes)return fail('Documents trop volumineux pour une seule enveloppe (environ 3 Mo au total).')
   const signers=(Array.isArray(a.signers)?a.signers:[]).map((s,i)=>({id:String(i+1),name:str(s?.name,120),email:email(s?.email)}))
   if(!signers.length||signers.length>LIMITS.signers||signers.some(s=>!s.name||!s.email)||new Set(signers.map(s=>s.email)).size!==signers.length)return fail('Indique de 1 à '+LIMITS.signers+' signataires avec nom et e-mail distincts.')
   const subject=str(a.subject,LIMITS.subject),message=String(a.message??'').slice(0,LIMITS.message)
   if(!subject)return fail('Objet requis.')
   for(const [k,v] of files)await db.setJSON('sw/file/'+id+'/'+k,v,{onlyIfNew:true})
   const x={id,lead:lead.id,title:subject,mode,phase:'prepared',docs,signers,order:a.order===true&&signers.length>1,subject,message,fields:a.fields==='tags'?'tags':'page',
    client:{name:str(lead.name),company:str(lead.company)},created:now,sentAt:null,signedAt:null,lastReminder:null,remote:null,reservation:null,history:[{at:now,text:'Préparée localement · mode '+(mode==='test'?'test':'réel')}],revision:1}
   if(!(await db.setJSON(envKey(id),x,{onlyIfNew:true})).modified)return ok({item:summary(await get(db,envKey(id))),reused:true})
   return ok({item:summary(x)})
  }
  if(!actions.has(a.action))return fail('Action inconnue.')
  const x0=await loadEnv(db,a.id)
  if(x0.deleted&&a.action!=='sigDownload')return fail('Demande dans la corbeille du CRM. Restaure-la avant toute action.',409)
  if(a.action==='sigCreate'){const l=await get(db,'lead/'+x0.lead);if(l?.deleted||l?.archived)return fail('Dossier archivé ou dans la corbeille : création SignWell bloquée.',409)}
  if(a.action==='sigCreate'){
   if(a.confirm!==true)return fail('Confirmation requise.')
   if(!configured)return fail('SIGNWELL_API_KEY absente.',503)
   if(x0.phase!=='prepared')return ok({item:summary(x0),reused:true})
   const files=await filesOf(db,x0)
   const test=x0.mode==='test'
   let reservation=null
   if(!test)reservation=await reserve(db,'env:'+x0.id,now,envVars)
   // Verrou : une seule requête passe de « prepared » à « creating » (double clic, onglets multiples).
   let won=false
   const x=await mutate(db,x0.id,x=>{if(x.phase!=='prepared')return null;won=true;x.phase='creating';if(reservation)x.reservation=reservation.period;return log(x,now,'Création SignWell demandée'+(test?' (test)':' (réelle)'))})
   if(!won)return ok({item:summary(x),reused:true})
   try{
    const doc=pickDocument(await api.create({test_mode:test,draft:true,name:x.title,subject:x.subject,message:x.message||undefined,files,
     recipients:x.signers.map(s=>({id:s.id,name:s.name,email:s.email})),apply_signing_order:x.order,
     ...(x.fields==='tags'?{text_tags:true}:{with_signature_page:true}),reminders:true,metadata:{cdb_envelope:x.id,cdb_lead:x.lead}}))
    if(!doc?.id)throw new SignWellError(201,'Réponse SignWell sans identifiant. État incertain.',true)
    if(reservation)await settle(db,reservation.period,'env:'+x.id,'confirmed',now)
    const y=await mutate(db,x.id,y=>{y.phase='draft';y.remote={id:doc.id,status:doc.status||'Draft',createdAt:now,confirmed:true,testMode:doc.testMode};delete y.error;return log(y,now,'Brouillon SignWell créé · '+doc.id)})
    return ok({item:summary(y)})
   }catch(e){
    const uncertain=!(e instanceof SignWellError)||e.uncertain
    if(reservation)await settle(db,reservation.period,'env:'+x.id,uncertain?'uncertain':'released',now)
    const y=await mutate(db,x.id,y=>{y.phase=uncertain?'uncertain':'prepared';y.error=str(e.message,300);return log(y,now,uncertain?'Création incertaine · à réconcilier':'Création refusée · '+e.message)})
    if(uncertain)await notice(db,now,'sync-error','Création SignWell incertaine · '+y.title,y,deps)
    return [{error:e.message||'Création non confirmée.',item:summary(y),uncertain},e instanceof SignWellError&&e.status===429?429:502]
   }
  }
  if(a.action==='sigSend'){
   if(a.confirm!==true)return fail('Confirmation explicite requise avant envoi.')
   if(!configured)return fail('SIGNWELL_API_KEY absente.',503)
   if(x0.phase!=='draft'||!x0.remote?.id)return x0.phase==='sent'?ok({item:summary(x0),reused:true}):fail('Crée d’abord le brouillon SignWell.',409)
   const test=x0.mode==='test'
   if(test&&!testRecipientsOk(x0,envVars))return fail('Mode test : envoi autorisé uniquement vers la boîte du studio ou SIGNWELL_TEST_RECIPIENTS. Aucun document de test n’est adressé à un client.',403)
   const reservation=test?null:await reserve(db,'env:'+x0.id,now,envVars)
   let won=false
   const x=await mutate(db,x0.id,x=>{if(x.phase!=='draft')return null;won=true;x.phase='sending';if(reservation)x.reservation=reservation.period;return log(x,now,'Envoi demandé'+(test?' (test)':' (réel)'))})
   if(!won)return ok({item:summary(x),reused:true})
   try{
    // test_mode ne se propage pas du brouillon : il est toujours précisé à l'envoi.
    const doc=pickDocument(await api.send(x.remote.id,{test_mode:test,metadata:{cdb_envelope:x.id,cdb_lead:x.lead}}))
    if(x.reservation)await settle(db,x.reservation,'env:'+x.id,'confirmed',now)
    const y=await mutate(db,x.id,y=>{y.phase='sent';y.sentAt=now;y.remote={...y.remote,status:doc?.status||'Sent',confirmed:!!doc?.status};delete y.error;return log(y,now,'Envoyé pour signature')})
    if(y?.remote?.confirmed)await syncLead(db,y,now).catch(()=>null)
    await notice(db,now,'sent','Document envoyé · '+y.title,y,deps)
    return ok({item:summary(y)})
   }catch(e){
    const uncertain=!(e instanceof SignWellError)||e.uncertain
    if(x.reservation&&uncertain)await settle(db,x.reservation,'env:'+x.id,'uncertain',now)
    const y=await mutate(db,x.id,y=>{y.phase=uncertain?'uncertain-send':'draft';y.error=str(e.message,300);return log(y,now,uncertain?'Envoi incertain · à réconcilier':'Envoi refusé · '+e.message)})
    if(uncertain)await notice(db,now,'sync-error','Envoi SignWell incertain · '+y.title,y,deps)
    return [{error:e.message,item:summary(y),uncertain},e instanceof SignWellError&&e.status===429?429:502]
   }
  }
  if(a.action==='sigSync'){
   if(!x0.remote?.id)return ok({item:summary(x0)})
   const doc=pickDocument(await api.get(x0.remote.id))
   const y=await applyRemote(db,x0.id,doc,now,deps)
   return ok({item:summary(y)})
  }
  if(a.action==='sigReconcile'){
   if(a.confirm!==true)return fail('Confirmation requise.')
   if(x0.phase==='uncertain'){
    if(typeof a.remoteId==='string'&&a.remoteId){
     if(!/^[A-Za-z0-9-]{6,64}$/.test(a.remoteId))return fail('Identifiant SignWell invalide.')
     const doc=pickDocument(await api.get(a.remoteId))
     if(doc.metadata?.cdb_envelope!==x0.id)return fail('Ce document SignWell n’appartient pas à cette demande.',409)
     if(x0.reservation)await settle(db,x0.reservation,'env:'+x0.id,'confirmed',now)
     const y=await mutate(db,x0.id,y=>{if(y.phase!=='uncertain')return null;y.phase=doc.status==='Draft'?'draft':'sent';y.remote={id:doc.id,status:doc.status,createdAt:now,confirmed:true};delete y.error;return log(y,now,'Réconciliée · '+doc.id)})
     return ok({item:summary(y)})
    }
    if(a.notCreated===true){
     // Confirmé manuellement par le propriétaire après vérification du tableau de bord SignWell.
     if(x0.reservation)await settle(db,x0.reservation,'env:'+x0.id,'released',now)
     const y=await mutate(db,x0.id,y=>{if(y.phase!=='uncertain')return null;y.phase='prepared';y.reservation=null;delete y.error;return log(y,now,'Réconciliée · absence confirmée manuellement')})
     return ok({item:summary(y)})
    }
    return fail('Indique l’identifiant SignWell trouvé ou confirme son absence.')
   }
   if(x0.phase==='uncertain-send'){
    const doc=pickDocument(await api.get(x0.remote.id))
    if(x0.reservation)await settle(db,x0.reservation,'env:'+x0.id,'confirmed',now)
    const y=await mutate(db,x0.id,y=>{if(y.phase!=='uncertain-send')return null;y.phase=doc.status==='Draft'?'draft':'sent';y.remote={...y.remote,status:doc.status,confirmed:true};if(y.phase==='sent'&&!y.sentAt)y.sentAt=now;delete y.error;return log(y,now,'Réconciliée · '+doc.status)})
    return ok({item:summary(y)})
   }
   return ok({item:summary(x0)})
  }
  if(a.action==='sigRemind'){
   if(a.confirm!==true)return fail('Confirmation requise.')
   if(!REMINDABLE.includes(x0.remote?.status))return fail('Relance impossible pour ce statut.',409)
   if(x0.lastReminder&&now-x0.lastReminder<LIMITS.remindEvery)return fail('Une relance a déjà été envoyée il y a moins de 24 h.',429)
   if(x0.mode==='test'&&!testRecipientsOk(x0,envVars))return fail('Mode test : relance réservée aux adresses de test.',403)
   let won=false
   await mutate(db,x0.id,x=>{if(x.lastReminder&&now-x.lastReminder<LIMITS.remindEvery)return null;won=true;x.lastReminder=now;return log(x,now,'Relance demandée')})
   if(!won)return fail('Relance déjà en cours.',409)
   await api.remind(x0.remote.id)
   return ok({item:summary(await loadEnv(db,x0.id))})
  }
  if(a.action==='sigCancel'){
   if(a.confirm!==true)return fail('Confirmation requise.')
   if(!CANCELLABLE.includes(x0.remote?.status))return fail('Annulation possible uniquement pour un document envoyé et non finalisé. Un brouillon se supprime depuis SignWell.',409)
   await api.cancel(x0.remote.id,str(a.reason,500))
   const doc=pickDocument(await api.get(x0.remote.id))
   return ok({item:summary(await applyRemote(db,x0.id,doc,now,deps,'Annulation'))})
  }
  if(a.action==='sigDiscard'){
   if(a.confirm!==true||x0.phase!=='prepared'||x0.remote)return fail('Seule une demande non transmise à SignWell peut être abandonnée.',409)
   const y=await mutate(db,x0.id,y=>{if(y.phase!=='prepared')return null;y.phase='discarded';return log(y,now,'Abandonnée localement')})
   return ok({item:summary(y)})
  }
  if(a.action==='sigDownload'){
   if(typeof a.file!=='string')return fail('Fichier invalide.')
   if(a.file==='signed'){
    const key='sw/file/'+x0.id+'/signed'
    let saved=await get(db,key)
    if(!saved){
     if(!['Completed','Manually completed'].includes(x0.remote?.status))return fail('Le document n’est pas signé selon SignWell.',409)
     const buf=await api.completedPdf(x0.remote.id)
     if(!Buffer.isBuffer(buf)||buf.subarray(0,5).toString()!=='%PDF-')return fail('PDF signé illisible.',502)
     saved={pdf:buf.toString('base64'),sha256:sha(buf),at:now,auditPage:true,remoteId:x0.remote.id}
     // Archive écrite une seule fois : un PDF signé n'est jamais remplacé.
     await db.setJSON(key,saved,{onlyIfNew:true})
     saved=await get(db,key)
     const z=await mutate(db,x0.id,y=>{if(y.archive)return null;y.archive={sha256:saved.sha256,at:saved.at};return log(y,now,'PDF signé archivé · SHA-256 '+saved.sha256.slice(0,16)+'…')})
     if(z?.archive)await syncLead(db,z,now).catch(()=>null)
    }
    return ok({pdf:saved.pdf,sha256:saved.sha256,name:x0.title+' - signé.pdf'})
   }
   const d=x0.docs.find(d=>d.key===a.file)
   if(!d)return fail('Fichier introuvable.',404)
   const v=d.source==='crm'?await get(db,'doc/'+x0.lead+'/'+d.key):await get(db,'sw/file/'+x0.id+'/'+d.key)
   if(!v?.pdf)return fail('Fichier introuvable.',404)
   return ok({pdf:v.pdf,sha256:sha(Buffer.from(v.pdf,'base64')),matches:sha(Buffer.from(v.pdf,'base64'))===d.sha256,name:d.name+'.pdf'})
  }
  return fail('Action inconnue.')
 }catch(e){return errorOf(e)}
}
