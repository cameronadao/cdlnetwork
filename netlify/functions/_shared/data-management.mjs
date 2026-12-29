// Gestion centralisée du cycle de vie des données du CRM : archivage, corbeille (suppression logique),
// restauration, suppression définitive, duplication et modification des comptes rendus.
// Règles :
//  - tout reste LOCAL : aucun appel à Apollo, SignWell, Stripe, Cal.com, iCloud Mail, Fillout ni Kit ;
//  - aucune suppression en cascade : chaque dépendance est listée avant confirmation et revérifiée à l'exécution ;
//  - les documents envoyés, signés, payés ou transmis à SignWell sont protégés (archivage uniquement) ;
//  - la purge automatique est désactivée par défaut (dm/settings.autoPurge=false).
// Politique de conservation implémentée :
//  - durée configurable (7 à 365 jours, 30 par défaut) appliquée uniquement aux éléments NON protégés de la corbeille ;
//  - jamais purgés automatiquement : dossiers avec document envoyé, paiement, étape contractuelle, signature transmise ou
//    historique, demandes SignWell transmises, PDF signés et empreintes SHA-256, historique d'administration (dm/audit) ;
//  - limite : aucune durée légale (comptable, contractuelle, RGPD) n'est calculée automatiquement ; les éléments protégés
//    restent conservés tant qu'une décision humaine n'est pas prise hors de cette fonction.
import {randomBytes} from 'node:crypto'
import {hash,rows} from './pipeline.mjs'
import {read as readProspects,mutate as mutateProspects,tombHash} from './prospecting.mjs'

export const actions=new Set(['dmBin','dmDeps','dmArchive','dmUnarchive','dmTrash','dmRestore','dmPurge','dmEmpty','dmDuplicate','dmEdit','dmSettings','dmUntomb'])
export const DEFAULTS={retentionDays:30,autoPurge:false,revision:0}
export const LIMITS={bulk:50,purgeRun:25,audit:60,tomb:20000,retentionMin:7,retentionMax:365}
export const PURGE_WORD='SUPPRIMER',EMPTY_WORD='VIDER LA CORBEILLE'
export const TYPES=['lead','prospect','envelope','doc','report']
const DAY=86400000
const ENGAGED=['Contrat envoyé','Signé','Terminé']
const QUOTE_LOCK=['Devis accepté',...ENGAGED]
const UNSETTLED=['uncertain','uncertain-send','creating','sending']
const BY='Session CDB Workspace'
const LEAD=/^[a-f0-9]{64}$/,LOCAL=/^[a-f0-9]{24}$/
const OPS={dmArchive:'archive',dmUnarchive:'unarchive',dmTrash:'trash',dmRestore:'restore',dmPurge:'purge'}
const VERB={archive:'Archivage',unarchive:'Désarchivage',trash:'Mise à la corbeille',restore:'Restauration',purge:'Suppression définitive',duplicate:'Duplication',edit:'Modification'}
const str=(v,n=180)=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').trim().slice(0,n)
const get=(db,k)=>db.get(k,{type:'json'})
const paris=ms=>new Date(ms).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'})
export class DmError extends Error{constructor(m,status=400){super(m);this.status=status}}

export const leadRef=id=>'DOS-'+String(id).slice(0,8).toUpperCase()
const prospectRef=(kind,id)=>(kind==='accounts'?'ENT-':'PRO-')+String(id).slice(0,8).toUpperCase()
const envRef=id=>'SIG-'+String(id).slice(0,8).toUpperCase()
const reportKey=x=>x.created??x.when
// Clé stable d'un élément, identique côté navigateur (js/data-management.js).
export function keyOf(i){
 if(i.type==='lead'||i.type==='envelope')return i.type+':'+i.id
 if(i.type==='prospect')return 'prospect:'+i.kind+':'+i.id
 if(i.type==='doc')return 'doc:'+i.lead+':'+i.ref
 if(i.type==='report')return 'report:'+i.lead+':'+i.at
 return 'invalid'
}
function validItem(i){
 if(!i||typeof i!=='object'||!TYPES.includes(i.type))return false
 if(i.type==='lead')return LEAD.test(i.id)
 if(i.type==='envelope')return LOCAL.test(i.id)
 if(i.type==='prospect')return ['contacts','accounts'].includes(i.kind)&&LOCAL.test(i.id)
 if(i.type==='doc')return LEAD.test(i.lead)&&typeof i.ref==='string'&&/^[A-Z]{3}-\d{4}-[A-Z0-9]{10}-V\d{1,4}$/.test(i.ref)
 if(i.type==='report')return LEAD.test(i.lead)&&Number.isSafeInteger(i.at)&&i.at>0
}

