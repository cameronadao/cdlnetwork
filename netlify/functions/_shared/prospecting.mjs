// Espace Prospection : stockage distinct des dossiers commerciaux (magasin cdb-prospects-v1).
// Synchronisation unidirectionnelle Apollo → CDB Workspace et import CSV.
// Règles : rien n'est supprimé quand un élément disparaît d'Apollo, les statuts, notes et champs
// modifiés à la main ne sont jamais écrasés, aucune opportunité n'est créée automatiquement.
import {createHash,randomBytes} from 'node:crypto'
import {ApolloError,discover} from './apollo.mjs'
import {validFirm,firms,exactFirm,registryBlocked} from './registry.mjs'
import {validateNotesRich,setNotesRich,mergeRichNotes} from './notes.mjs'

export const STATUSES=['Nouveau','À qualifier','Qualifié','À contacter','Contacté','En discussion','Non intéressé','Converti']
export const LIMITS={contacts:5000,accounts:3000,batch:250,pages:50,history:100,notes:4000,bulk:500}
const SOCIAL_FIELDS=['instagram','facebook','tiktok','youtube','x','threads','pinterest','whatsapp']
const SOCIAL_PLATFORMS={
 instagram:['instagram.com','https://www.instagram.com/'],
 facebook:['facebook.com','https://www.facebook.com/'],
 tiktok:['tiktok.com','https://www.tiktok.com/@'],
 youtube:['youtube.com','https://www.youtube.com/@'],
 x:['x.com','https://x.com/'],
 threads:['threads.net','https://www.threads.net/@'],
 pinterest:['pinterest.com','https://www.pinterest.com/']
}
function socialUrl(field,v){
 const s=String(v??'').trim()
 if(!s||s.length>300||/[\u0000-\u001f\u007f]/.test(s))return ''
 if(field==='whatsapp'){
  const n=(s.startsWith('+')?s.replace(/[ .()-]/g,''):s).replace(/^https:\/\/wa\.me\//i,'').replace(/^\+/,'').replace(/\/$/,'')
  return /^[1-9]\d{6,14}$/.test(n)?'https://wa.me/'+n:''
 }
 const platform=SOCIAL_PLATFORMS[field];if(!platform||/\s/.test(s)||s.includes('\\'))return ''
 const [host,prefix]=platform
 if(s.startsWith('@')&&/^@[A-Za-z0-9._-]{1,100}$/.test(s))return prefix+s.slice(1)
 try{
  const u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s)
  const h=u.hostname.toLowerCase().replace(/^www\./,'')
  const allowed=h===host||(field==='x'&&h==='twitter.com')||(field==='threads'&&h==='threads.com')||(field==='facebook'&&h==='m.facebook.com')
  if(!allowed||u.username||u.password||u.port||!['https:','http:'].includes(u.protocol)||u.pathname==='/')return ''
  const p=u.pathname.replace(/\/+$/,'')
  if(!p||p.includes('\\'))return ''
  // Facebook utilise parfois une URL de profil avec un identifiant numérique.
  const id=field==='facebook'&&p==='/profile.php'?u.searchParams.get('id'):null
  if(field==='facebook'&&p==='/profile.php'&&!/^\d+$/.test(id||''))return ''
  // Un lien d'application / de redirection n'est pas un profil.
  if(/^\/(?:l\.php|flx\/warn|login|redirect|share|sharer|intent|oauth|account|settings)(?:[/.]|$)/i.test(p))return ''
  return 'https://'+u.hostname+p+(id?'?id='+id:'')
 }catch{return ''}
}
export const FIELDS={
 contacts:['firstName','lastName','email','phone','title','company','industry','size','website','domain','linkedin','city','country',...SOCIAL_FIELDS],
 accounts:['company','email','industry','size','website','domain','linkedin','phone','city','country',...SOCIAL_FIELDS]
}
export const actions=new Set(['prCreate','prDiscover','prospects','prSync','prImport','prUpdate','prResolve','prConvert','prRegistryLookup','prRegistrySave','prFollowup','prLinkAccount'])
const KINDS=['contacts','accounts']
const STALE=15*60000
const leadKey=/^[a-f0-9]{64}$/,localKey=/^[a-f0-9]{24}$/