// ---------- Paramètres et historique ----------
export async function settings(db){
 const e=await db.getWithMetadata('dm/settings',{type:'json'})
 return {s:{...DEFAULTS,...(e?.data||{})},etag:e?.etag}
}
async function audit(c,op,type,ref,extra){
 const k='dm/audit/'+String(c.now).padStart(15,'0')+'-'+randomBytes(4).toString('hex')
 // Référence courte uniquement : aucun nom, e-mail ni contenu copié dans l'historique.
 await c.db.setJSON(k,{at:c.now,op:VERB[op]||op,type,ref:str(ref,80),by:BY,...(extra?{detail:str(extra,160)}:{})})
}
async function auditList(db){
 const keys=(await db.list({prefix:'dm/audit/'})).blobs.map(b=>b.key).sort().reverse().slice(0,LIMITS.audit)
 return (await Promise.all(keys.map(k=>get(db,k)))).filter(Boolean)
}

// ---------- Contexte (lectures mises en cache pour une requête) ----------
function context(deps){
 const c={db:deps.db,pdb:deps.pdb,now:deps.now??Date.now()}
 c.envs=()=>c._envs??=(async()=>{const {blobs}=await c.db.list({prefix:'sw/env/'});return (await Promise.all(blobs.map(b=>get(c.db,b.key)))).filter(Boolean)})()
 c.leads=()=>c._leads??=rows(c.db)
 c.prospects=kind=>(c._p??={})[kind]??=readProspects(c.pdb,kind).then(v=>v.list)
 c.retention=async()=>(await c.settings()).retentionDays
 c.settings=()=>c._s??=settings(c.db).then(v=>v.s)
 return c
}
// Une demande est « locale » tant qu'elle n'a jamais été transmise à SignWell ni réservé de quota.
export const localOnly=x=>['prepared','discarded'].includes(x.phase)&&!x.remote&&!x.reservation
const restoreDue=(r,prev,now)=>{
 if(prev?.due&&prev.due>now){r.due=prev.due;if(prev.cadence&&prev.cadence.stage===r.stage)r.cadence=prev.cadence;return ''}
 // Relance dépassée pendant l'archivage ou la corbeille : jamais réactivée automatiquement.
 return prev?.due?' · relance du '+paris(prev.due)+' non réactivée (dépassée)':''
}

// ---------- Dossiers commerciaux ----------
async function leadInfo(c,r){
 const envs=(await c.envs()).filter(x=>x.lead===r.id)
 const linked=(await Promise.all(['contacts','accounts'].map(kind=>c.prospects(kind)))).flat().filter(p=>p.leadId===r.id)
 const legacy=(await c.db.list({prefix:'signature/'+r.id+'/'})).blobs.length
 const others=(await c.leads()).filter(x=>x.id!==r.id&&!x.deleted&&r.email&&String(x.email||'').trim().toLowerCase()===String(r.email).trim().toLowerCase())
 const protect=[],relations=[]
 if(r.financeLocked)protect.push('registre financier lié')
 if(r.sent?.length)protect.push(r.sent.length+' document(s) envoyé(s) au client')
 if(Object.keys(r.payments||{}).length)protect.push('paiement Stripe lié')
 if(ENGAGED.includes(r.stage))protect.push('dossier contractuel ('+r.stage+')')
 const remote=envs.filter(x=>!localOnly(x))
 if(remote.length)protect.push(remote.length+' demande(s) de signature transmise(s) à SignWell')
 if(legacy)protect.push('référence de signature historique')
 const local=envs.filter(localOnly)
 if(others.length)relations.push('Contact partagé avec '+others.length+' autre(s) dossier(s) : ils ne sont pas modifiés')
 if(r.docs?.length)relations.push(r.docs.length+' document(s) PDF conservé(s) avec le dossier')
 if(r.reports?.length)relations.push(r.reports.length+' compte(s) rendu(s) conservé(s)')
 if(r.tasks?.length)relations.push(r.tasks.length+' livrable(s) conservé(s)')
 if(r.due)relations.push('Relance du '+paris(r.due)+' suspendue (non réactivée si dépassée à la restauration)')
 for(const p of linked)relations.push('Fiche liée '+prospectRef(p.kind||'contacts',p.id)+' : conservé')
 if(local.length)relations.push(local.length+' demande(s) de signature locale(s) non transmise(s) : bloquée(s) tant que le dossier est dans la corbeille')
 const purgeBlock=[...protect]
 if(local.length)purgeBlock.push('supprime d’abord la ou les demandes de signature locales liées')
 return {protect,purgeBlock,relations,linked,purgeRelations:[
  ...linked.map(p=>'Fiche '+prospectRef(p.kind||'contacts',p.id)+' dissocié (statut « Qualifié »)'),
  (r.docs?.length||r.quoteBin?.length)?'Documents PDF du dossier supprimés définitivement':'',
  others.length?'Les '+others.length+' autre(s) dossier(s) du même contact restent intacts':''].filter(Boolean)}
}
async function leadEntry(c,id){
 const e=await c.db.getWithMetadata('lead/'+id,{type:'json'})
 if(!e)throw new DmError('Dossier introuvable.',404)
 return e
}
const stale=()=>new DmError('Élément modifié entre-temps. Actualise avant de continuer.',409)
// Lecture-modification-écriture d'un dossier protégée par etag et par numéro de révision.
async function mutateLead(c,id,revision,dry,fn){
 const key='lead/'+id,e=await leadEntry(c,id),r=e.data
 const check=()=>{if(revision!==(r.revision||0))throw stale()}
 const out=await fn(r,check)
 if(out.already||dry)return out
 r.revision=(r.revision||0)+1
 r.history=[{at:c.now,text:out.log},...(r.history||[])].slice(0,200)
 if(!(await c.db.setJSON(key,r,{onlyIfMatch:e.etag})).modified)throw new DmError('Dossier modifié en parallèle. Actualise.',409)
 return {...out,revision:r.revision}
}
async function leadOp(c,op,i,dry){
 if(op==='purge')return purgeLead(c,i,dry)
 return mutateLead(c,i.id,i.revision,dry,async(r,check)=>{
  const label=r.name||r.email||leadRef(r.id),base={label,ref:leadRef(r.id)}
  if(op==='archive'){
   if(r.deleted)throw new DmError('Dossier dans la corbeille.',409)
   if(r.archived)return {...base,already:true}
   check()
   const rel=r.due?['Relance du '+paris(r.due)+' suspendue']:[]
   if(dry)return {...base,relations:[...rel,'Reste consultable, statistiques historiques conservées']}
   r.archived={at:c.now,by:BY,prev:{due:r.due??null,cadence:r.cadence??null}};r.due=null;delete r.cadence
   return {...base,log:'Archivé'}
  }
  if(op==='unarchive'){
   if(r.deleted)throw new DmError('Dossier dans la corbeille.',409)
   if(!r.archived)return {...base,already:true}
   check()
   if(dry)return {...base,relations:r.archived.prev?.due?['Relance du '+paris(r.archived.prev.due)+(r.archived.prev.due>c.now?' réactivée':' non réactivée (dépassée)')]:[]}
   const note=restoreDue(r,r.archived.prev,c.now)
   delete r.archived
   return {...base,log:'Désarchivé'+note}
  }
  if(op==='trash'){
   if(r.deleted)return {...base,already:true}
   check()
   const info=await leadInfo(c,r)
   if(info.protect.length)throw new DmError('Suppression bloquée : '+info.protect.join(', ')+'. Archive le dossier à la place.',409)
   if(dry)return {...base,relations:info.relations}
   r.deleted={at:c.now,by:BY,prev:{due:r.due??null,cadence:r.cadence??null,stage:r.stage,archived:!!r.archived},expires:c.now+(await c.retention())*DAY,relations:info.relations}
   r.due=null;delete r.cadence
   return {...base,log:'Placé dans la corbeille'}
  }
  if(op==='restore'){
   if(!r.deleted)return {...base,already:true}
   check()
   if(dry)return {...base,relations:['Identifiant, relations et historique conservés'+(r.deleted.prev?.archived?' · reste archivé':'')]}
   const note=restoreDue(r,r.deleted.prev,c.now)
   delete r.deleted
   return {...base,log:'Restauré depuis la corbeille'+note}
  }
  throw new DmError('Action invalide.')
 })
}
async function purgeLead(c,i,dry){
 const e=await leadEntry(c,i.id),r=e.data,label=r.name||r.email||leadRef(r.id)
 if(!r.deleted)throw new DmError('Place d’abord le dossier dans la corbeille.',409)
 if(i.revision!==(r.revision||0))throw stale()
 // Dépendances revérifiées au moment de l'exécution.
 const info=await leadInfo(c,r)
 if(info.purgeBlock.length)throw new DmError('Suppression définitive bloquée : '+info.purgeBlock.join(', ')+'.',409)
 if(dry)return {label,ref:leadRef(r.id),relations:info.purgeRelations}
 if(info.linked.length)for(const kind of ['contacts','accounts'])await mutateProspects(c.pdb,kind,list=>{
  for(const p of list)if(p.leadId===r.id){delete p.leadId;delete p.convertedAt;p.status='Qualifié';p.rev=(p.rev||0)+1;p.updatedAt=c.now}
 })
 const again=await c.db.getWithMetadata('lead/'+r.id,{type:'json'})
 if(!again||again.etag!==e.etag)throw new DmError('Dossier modifié pendant la suppression. Actualise.',409)
 for(const b of (await c.db.list({prefix:'doc/'+r.id+'/'})).blobs)await c.db.delete(b.key)
 await c.db.delete('lead/'+r.id)
 return {label,ref:leadRef(r.id),log:'purge'}
}
export async function duplicateLead(c,a){
 if(!LEAD.test(a.id)||typeof a.nonce!=='string'||!/^[a-f0-9]{16,64}$/.test(a.nonce))throw new DmError('Requête invalide.')
 const src=(await leadEntry(c,a.id)).data
 if(src.deleted)throw new DmError('Dossier dans la corbeille.',409)
 // Identifiant déterministe : un double clic ne crée qu'une copie.
 const id=hash('cdb-dup:'+src.id+':'+a.nonce)
 const pick=k=>src[k]===undefined?{}:{[k]:src[k]}
 const copy={id,name:src.name,email:src.email,form:'Saisie manuelle',company:src.company??'',phone:src.phone??'',service:src.service??'',source:src.source??'',
  initialPriority:src.initialPriority||src.priority||'À qualifier',qualification:src.qualification||'',...pick('budgetFit'),...pick('horizon'),...pick('interest'),priority:src.priority||'À qualifier',
  answers:Array.isArray(src.answers)?src.answers:[],score:null,created:c.now,stage:'Nouveau',due:null,next:src.next??'',notes:src.notes??'',sent:[],amount:src.amount??null,
  ...(src.registry?{registry:src.registry}:{}),
  ...(src.tasks?.length?{tasks:src.tasks.map(t=>({title:t.title,date:'',state:'Prévu'}))}:{}),
  duplicateOf:src.id,revision:1,history:[{at:c.now,text:'Dupliqué depuis '+leadRef(src.id)}]}
 // Jamais copiés : documents, envois, signatures, paiements Stripe, enrichissement Apollo, lien prospect, comptes rendus, historique.
 const saved=await c.db.setJSON('lead/'+id,copy,{onlyIfNew:true})
 if(!saved?.modified)return {id,reused:true}
 await audit(c,'duplicate','lead',leadRef(id),'depuis '+leadRef(src.id))
 return {id}
}