// ---------- Normalisation (même logique que js/prospection.js côté navigateur) ----------
export const str=(v,n=180)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n)
export function noteText(v,n=4000){
 const s=String(v??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,' ').slice(0,n)
 return s.trim()?s:''
}
export function normEmail(v){
 const s=str(v,254).toLowerCase()
 return /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[a-z]{2,63}$/.test(s)&&!/not_unlocked|@domain\.com$/.test(s)?s:''
}
export function normDomain(v){
 let s=str(v,300).toLowerCase()
 if(!s)return ''
 s=s.replace(/^[a-z][a-z0-9+.-]*:\/\//,'').split(/[\/?#]/)[0].replace(/^[^@]*@/,'').replace(/:\d+$/,'').replace(/\.$/,'')
 try{s=new URL('http://'+s).hostname}catch{return ''}
 s=s.replace(/^www\./,'')
 return /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(s)?s:''
}
export function normLinkedin(v){
 let s=str(v,300).toLowerCase()
 if(!s)return ''
 s=s.replace(/^[a-z]+:\/\//,'').replace(/^([a-z]{2}|www|m|mobile)\./,'').split(/[?#]/)[0].replace(/\/+$/,'')
 const m=s.match(/^linkedin\.com\/(in|company|pub|school)\/([^\/\s]+)/)
 if(!m)return ''
 let slug=m[2]
 try{slug=decodeURIComponent(slug)}catch{}
 return 'linkedin.com/'+m[1]+'/'+slug
}
export const normText=v=>str(v,300).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 .replace(/\b(sas|sasu|sarl|eurl|sa|sci|scop|inc|ltd|llc|gmbh|corp|co|the|groupe|group)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim()
// Marqueur de suppression définitive : empreinte de l'identifiant Apollo (aucune donnée personnelle conservée).
export const tombHash=id=>createHash('sha256').update('cdb-tomb:'+id).digest('hex')
const linkedinUrl=v=>{const n=normLinkedin(v);return n?'https://www.'+n:''}
function webUrl(v){
 let s=str(v,300)
 if(!s)return ''
 if(!/^https?:\/\//i.test(s))s='https://'+s
 try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)&&normDomain(u.hostname)?u.origin+(u.pathname==='/'?'':u.pathname):''}catch{return ''}
}
const phoneOf=v=>{const s=str(v,50);return /^[+\d\s().\-\/]{6,50}$/.test(s)&&/\d{6}/.test(s.replace(/\D/g,''))?s:''}
const apolloOf=v=>{const s=str(v,64);return /^[A-Za-z0-9_-]{6,64}$/.test(s)?s:''}

export function cleanItem(kind,raw){
 const o={}
 for(const f of FIELDS[kind]){
  const v=raw?.[f]
  const c=f==='email'?normEmail(v):f==='domain'?normDomain(v):f==='linkedin'?linkedinUrl(v):f==='website'?webUrl(v):f==='phone'?phoneOf(v):SOCIAL_FIELDS.includes(f)?socialUrl(f,v):f==='size'?str(v,40):str(v)
  if(c)o[f]=c
 }
 if(!o.domain&&o.website)o.domain=normDomain(o.website)
 const id=apolloOf(raw?.apolloId)
 if(id)o.apolloId=id
 if(kind==='contacts'&&apolloOf(raw.personId))o.personId=apolloOf(raw.personId)
 const notes=noteText(raw?.notes,LIMITS.notes)
 if(notes)o.notes=notes
 return o
}
// Retourne un message d'erreur sans donnée personnelle, ou '' si la ligne est exploitable.
export function invalid(kind,raw,item,strict){
 if(strict&&str(raw?.email)&&!item.email)return 'e-mail invalide'
 if(strict&&str(raw?.linkedin)&&!item.linkedin)return 'URL LinkedIn invalide'
 for(const f of SOCIAL_FIELDS)if(strict&&String(raw?.[f]??'').trim()&&!item[f])return 'Lien invalide : '+f
 if(kind==='contacts')return item.apolloId||item.personId||item.email||item.linkedin||((item.firstName||item.lastName)&&item.company)?'':'identifiant manquant (e-mail, LinkedIn, ou nom et entreprise)'
 return item.apolloId||item.company||item.domain?'':'nom d’entreprise ou domaine manquant'
}
const fullName=r=>[r.firstName,r.lastName].filter(Boolean).join(' ')
const fuzzyKey=(kind,r)=>kind==='contacts'?(fullName(r)&&r.company?normText(fullName(r))+'|'+normText(r.company):''):normText(r.company)

// ---------- Index et fusion ----------
export function buildIndex(kind,list){
 const ix={byId:new Map(),person:new Map(),apollo:new Map(),email:new Map(),linkedin:new Map(),domain:new Map(),fuzzy:new Map()}
 for(const r of list)addToIndex(kind,ix,r)
 return ix
}
function addToIndex(kind,ix,r){
 ix.byId.set(r.id,r)
 if(r.personId)ix.person.set(r.personId,r)
 for(const a of [r.apolloId,...(r.alias||[])])if(a&&!ix.apollo.has(a))ix.apollo.set(a,r)
 if(kind==='contacts'){
  if(r.email&&!ix.email.has(r.email))ix.email.set(r.email,r)
  const l=normLinkedin(r.linkedin);if(l&&!ix.linkedin.has(l))ix.linkedin.set(l,r)
 }else if(r.domain&&!ix.domain.has(r.domain))ix.domain.set(r.domain,r)
 const k=fuzzyKey(kind,r)
 if(k){if(!ix.fuzzy.has(k))ix.fuzzy.set(k,[]);if(!ix.fuzzy.get(k).includes(r))ix.fuzzy.get(k).push(r)}
}
// Correspondances fortes, dans l'ordre de priorité demandé.
export function strongMatches(kind,ix,item){
 const out=[]
 const push=(r,via)=>{if(r&&!out.some(x=>x.r===r))out.push({r,via})}
 if(item.personId)push(ix.person.get(item.personId),'person')
 if(item.apolloId)push(ix.apollo.get(item.apolloId),'apollo')
 if(kind==='contacts'){
  if(item.email)push(ix.email.get(item.email),'email')
  const l=normLinkedin(item.linkedin);if(l)push(ix.linkedin.get(l),'linkedin')
 }else if(item.domain)push(ix.domain.get(item.domain),'domain')
 return out
}
export function fuzzyMatches(kind,ix,item,self){
 const k=fuzzyKey(kind,item)
 if(!k)return []
 return (ix.fuzzy.get(k)||[]).filter(r=>r!==self&&!(self?.notDup||[]).includes(r.id)&&!(r.notDup||[]).includes(self?.id))
}
function flag(a,b){
 if(a===b)return
 a.review=[...new Set([...(a.review||[]),b.id])].slice(0,20)
 b.review=[...new Set([...(b.review||[]),a.id])].slice(0,20)
}
const newId=()=>randomBytes(12).toString('hex')
// Applique les valeurs entrantes non vides sur les champs non modifiés à la main.
function applyIncoming(kind,rec,item){
 let changed=false
 for(const f of FIELDS[kind]){
  const v=item[f]
  if(v&&!rec.edited?.[f]&&rec[f]!==v){rec[f]=v;changed=true}
 }
 if(item.personId&&!rec.personId){rec.personId=item.personId;changed=true}
 if(item.apolloId&&!rec.apolloId){rec.apolloId=item.apolloId;changed=true}
 else if(item.apolloId&&rec.apolloId!==item.apolloId&&!(rec.alias||[]).includes(item.apolloId)){rec.alias=[...(rec.alias||[]),item.apolloId].slice(0,10);changed=true}
 if(item.notes&&!rec.notes){rec.notes=item.notes;changed=true}
 return changed
}
// Fusionne un lot dans la liste (modifiée en place). Retourne les compteurs de l'opération.
export function mergeBatch(kind,list,raws,{source,now,strict=false,firstLine=1,tomb=null}){
 const ix=buildIndex(kind,list),seen=new Set()
 const c={fetched:raws.length,created:0,updated:0,unchanged:0,duplicates:0,errors:0,messages:[]}
 raws.forEach((raw,i)=>{
  const line=Number.isInteger(raw?.line)?raw.line:firstLine+i
  const item=cleanItem(kind,raw||{}),why=invalid(kind,raw,item,strict)
  if(why){c.errors++;if(c.messages.length<20)c.messages.push((source==='Apollo'?'Élément ':'Ligne ')+line+' : '+why);return}
  // Fiche supprimée définitivement dans le CRM : la synchronisation Apollo ne la recrée pas (réimport CSV explicite possible).
  if(source==='Apollo'&&tomb?.size&&[item.apolloId].some(id=>id&&tomb.has(tombHash(id)))){c.ignored=(c.ignored||0)+1;return}
  const strong=strongMatches(kind,ix,item)
  let target=strong[0]
  // Deux identifiants Apollo différents pour une même clé secondaire : validation manuelle.
  if(target&&target.via!=='person'&&target.via!=='apollo'&&item.apolloId&&target.r.apolloId&&target.r.apolloId!==item.apolloId&&!(target.r.alias||[]).includes(item.apolloId))target=null
  if(target){
   const rec=target.r
   if(seen.has(rec.id)||target.via!=='apollo'||source!==(rec.source||source))c.duplicates++
   seen.add(rec.id)
   const changed=applyIncoming(kind,rec,item)
   rec.sources=[...new Set([...(rec.sources||[rec.source]),source])]
   if(source==='Apollo')rec.syncedAt=now
   for(const other of strong.slice(1))if(other.r!==rec){flag(rec,other.r);c.duplicates++}
   if(changed){rec.rev=(rec.rev||0)+1;rec.updatedAt=now;c.updated++}else c.unchanged++
   addToIndex(kind,ix,rec)
   return
  }
  if(list.length>=LIMITS[kind]){c.errors++;if(c.messages.length<20)c.messages.push('Capacité maximale atteinte ('+LIMITS[kind]+')');return}
  const rec={id:newId(),kind,...item,source,sources:[source],status:'Nouveau',importedAt:now,rev:1}
  if(source==='Apollo')rec.syncedAt=now
  list.push(rec)
  seen.add(rec.id)
  const candidates=[...strong.map(x=>x.r),...fuzzyMatches(kind,ix,rec,rec)]
  if(candidates.length){for(const r of candidates)flag(rec,r);c.duplicates++}
  addToIndex(kind,ix,rec)
  c.created++
 })
 return c
}

// ---------- Stockage ----------
const listKey=kind=>'list/'+kind
export async function read(pdb,kind){
 const e=await pdb.getWithMetadata(listKey(kind),{type:'json'})
 return {list:Array.isArray(e?.data?.items)?e.data.items:[],etag:e?.etag}
}
export class Conflict extends Error{}
// Lecture-modification-écriture protégée par etag, rejouée si une autre écriture est passée entre-temps.
export async function mutate(pdb,kind,fn){
 for(let i=0;i<5;i++){
  const {list,etag}=await read(pdb,kind)
  const out=fn(list)
  if(out?.skipWrite)return out
  const res=await pdb.setJSON(listKey(kind),{items:list,at:Date.now()},etag?{onlyIfMatch:etag}:{onlyIfNew:true})
  if(res?.modified)return out
 }
 throw new Conflict()
}
async function runs(pdb){
 const e=await pdb.getWithMetadata('meta/history',{type:'json'})
 return {list:Array.isArray(e?.data?.runs)?e.data.runs:[],etag:e?.etag}
}
async function saveRun(pdb,run){
 for(let i=0;i<5;i++){
  const {list,etag}=await runs(pdb)
  const next=[run,...list.filter(x=>x.id!==run.id)].sort((a,b)=>b.at-a.at).slice(0,LIMITS.history)
  const res=await pdb.setJSON('meta/history',{runs:next},etag?{onlyIfMatch:etag}:{onlyIfNew:true})
  if(res?.modified)return run
 }
 throw new Conflict()
}
async function findRun(pdb,id){return typeof id==='string'&&localKey.test(id)?(await runs(pdb)).list.find(x=>x.id===id):null}
const totals=(run,c)=>{for(const k of ['fetched','created','updated','unchanged','duplicates','errors','ignored'])run[k]=(run[k]||0)+(c[k]||0);run.messages=[...(run.messages||[]),...(c.messages||[])].slice(0,20)}
const label={contacts:'contacts',accounts:'entreprises'}

// Suivi pré-commercial : aucun envoi externe, aucune création de dossier implicite.
export const FOLLOW_CHANNELS=['E-mail','Appel','LinkedIn','Facebook','Instagram','TikTok','WhatsApp','Rendez-vous','Visio','Note','Autre']
export const FOLLOW_TYPES=['Premier contact','Relance','Réponse reçue','Plaquette envoyée','Rendez-vous','Note','Autre','Action effectuée']
const MAX_ACTIVITIES=200
const validAt=n=>Number.isSafeInteger(n)&&n>=946684800000&&n<4102444800000
const validText=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
export const followActive=(r,lead=null)=>!r.deleted&&!r.archived&&r.status!=='Non intéressé'&&!registryBlocked(r)&&(!r.leadId||(lead&&!lead.deleted&&!lead.archived&&!['Test','Perdu','Terminé'].includes(lead.stage)&&lead.interest!=='Aucun'&&!registryBlocked(lead)))
export function mergeFollowups(dst,src){
 const a=dst.followup,b=src.followup
 if(!a&&!b)return true
 if(a?.next&&b?.next&&JSON.stringify(a.next)!==JSON.stringify(b.next))return false
 const entries=[...(a?.entries||[]),...(b?.entries||[])].filter((x,i,arr)=>arr.findIndex(y=>y.id===x.id)===i).sort((x,y)=>y.at-x.at)
 if(entries.length>MAX_ACTIVITIES)return false
 dst.followup={entries,next:a?.next||b?.next||null}
 return true
}
// ---------- Actions ----------
const ok=(x,status=200)=>[x,status]
const no=(error,status=400,extra={})=>[{error,...extra},status]
export async function handleProspecting(a,{sales,pdb,now=Date.now(),search,leads,apolloReady=false,registrySearch=firms,registryExact=exactFirm}){
 const kind=a.kind
 if(['prRegistryLookup','prRegistrySave'].includes(a.action)){
  if(!KINDS.includes(kind)||typeof a.id!=='string'||!localKey.test(a.id))return no('Fiche invalide.')
  const found=(await read(pdb,kind)).list.find(r=>r.id===a.id&&!r.deleted)
  if(!found)return no('Fiche introuvable.',404)
  if(a.revision!==(found.rev||0))return no('Fiche modifiée entre-temps. Actualise avant de continuer.',409)
  if(a.action==='prRegistryLookup'){
   if(!validFirm(a.q))return no('Indique une raison sociale ou un SIREN (3 à 100 caractères).')
   try{return ok({items:await registrySearch(a.q,{now})})}catch{return no('Annuaire indisponible. Réessaie plus tard.',503)}
  }
  if(a.confirm!==true||typeof a.siren!=='string'||!/^\d{9}$/.test(a.siren))return no('Confirme le SIREN à associer.')
  // Relire la source officielle à la sauvegarde : ne jamais accepter un statut fourni par le navigateur.
  let verified
  try{verified=await registryExact(a.siren,{now})}catch{return no('Annuaire indisponible. Aucune modification enregistrée.',503)}
  if(!verified||verified.siren!==a.siren)return no('SIREN introuvable dans l’annuaire. Aucune modification enregistrée.',404)
  const out=await mutate(pdb,kind,list=>{
   const r=list.find(x=>x.id===a.id&&!x.deleted)
   if(!r||a.revision!==(r.rev||0))return {skipWrite:true,conflict:true}
   // Ne pas écraser les champs commerciaux, les notes ou le statut du dossier.
   r.registry={...verified,verifiedFor:r.company||''}
   r.rev=(r.rev||0)+1;r.updatedAt=now
   return {registry:r.registry,revision:r.rev}
  })
  return out.conflict?no('Fiche modifiée entre-temps. Actualise avant de continuer.',409):ok(out)
 }
 if(a.action==='prFollowup'){
  if(!KINDS.includes(kind)||typeof a.id!=='string'||!localKey.test(a.id)||!['log','plan','done','cancel'].includes(a.op))return no('Action de suivi invalide.')
  if(a.op==='log'&&(!FOLLOW_CHANNELS.includes(a.channel)||!FOLLOW_TYPES.includes(a.type)||!validText(a.text,1200)||!validAt(a.at)||a.at>now+5*60000))return no('Renseigne le canal, la date passée et le détail de l’activité (1 à 1200 caractères).')
  if(a.op==='plan'&&(!FOLLOW_CHANNELS.includes(a.channel)||!validText(a.title,180)||!validAt(a.due)))return no('Renseigne une action, un canal et une échéance valides.')
  const found=(await read(pdb,kind)).list.find(r=>r.id===a.id&&!r.deleted)
  if(!found)return no('Fiche introuvable.',404)
  const linked=found.leadId?await sales.get('lead/'+found.leadId,{type:'json'}):null
  const out=await mutate(pdb,kind,list=>{
   const r=list.find(x=>x.id===a.id&&!x.deleted)
   if(!r||a.revision!==(r.rev||0)||found.leadId!==r.leadId)return {conflict:true,skipWrite:true}
   if(r.archived)return {archived:true,skipWrite:true}
   // Les anciennes activités restent consultables/enregistrables ; aucune nouvelle relance si bloquée.
   if(a.op==='plan'&&!followActive(r,linked))return {blocked:true,skipWrite:true}
   const f=r.followup??{entries:[],next:null}
   f.entries??=[]
   if((a.op==='log'||a.op==='done')&&f.entries.length>=MAX_ACTIVITIES)return {full:true,skipWrite:true}
   if(a.op==='log')f.entries.unshift({id:newId(),at:a.at,channel:a.channel,type:a.type,text:a.text.trim(),recordedAt:now})
   if(a.op==='plan')f.next={title:str(a.title,180),channel:a.channel,due:a.due}
   if(a.op==='done'||a.op==='cancel'){
    if(!f.next)return {missing:true,skipWrite:true}
    if(a.op==='done')f.entries.unshift({id:newId(),at:now,channel:f.next.channel,type:'Action effectuée',text:f.next.title,recordedAt:now})
    f.next=null
   }
   f.entries.sort((x,y)=>y.at-x.at||y.recordedAt-x.recordedAt)
   r.followup=f;r.rev=(r.rev||0)+1;r.updatedAt=now
   return {revision:r.rev,followup:f}
  })
  if(out.conflict)return no('Fiche modifiée entre-temps. Actualise avant de continuer.',409)
  if(out.archived)return no('Fiche archivée : désarchive-la avant de modifier le suivi.',409)
  if(out.blocked)return no('Suivi suspendu : opposition, fermeture, refus ou dossier clôturé.',409)
  if(out.full)return no('Journal plein (200 activités). Aucune entrée supprimée.',409)
  if(out.missing)return no('Aucune action planifiée.',409)
  return ok(out)
 }
 if(a.action==='prLinkAccount'){
  if(kind!=='accounts'||a.confirm!==true||typeof a.id!=='string'||!localKey.test(a.id)||typeof a.leadId!=='string'||!leadKey.test(a.leadId))return no('Confirme le dossier à associer.')
  const target=await sales.get('lead/'+a.leadId,{type:'json'})
  if(!target||target.deleted||target.archived||target.stage==='Test')return no('Dossier introuvable ou inactif.',404)
  const out=await mutate(pdb,kind,list=>{
   const r=list.find(x=>x.id===a.id&&!x.deleted)
   if(!r||r.archived||r.leadId||a.revision!==(r.rev||0)||list.some(x=>x!==r&&!x.deleted&&x.leadId===a.leadId))return {conflict:true,skipWrite:true}
   r.leadId=a.leadId;r.status='Converti';r.convertedAt=now;r.rev=(r.rev||0)+1;r.updatedAt=now
   return {leadId:r.leadId,revision:r.rev}
  })
  return out.conflict?no('Entreprise ou dossier déjà associé, fiche modifiée ou indisponible.',409):ok(out)
 }
 if(a.action==='prDiscover'){
  if(!apolloReady)return no('Apollo non configuré.',503)
  const keywords=str(a.keywords,120),title=str(a.title,100),location=str(a.location,100),page=a.page??1
  if(!(keywords||title||location)||!Number.isInteger(page)||page<1||page>100)return no('Précise un critère de recherche.')
  try{
   const people=await discover({keywords,title,location,page})
   return ok({people:people.map(p=>cleanItem('contacts',p)).filter(p=>p.personId)})
  }catch(e){return no(e instanceof ApolloError?e.message:'Recherche Apollo indisponible.',e.status===429?429:502)}
 }
 if(a.action==='prCreate'){
  if(!KINDS.includes(kind)||!a.fields||typeof a.fields!=='object')return no('Fiche invalide.')
  const item=cleanItem(kind,{...a.fields,apolloId:null,personId:a.fromApollo===true?a.fields.personId:null})
  let rich
  try{if(a.notesRich!==undefined)rich=validateNotesRich(a.notesRich,item.notes||'',LIMITS.notes)}catch(e){return no(e.message)}
  const why=invalid(kind,a.fields,item,true)
  if(why)return no('Fiche incomplète : '+why+'.')
  const result=await mutate(pdb,kind,list=>{
   const ix=buildIndex(kind,list)
   const strong=strongMatches(kind,ix,item)
   const possible=fuzzyMatches(kind,ix,item).filter(r=>kind==='accounts'?!(r.domain&&item.domain&&r.domain!==item.domain):!(r.email&&item.email&&r.email!==item.email))
   if(strong.length>1||(!strong.length&&possible.length>1))return {skipWrite:true,error:'Plusieurs identifiants en conflit. Vérifie les doublons.'}
   const existing=strong[0]?.r||possible[0]
   if(existing)return {skipWrite:true,id:existing.deleted?null:existing.id,existing:true,error:existing.deleted?'Fiche présente dans la corbeille. Restaure-la avant de continuer.':null}
   const source=item.personId?'Apollo':'Saisie manuelle'
   const c=mergeBatch(kind,list,[item],{source,now,strict:true})
   if(!c.created)return {skipWrite:true,error:c.messages[0]||'Création impossible.'}
   const rec=list.at(-1)
   if(rich)rec.notesRich=rich
   if(!item.personId)rec.edited=Object.fromEntries(FIELDS[kind].filter(k=>item[k]).map(k=>[k,true]))
   return {id:rec.id}
  })
  return result.error?no(result.error,409):ok({id:result.id,existing:!!result.existing})
 }
 if(a.action==='prospects'){
  const [c,acc,h]=await Promise.all([read(pdb,'contacts'),read(pdb,'accounts'),runs(pdb)])
  const history=h.list.map(r=>r.state==='En cours'&&now-r.updatedAt>STALE?{...r,state:'Interrompue'}:r)
  return ok({contacts:c.list,accounts:acc.list,history,limits:LIMITS,statuses:STATUSES,apolloReady})
 }
 if(a.action==='prSync'){
  if(!KINDS.includes(kind)||!Number.isInteger(a.page)||a.page<1||a.page>LIMITS.pages)return no('Paramètres de synchronisation invalides.')
  if(!apolloReady)return no('APOLLO_API_KEY absente du serveur.',503)
  let run
  if(a.page===1){
   run={id:newId(),at:now,updatedAt:now,source:'Apollo',type:'Synchronisation des '+label[kind],kind,page:0,state:'En cours',fetched:0,created:0,updated:0,unchanged:0,duplicates:0,errors:0,messages:[]}
  }else{
   run=await findRun(pdb,a.runId)
   if(!run||run.kind!==kind||run.source!=='Apollo'||run.state!=='En cours'||run.page!==a.page-1)return no('Synchronisation introuvable ou déjà terminée. Relance-la.',409)
  }
  let result
  try{result=await search(kind,a.page)}
  catch(e){
   const status=e instanceof ApolloError?e.status:0
   run.errors++;run.updatedAt=now
   run.state=run.page?'Partielle':'Échec'
   run.messages=[...(run.messages||[]),e instanceof ApolloError?e.message:'Erreur inattendue pendant l’appel Apollo.'].slice(0,20)
   await saveRun(pdb,run)
   return no(run.messages.at(-1),status===429?429:502,{runId:run.id,retryAfter:e?.retryAfter||null,run})
  }
  const tomb=result.items.length?new Set((await pdb.get('meta/tomb-'+kind,{type:'json'}))?.ids||[]):null
  const c=result.items.length?await mutate(pdb,kind,list=>mergeBatch(kind,list,result.items,{source:'Apollo',now,tomb})):{fetched:0}
  totals(run,c)
  run.page=a.page;run.updatedAt=now;run.totalEntries=result.totalEntries
  const more=result.items.length>0&&a.page<result.totalPages
  let nextPage=null
  if(more&&a.page<LIMITS.pages)nextPage=a.page+1
  else{
   run.state=more?'Partielle':'Terminée'
   if(more)run.messages=[...run.messages,'Limite de '+LIMITS.pages+' pages atteinte. Relance pour compléter.'].slice(0,20)
   if(!run.fetched)run.messages=[...run.messages,'Aucun élément renvoyé par Apollo.'].slice(0,20)
  }
  await saveRun(pdb,run)
  return ok({runId:run.id,nextPage,run})
 }
 if(a.action==='prImport'){
  if(!KINDS.includes(kind)||!Array.isArray(a.rows)||a.rows.length>LIMITS.batch)return no('Lot d’import invalide ('+LIMITS.batch+' lignes maximum par envoi).')
  let run=a.runId?await findRun(pdb,a.runId):null
  if(a.runId&&(!run||run.source!=='CSV'||run.kind!==kind||run.state!=='En cours'))return no('Import introuvable ou déjà terminé.',409)
  run??={id:newId(),at:now,updatedAt:now,source:'CSV',type:'Import CSV · '+label[kind],kind,state:'En cours',fetched:0,created:0,updated:0,unchanged:0,duplicates:0,errors:0,messages:[]}
  const rows=a.rows.map(r=>r&&typeof r==='object'&&!Array.isArray(r)?r:{})
  const c=rows.length?await mutate(pdb,kind,list=>mergeBatch(kind,list,rows,{source:'CSV',now,strict:true})):{fetched:0}
  totals(run,c)
  run.updatedAt=now
  if(a.final===true)run.state=run.errors&&!run.created&&!run.updated&&!run.unchanged?'Échec':run.errors?'Partielle':'Terminée'
  await saveRun(pdb,run)
  return ok({runId:run.id,run,batch:c})
 }
 if(a.action==='prUpdate'){
  if(!KINDS.includes(kind)||!Array.isArray(a.items)||!a.items.length||a.items.length>LIMITS.bulk)return no('Sélection invalide.')
  if(a.status!=null&&(!STATUSES.includes(a.status)||a.status==='Converti'))return no('Statut invalide. « Converti » est réservé à la conversion en dossier.')
  const single=a.items.length===1
  if(!single&&(a.fields!=null||a.notes!=null||a.notesRich!==undefined))return no('Modification groupée limitée au statut.')
  const fields=a.fields&&typeof a.fields==='object'&&!Array.isArray(a.fields)?Object.entries(a.fields):[]
  if(fields.some(([k,v])=>!FIELDS[kind].includes(k)||typeof v!=='string'||v.length>300))return no('Champs invalides.')
  if(a.notes!=null&&(typeof a.notes!=='string'||a.notes.length>LIMITS.notes))return no('Notes trop longues ('+LIMITS.notes+' caractères maximum).')
  if(a.notesRich!==undefined&&typeof a.notes!=='string')return no('Le texte des notes est requis.')
  let rich
  try{if(a.notesRich!==undefined)rich=validateNotesRich(a.notesRich,noteText(a.notes,LIMITS.notes),LIMITS.notes)}catch(e){return no(e.message)}
  if(a.status==null&&!fields.length&&a.notes==null)return no('Aucune modification.')
  const out=await mutate(pdb,kind,list=>{
   const byId=new Map(list.map(r=>[r.id,r])),res={updated:0,conflicts:0,revisions:{}}
   for(const {id,revision} of a.items){
    const r=byId.get(id)
    if(!r||r.deleted||revision!==(r.rev||0)){res.conflicts++;continue}
    if(a.status==='À contacter'&&registryBlocked(r)){res.blocked=(res.blocked||0)+1;continue}
    if(a.status!=null&&r.status!=='Converti')r.status=a.status
    if(a.notes!=null)setNotesRich(r,noteText(a.notes,LIMITS.notes),rich,LIMITS.notes)
    if(fields.length){
     const clean=cleanItem(kind,Object.fromEntries(fields))
     for(const [k,v] of fields){
      if(str(v)&&!clean[k]){res.invalid=k;return {...res,skipWrite:true}}
      if(clean[k])r[k]=clean[k];else delete r[k]
      r.edited={...(r.edited||{}),[k]:true}
     }
     // Réévalue les doublons potentiels après correction manuelle.
     const ix=buildIndex(kind,list.filter(x=>x!==r))
     for(const m of [...strongMatches(kind,ix,r).map(x=>x.r),...fuzzyMatches(kind,ix,r,r)])flag(r,m)
    }
    r.rev=(r.rev||0)+1;r.updatedAt=now
    res.updated++;res.revisions[id]=r.rev
   }
   return res.updated?res:{...res,skipWrite:true}
  })
  if(out.invalid)return no('Valeur invalide pour le champ '+out.invalid+'.')
  if(single&&out.blocked)return no('Opposition ou fermeture déclarée : ne pas contacter cette entreprise.',409)
  if(single&&out.conflicts)return no('Fiche modifiée entre-temps (synchronisation ou autre onglet). Actualise avant de continuer.',409)
  return ok(out)
 }
 if(a.action==='prResolve'){
  if(!KINDS.includes(kind)||!['merge','distinct'].includes(a.decision)||!localKey.test(a.id)||!localKey.test(a.target)||a.id===a.target)return no('Décision invalide.')
  const out=await mutate(pdb,kind,list=>{
   const src=list.find(r=>r.id===a.id),dst=list.find(r=>r.id===a.target)
   if(!src||!dst||src.deleted||dst.deleted||a.revision!==(src.rev||0))return {conflict:true,skipWrite:true}
   if(a.decision==='distinct'){
    src.notDup=[...new Set([...(src.notDup||[]),dst.id])];dst.notDup=[...new Set([...(dst.notDup||[]),src.id])]
    src.review=(src.review||[]).filter(x=>x!==dst.id);dst.review=(dst.review||[]).filter(x=>x!==src.id)
    src.rev=(src.rev||0)+1;dst.rev=(dst.rev||0)+1
    return {kept:[src.id,dst.id]}
   }
   if(src.leadId&&dst.leadId&&src.leadId!==dst.leadId)return {linked:true,skipWrite:true}
   if(src.registry?.siren&&dst.registry?.siren&&src.registry.siren!==dst.registry.siren)return {registryConflict:true,skipWrite:true}
   if(!mergeFollowups(dst,src))return {followConflict:true,skipWrite:true}
   if(src.registry&&(!dst.registry||registryBlocked(src)&&!registryBlocked(dst)||(!registryBlocked(dst)&&src.registry.at>dst.registry.at)))dst.registry=src.registry
   // Fusion manuelle : la fiche cible garde ses valeurs, seuls ses champs vides sont complétés.
   for(const f of FIELDS[kind])if(!dst[f]&&src[f]){dst[f]=src[f];if(src.edited?.[f])dst.edited={...(dst.edited||{}),[f]:true}}
   const ids=[src.apolloId,...(src.alias||[])].filter(x=>x&&x!==dst.apolloId)
   if(!dst.apolloId&&ids.length)dst.apolloId=ids.shift()
   dst.alias=[...new Set([...(dst.alias||[]),...ids])].slice(0,10)
   if(src.notes){const plain=noteText([dst.notes,src.notes].filter(Boolean).join('\n— Fusion —\n'),LIMITS.notes);setNotesRich(dst,plain,mergeRichNotes(dst,src,plain,LIMITS.notes),LIMITS.notes)}
   if(!dst.leadId&&src.leadId){dst.leadId=src.leadId;dst.status='Converti'}
   else if((dst.status==='Nouveau'||!dst.status)&&src.status)dst.status=src.status
   dst.sources=[...new Set([...(dst.sources||[dst.source]),...(src.sources||[src.source])])]
   dst.review=[...new Set([...(dst.review||[]),...(src.review||[])])].filter(x=>x!==src.id&&x!==dst.id)
   dst.notDup=[...new Set([...(dst.notDup||[]),...(src.notDup||[])])]
   dst.rev=(dst.rev||0)+1;dst.updatedAt=now
   list.splice(list.indexOf(src),1)
   for(const r of list)if(r.review?.includes(src.id))r.review=[...new Set(r.review.map(x=>x===src.id?dst.id:x))].filter(x=>x!==r.id)
   return {kept:[dst.id],removed:src.id}
  })
  if(out.conflict)return no('Fiches modifiées entre-temps. Actualise avant de décider.',409)
  if(out.linked)return no('Les deux fiches sont liées à des dossiers différents. Fusion refusée.',409)
  if(out.registryConflict)return no('Les fiches ont des SIREN vérifiés différents. Fusion refusée.',409)
  if(out.followConflict)return no('Deux actions distinctes sont planifiées ou le journal est plein. Fusion refusée pour conserver le suivi.',409)
  return ok(out)
 }
 if(a.action==='prConvert'){
  if(a.confirm!==true||!localKey.test(a.id))return no('Confirmation requise.')
  const {list}=await read(pdb,'contacts')
  const p=list.find(r=>r.id===a.id)
  if(!p)return no('Prospect introuvable.',404)
  if(p.deleted)return no('Prospect dans la corbeille. Restaure-le avant de le convertir.',409)
  if(a.revision!==(p.rev||0))return no('Fiche modifiée entre-temps. Actualise avant de convertir.',409)
  if(p.leadId)return no('Prospect déjà converti.',409,{leadId:p.leadId})
  if(a.mode!=='link'&&registryBlocked(p))return no('Prospect exclu de la prospection selon l’Annuaire. Création d’un dossier de prospection bloquée.',409)
  const name=str(fullName(p)),email=normEmail(p.email)
  if(a.mode!=='link'&&(!name||!email))return no('Le CRM exige un nom et une adresse e-mail valide. Complète la fiche avant de convertir.')
  let leadId
  if(a.mode==='link'){
   const target=leadKey.test(a.leadId)?await sales.get('lead/'+a.leadId,{type:'json'}):null
   if(!target||target.deleted||target.stage==='Test')return no('Dossier introuvable ou dans la corbeille.',404)
   leadId=a.leadId
  }else{
   const existing=(await leads()).filter(r=>r.stage!=='Test'&&!r.deleted&&normEmail(r.email)===email)
   if(existing.length>1)return no('Plusieurs dossiers correspondent. Sélectionne celui à associer.',409,{duplicate:true})
   if(existing.length)return no('Un dossier existe déjà avec cette adresse e-mail.',409,{duplicate:true,leadId:existing[0].id,leadName:existing[0].name||existing[0].email})
   // Identifiant déterministe : un double clic ou une nouvelle tentative ne crée pas de second dossier.
   leadId=createHash('sha256').update('cdb-prospect:'+p.id).digest('hex')
   const answers=[...SOCIAL_FIELDS.map(f=>[{instagram:'Instagram',facebook:'Facebook',tiktok:'TikTok',youtube:'YouTube',x:'X (Twitter)',threads:'Threads',pinterest:'Pinterest',whatsapp:'WhatsApp'}[f],p[f]]),['Fonction',p.title],['Secteur',p.industry],['Taille de l’entreprise',p.size],['Site internet',p.website],['LinkedIn',p.linkedin],['Ville',p.city],['Pays',p.country]].filter(([,v])=>v)
   const origin=(p.sources||[p.source]).join(' + ')
   const lead={id:leadId,name,email,form:'Saisie manuelle',company:str(p.company),phone:str(p.phone,50),service:'',source:'Prospection directe',initialPriority:'À qualifier',qualification:'',priority:'À qualifier',answers,score:null,created:now,stage:'Nouveau',due:null,notes:noteText(p.notes,6000),sent:[],revision:1,prospect:{id:p.id,source:origin,apolloId:p.apolloId||null},history:[{at:now,text:'Créé depuis Prospection · '+origin}]}
   if(p.notesRich){try{const rich=validateNotesRich(p.notesRich,lead.notes,6000);if(rich)lead.notesRich=rich}catch{}}
   if(p.registry)lead.registry=p.registry
   const saved=await sales.setJSON('lead/'+leadId,lead,{onlyIfNew:true})
   if(!saved?.modified){
    const prior=await sales.get('lead/'+leadId,{type:'json'})
    if(prior?.prospect?.id!==p.id)return no('Conversion non confirmée.',409)
   }
  }
  const out=await mutate(pdb,'contacts',l=>{
   const r=l.find(x=>x.id===p.id)
   if(!r)return {missing:true,skipWrite:true}
   if(r.deleted||r.leadId||(r.rev||0)!==a.revision||l.some(other=>!other.deleted&&other.leadId===leadId))return {conflict:true,skipWrite:true}
   r.leadId=leadId;r.status='Converti';r.convertedAt=now;r.rev=(r.rev||0)+1;r.updatedAt=now
   return {rev:r.rev}
  })
  if(out.conflict)return no('Dossier déjà associé ou fiche modifiée. Actualise les contacts.',409)
  if(out.missing)return no('Prospect supprimé pendant la conversion. Le dossier CRM a été créé.',409,{leadId})
  return ok({leadId,revision:out.rev})
 }
 return no('Action inconnue.',400)
}