// ---------- Documents PDF (devis et contrats en brouillon) ----------
async function docOp(c,op,i,dry){
 let blob=null
 const out=await mutateLead(c,i.lead,i.revision,dry,async(r,check)=>{
  const docs=r.docs||[],bin=r.quoteBin||[],inDocs=docs.find(v=>v.ref===i.ref),inBin=bin.find(v=>v.ref===i.ref)
  const d=inDocs||inBin
  if(!d)throw new DmError('Version introuvable.',404)
  const base={label:d.kind+' '+d.ref+' · '+(r.name||r.email||leadRef(r.id)),ref:d.ref}
  if(op==='archive'||op==='unarchive')throw new DmError('Les versions se placent dans la corbeille du dossier.')
  if(op==='trash'&&inBin||op==='restore'&&inDocs)return {...base,already:true}
  if(op==='purge'&&!inBin)throw new DmError('Place d’abord la version dans la corbeille.',409)
  check()
  if(r.deleted)throw new DmError('Dossier dans la corbeille. Restaure-le d’abord.',409)
  const paid=Object.keys(r.payments||{}).length
  if(d.kind==='Devis'&&(QUOTE_LOCK.includes(r.stage)||docs.some(v=>v.kind==='Contrat')||paid))throw new DmError('Dossier engagé. Les versions sont protégées.',403)
  if(d.kind==='Contrat'&&(r.stage!=='Devis accepté'||paid))throw new DmError('Contrat envoyé ou dossier engagé : version protégée.',403)
  if(op!=='restore'){
   const saved=await get(c.db,'doc/'+r.id+'/'+d.key)
   if(r.sent?.some(v=>v.ref===d.ref)||saved&&await get(c.db,'sent/'+hash(r.id+d.kind+saved.pdf)))throw new DmError('Version envoyée au client : protégée.',403)
   if(op==='trash'&&(!saved||r.stage==='Devis envoyé'&&docs[0]===d))throw new DmError('Cette version est protégée.',403)
   const env=(await c.envs()).find(x=>x.lead===r.id&&x.docs?.some(z=>z.source==='crm'&&z.key===d.key))
   if(env)throw new DmError('Version jointe à la demande de signature '+envRef(env.id)+' : protégée.',403)
  }
  if(dry)return {...base,relations:op==='purge'?['Le PDF est effacé ; la référence '+d.ref+' ne sera jamais réattribuée']:['Montant du dossier recalculé sur la dernière version restante']}
  if(op==='purge'){
   r.quoteBin=bin.filter(v=>v!==d)
   r.voidRefs={...(r.voidRefs||{}),[d.kind]:((r.voidRefs||{})[d.kind]||0)+1}
   blob='doc/'+r.id+'/'+d.key
   return {...base,log:'Version supprimée définitivement · '+d.ref}
  }
  const trash=op==='trash',old=docs[0]
  if(trash)d.trashedAt=c.now;else delete d.trashedAt
  r.docs=trash?docs.filter(v=>v!==d):[...docs,d].sort((a,b)=>b.at-a.at||Number(b.ref.split('-V').pop())-Number(a.ref.split('-V').pop()))
  r.quoteBin=trash?[d,...bin]:bin.filter(v=>v!==d)
  const latest=r.docs[0]
  if(old!==latest){
   if(!old||r.amount===old.net/100)r.amount=latest?latest.net/100:(r.beforeQuote?.amount??null)
   if(!old||r.monthly===old.monthly/100)r.monthly=latest?latest.monthly/100:(r.beforeQuote?.monthly??0)
  }
  return {...base,log:(trash?d.kind+' déplacé dans la corbeille · ':d.kind+' restauré · ')+d.ref}
 })
 // Le PDF n'est effacé qu'une fois le dossier enregistré : jamais de référence vers un fichier absent.
 if(blob)await c.db.delete(blob)
 return out
}

// ---------- Comptes rendus ----------
async function reportOp(c,op,i,dry){
 return mutateLead(c,i.lead,i.revision,dry,async(r,check)=>{
  const live=(r.reports||[]).find(x=>reportKey(x)===i.at),binned=(r.reportBin||[]).find(x=>reportKey(x)===i.at),x=live||binned
  if(!x)throw new DmError('Compte rendu introuvable.',404)
  const base={label:'Compte rendu · '+str(x.subject,80)+' · '+(r.name||r.email||leadRef(r.id)),ref:'CR-'+i.at}
  if(op==='archive'||op==='unarchive')throw new DmError('Les comptes rendus se placent dans la corbeille.')
  if(op==='trash'&&binned||op==='restore'&&live)return {...base,already:true}
  if(op==='purge'&&!binned)throw new DmError('Place d’abord le compte rendu dans la corbeille.',409)
  check()
  if(r.deleted)throw new DmError('Dossier dans la corbeille. Restaure-le d’abord.',409)
  if(dry)return {...base,relations:op==='trash'?['La relance et la prochaine action déjà appliquées au dossier ne sont pas modifiées']:[]}
  if(op==='trash'){r.reports=r.reports.filter(v=>v!==x);r.reportBin=[{...x,deleted:{at:c.now,by:BY}},...(r.reportBin||[])];return {...base,log:'Compte rendu placé dans la corbeille'}}
  if(op==='restore'){const {deleted,...back}=x;r.reportBin=r.reportBin.filter(v=>v!==x);r.reports=[back,...(r.reports||[])].sort((a,b)=>b.when-a.when);return {...base,log:'Compte rendu restauré'}}
  r.reportBin=r.reportBin.filter(v=>v!==x)
  return {...base,log:'Compte rendu supprimé définitivement'}
 })
}
export async function editReport(c,a){
 const i={lead:a.lead,at:a.at}
 if(!LEAD.test(i.lead)||!Number.isSafeInteger(i.at))throw new DmError('Requête invalide.')
 const f=a.fields||{}
 const x={subject:str(f.subject),people:str(f.people,500),channel:str(f.channel,40),body:str(f.body,12000),decisions:str(f.decisions,3000),next:str(f.next)}
 if(!x.subject||!x.body)throw new DmError('L’objet et le compte rendu sont obligatoires.')
 if(String(f.body||'').length>12000||String(f.decisions||'').length>3000)throw new DmError('Texte trop long.')
 return mutateLead(c,i.lead,a.revision,false,async(r,check)=>{
  const cur=(r.reports||[]).find(v=>reportKey(v)===i.at)
  if(!cur)throw new DmError('Compte rendu introuvable.',404)
  check()
  if(r.deleted)throw new DmError('Dossier dans la corbeille.',409)
  // Date, qualification et relance d'origine conservées : seule la rédaction change.
  Object.assign(cur,x,{edited:c.now})
  return {label:'Compte rendu',ref:'CR-'+i.at,log:'Compte rendu modifié · '+x.subject}
 })
}

// ---------- Prospects Apollo / CSV ----------
async function prospectOps(c,op,items,dry){
 const results=new Map(),byKind={contacts:[],accounts:[]}
 for(const i of items)byKind[i.kind].push(i)
 for(const kind of ['contacts','accounts']){
  const group=byKind[kind]
  if(!group.length)continue
  // Purge : marqueurs persistants écrits AVANT le retrait, pour qu'aucune synchronisation Apollo ne recrée la fiche.
  if(op==='purge'&&!dry){
   const list=await c.prospects(kind),ids=[]
   for(const i of group){const r=list.find(x=>x.id===i.id);if(r?.deleted&&i.revision===(r.rev||0))ids.push(...[r.apolloId,...(r.alias||[])].filter(Boolean))}
   if(ids.length)await addTombs(c,kind,ids)
  }
  const out=await mutateProspects(c.pdb,kind,list=>{
   let changed=false
   for(const i of group){
    const r=list.find(x=>x.id===i.id),k=keyOf(i)
    try{
     if(!r)throw new DmError('Fiche introuvable.',404)
     const name=kind==='contacts'?[r.firstName,r.lastName].filter(Boolean).join(' ')||r.email||r.linkedin:r.company||r.domain
     const base={label:name||prospectRef(kind,r.id),ref:prospectRef(kind,r.id)}
     const relations=[r.leadId?'Converti en dossier '+leadRef(r.leadId)+' : le dossier n’est pas modifié':'',r.apolloId?'Aucune suppression dans Apollo':'',r.review?.length?r.review.length+' doublon(s) possible(s) signalé(s)':''].filter(Boolean)
     const done=v=>results.set(k,{ok:true,...base,...v})
     if(op==='archive'){if(r.deleted)throw new DmError('Fiche dans la corbeille.',409);if(r.archived){done({already:true});continue}}
     if(op==='unarchive'&&!r.archived){done({already:true});continue}
     if(op==='trash'&&r.deleted){done({already:true});continue}
     if(op==='restore'&&!r.deleted){done({already:true});continue}
     if(op==='purge'&&!r.deleted)throw new DmError('Place d’abord la fiche dans la corbeille.',409)
     if(i.revision!==(r.rev||0))throw stale()
     if(dry){done({relations:op==='purge'?[...relations,r.apolloId?'Marqueur de suppression : la prochaine synchronisation Apollo ne la recréera pas':''].filter(Boolean):relations});continue}
     if(op==='archive')r.archived={at:c.now,by:BY}
     if(op==='unarchive')delete r.archived
     if(op==='trash')r.deleted={at:c.now,by:BY,prev:{status:r.status||'Nouveau',archived:!!r.archived},relations}
     if(op==='restore')delete r.deleted
     if(op==='purge'){
      list.splice(list.indexOf(r),1)
      for(const o of list){
       if(o.review?.includes(r.id))o.review=o.review.filter(x=>x!==r.id)
       if(o.notDup?.includes(r.id))o.notDup=o.notDup.filter(x=>x!==r.id)
      }
     }else{r.rev=(r.rev||0)+1;r.updatedAt=c.now}
     changed=true
     done({revision:r.rev})
    }catch(e){if(!(e instanceof DmError))throw e;results.set(k,{ok:false,error:e.message,status:e.status})}
   }
   return changed?{}:{skipWrite:true}
  })
  void out
  c._p&&delete c._p[kind]
 }
 return results
}
const tombKey=kind=>'meta/tomb-'+kind
export async function tombs(pdb,kind){
 const e=await pdb.getWithMetadata(tombKey(kind),{type:'json'})
 return {set:new Set(Array.isArray(e?.data?.ids)?e.data.ids:[]),etag:e?.etag}
}
async function addTombs(c,kind,apolloIds){
 for(let n=0;n<5;n++){
  const {set,etag}=await tombs(c.pdb,kind)
  for(const id of apolloIds)set.add(tombHash(id))
  const ids=[...set].slice(-LIMITS.tomb)
  if((await c.pdb.setJSON(tombKey(kind),{ids,at:c.now},etag?{onlyIfMatch:etag}:{onlyIfNew:true})).modified)return
 }
 throw new DmError('Marqueurs de suppression non enregistrés. Réessaie.',409)
}

// ---------- Demandes de signature ----------
async function envelopeOp(c,op,i,dry){
 const key='sw/env/'+i.id,e=await c.db.getWithMetadata(key,{type:'json'})
 if(!e)throw new DmError('Demande introuvable.',404)
 const x=e.data,base={label:'Signature · '+str(x.title,100),ref:envRef(x.id)}
 const signed=!!(x.signedAt||x.archive||['Completed','Manually completed'].includes(x.remote?.status))
 if(op==='archive'){
  if(x.deleted)throw new DmError('Demande dans la corbeille.',409)
  if(x.archived)return {...base,already:true}
  if(UNSETTLED.includes(x.phase))throw new DmError('Demande à réconcilier avec SignWell : archivage impossible tant que son état est incertain.',409)
 }
 if(op==='unarchive'&&!x.archived||op==='trash'&&x.deleted||op==='restore'&&!x.deleted)return {...base,already:true}
 if(['trash','purge'].includes(op)){
  if(signed)throw new DmError('Document signé : protégé. Archive-le à la place.',403)
  if(!localOnly(x))throw new DmError('Demande transmise à SignWell : suppression impossible (quota et preuves préservés). Archive-la à la place.',403)
 }
 if(op==='purge'&&!x.deleted)throw new DmError('Place d’abord la demande dans la corbeille.',409)
 if(i.revision!==(x.revision||0))throw stale()
 const relations=op==='purge'?['Fichiers joints locaux effacés ; aucun appel à SignWell, quota inchangé']:['Aucun appel à SignWell · quota inchangé'+(signed?' · PDF signé et empreinte SHA-256 conservés':'')]
 if(dry)return {...base,relations}
 if(op==='purge'){
  const files=(await c.db.list({prefix:'sw/file/'+x.id+'/'})).blobs
  if(files.some(b=>b.key.endsWith('/signed')))throw new DmError('Preuve de signature présente : protégée.',403)
  const again=await c.db.getWithMetadata(key,{type:'json'})
  if(!again||again.etag!==e.etag)throw new DmError('Demande modifiée pendant la suppression. Actualise.',409)
  await c.db.delete(key)
  for(const b of files)await c.db.delete(b.key)
  return {...base,log:'purge'}
 }
 if(op==='archive')x.archived={at:c.now,by:BY}
 if(op==='unarchive')delete x.archived
 if(op==='trash')x.deleted={at:c.now,by:BY,prev:{phase:x.phase}}
 if(op==='restore')delete x.deleted
 x.revision=(x.revision||0)+1
 x.history=[{at:c.now,text:VERB[op]+' (CRM, local)'},...(x.history||[])].slice(0,60)
 if(!(await c.db.setJSON(key,x,{onlyIfMatch:e.etag})).modified)throw new DmError('Demande modifiée en parallèle. Actualise.',409)
 return {...base,revision:x.revision}
}

// ---------- Exécution groupée ----------
async function run(c,op,items,dry){
 const results=new Map()
 const pros=items.filter(i=>i.type==='prospect')
 if(pros.length)for(const [k,v] of await prospectOps(c,op,pros,dry))results.set(k,v)
 for(const i of items){
  if(i.type==='prospect')continue
  const k=keyOf(i)
  try{
   const fn={lead:leadOp,doc:docOp,report:reportOp,envelope:envelopeOp}[i.type]
   results.set(k,{ok:true,...await fn(c,op,i,dry)})
  }catch(e){
   if(!(e instanceof DmError))throw e
   results.set(k,{ok:false,error:e.message,status:e.status})
  }
 }
 const out=items.map(i=>({key:keyOf(i),type:i.type,...results.get(keyOf(i))}))
 if(!dry)for(const r of out)if(r.ok&&!r.already)await audit(c,op,r.type,r.ref)
 for(const r of out)delete r.log
 return out
}

// ---------- Corbeille centralisée ----------
export async function bin(c){
 const s=await c.settings(),items=[]
 const expires=at=>at?at+s.retentionDays*DAY:null
 const push=(x,protect)=>items.push({...x,expires:expires(x.deletedAt),protected:protect.length>0,protection:protect.join(', ')})
 for(const r of await c.leads()){
  const owner=r.name||r.email||leadRef(r.id)
  if(r.deleted){
   const info=await leadInfo(c,r)
   push({type:'lead',id:r.id,revision:r.revision||0,label:owner,kind:'Dossier commercial',ref:leadRef(r.id),deletedAt:r.deleted.at,previous:r.deleted.prev?.stage+(r.deleted.prev?.archived?' · archivé':''),relations:info.relations},info.purgeBlock)
   continue
  }
  for(const d of r.quoteBin||[])push({type:'doc',lead:r.id,ref:d.ref,revision:r.revision||0,label:d.kind+' · '+owner,kind:d.kind+' (version)',deletedAt:d.trashedAt||null,previous:'Version '+d.ref,relations:['Dossier '+leadRef(r.id)]},[])
  for(const x of r.reportBin||[])push({type:'report',lead:r.id,at:reportKey(x),revision:r.revision||0,label:str(x.subject,80)+' · '+owner,kind:'Compte rendu',ref:'CR-'+reportKey(x),deletedAt:x.deleted?.at||null,previous:'Compte rendu du '+paris(x.when),relations:['Dossier '+leadRef(r.id)]},[])
 }
 for(const kind of ['contacts','accounts'])for(const r of await c.prospects(kind))if(r.deleted){
  const name=kind==='contacts'?[r.firstName,r.lastName].filter(Boolean).join(' ')||r.email||r.linkedin:r.company||r.domain
  push({type:'prospect',kind,id:r.id,revision:r.rev||0,label:name||prospectRef(kind,r.id),kindLabel:kind==='contacts'?'Prospect':'Entreprise',ref:prospectRef(kind,r.id),deletedAt:r.deleted.at,previous:r.deleted.prev?.status||r.status,relations:r.deleted.relations||[]},[])
 }
 for(const x of await c.envs())if(x.deleted)push({type:'envelope',id:x.id,revision:x.revision||0,label:str(x.title,100),kind:'Signature locale',ref:envRef(x.id),deletedAt:x.deleted.at,previous:x.deleted.prev?.phase==='discarded'?'Abandonnée':'Préparée (non transmise)',relations:['Dossier '+leadRef(x.lead)]},localOnly(x)?[]:['transmise à SignWell'])
 for(const x of items)if(x.kindLabel){x.kind=x.kindLabel;delete x.kindLabel}
 return {items:items.sort((a,b)=>(b.deletedAt||0)-(a.deletedAt||0)),settings:s}
}
const purgeable=x=>!x.protected
const itemOf=x=>({type:x.type,id:x.id,kind:x.type==='prospect'?x.kind:undefined,lead:x.lead,ref:x.type==='doc'?x.ref:undefined,at:x.at,revision:x.revision})
// Purge automatique : désactivée par défaut, limitée aux éléments non protégés dont la conservation est échue.
export async function autoPurge(deps){
 const c=context(deps),s=await c.settings()
 if(s.autoPurge!==true)return {disabled:true,purged:0}
 const due=(await bin(c)).items.filter(x=>purgeable(x)&&x.deletedAt&&x.deletedAt+s.retentionDays*DAY<=c.now).slice(0,LIMITS.purgeRun)
 if(!due.length)return {purged:0}
 const out=await run(c,'purge',due.map(itemOf),false)
 return {purged:out.filter(x=>x.ok).length,failed:out.filter(x=>!x.ok).length}
}

// ---------- Point d'entrée ----------
const ok=(x,status=200)=>[x,status]
const no=(error,status=400,extra={})=>[{error,...extra},status]
export async function handleData(a,deps){
 const c=context(deps)
 try{
  if(a.action==='dmBin'){
   const v=await bin(c),[tc,ta]=await Promise.all([tombs(c.pdb,'contacts'),tombs(c.pdb,'accounts')])
   return ok({...v,tombstones:{contacts:tc.set.size,accounts:ta.set.size},audit:await auditList(c.db),limits:LIMITS})
  }
  if(a.action==='dmSettings'){
   const {s,etag}=await settings(c.db)
   if(a.retentionDays==null&&a.autoPurge==null)return ok({settings:s})
   if(a.revision!==s.revision)return no('Paramètres modifiés entre-temps. Actualise.',409)
   const next={...s}
   if(a.retentionDays!=null){if(!Number.isInteger(a.retentionDays)||a.retentionDays<LIMITS.retentionMin||a.retentionDays>LIMITS.retentionMax)return no('Durée de conservation entre '+LIMITS.retentionMin+' et '+LIMITS.retentionMax+' jours.');next.retentionDays=a.retentionDays}
   if(a.autoPurge!=null){
    if(typeof a.autoPurge!=='boolean')return no('Valeur invalide.')
    if(a.autoPurge&&a.confirm!==true)return no('Confirmation explicite du propriétaire requise.')
    next.autoPurge=a.autoPurge
   }
   next.revision=s.revision+1
   if(!(await c.db.setJSON('dm/settings',next,etag?{onlyIfMatch:etag}:{onlyIfNew:true})).modified)return no('Paramètres modifiés en parallèle.',409)
   await audit(c,'edit','settings','Conservation '+next.retentionDays+' j · purge auto '+(next.autoPurge?'activée':'désactivée'))
   return ok({settings:next})
  }
  if(a.action==='dmUntomb'){
   if(a.confirm!==true||!['contacts','accounts'].includes(a.kind))return no('Confirmation requise.')
   const {etag}=await tombs(c.pdb,a.kind)
   if(etag&&!(await c.pdb.setJSON(tombKey(a.kind),{ids:[],at:c.now},{onlyIfMatch:etag})).modified)return no('Marqueurs modifiés en parallèle.',409)
   await audit(c,'edit','prospect','Marqueurs de suppression levés · '+a.kind)
   return ok({cleared:true})
  }
  if(a.action==='dmDuplicate')return ok(await duplicateLead(c,a))
  if(a.action==='dmEdit'){
   if(a.type!=='report')return no('Modification prise en charge par le formulaire de la fiche.')
   const v=await editReport(c,a)
   await audit(c,'edit','report',v.ref)
   delete v.log
   return ok(v)
  }
  if(a.action==='dmEmpty'){
   if(a.confirm!==EMPTY_WORD)return no('Saisis « '+EMPTY_WORD+' » pour confirmer.')
   const all=(await bin(c)).items,targets=all.filter(purgeable).slice(0,LIMITS.purgeRun)
   const out=targets.length?await run(c,'purge',targets.map(itemOf),false):[]
   return ok({purged:out.filter(x=>x.ok).length,failed:out.filter(x=>!x.ok),protected:all.filter(x=>!purgeable(x)).length,more:all.filter(purgeable).length>targets.length})
  }
  const op=a.action==='dmDeps'?(Object.values(OPS).includes(a.op)?a.op:null):OPS[a.action]
  if(!op)return no('Action inconnue.')
  if(!Array.isArray(a.items)||!a.items.length||a.items.length>LIMITS.bulk)return no('Sélection invalide ('+LIMITS.bulk+' éléments maximum par lot).')
  if(a.items.some(i=>!validItem(i)))return no('Élément invalide dans la sélection.')
  const keys=a.items.map(keyOf)
  if(new Set(keys).size!==keys.length)return no('Élément en double dans la sélection.')
  if(op==='purge'&&a.action!=='dmDeps'&&a.confirm!==PURGE_WORD)return no('Saisis « '+PURGE_WORD+' » pour confirmer la suppression définitive.')
  const results=await run(c,op,a.items,a.action==='dmDeps')
  return ok({op,results,done:results.filter(x=>x.ok).length,failed:results.filter(x=>!x.ok).length})
 }catch(e){
  if(e instanceof DmError)return no(e.message,e.status)
  if(e?.constructor?.name==='Conflict')return no('Données modifiées en parallèle. Réessaie.',409)
  throw e
 }
}
export {context}
