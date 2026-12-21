import {legalSettings,validIdentifier,recovery} from './finance-legal.mjs'
import {randomUUID,createHash} from 'node:crypto'
import {rights,schedule,sum,gate} from './finance-policy.mjs'
const key='finance/v1/ledger'
export const day=n=>new Date(n).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})
export const blank=()=>({version:0,jobs:{},docs:[],flows:[],flags:{},audit:[],series:{}})
const names={full:'Facture intégrale',advance:'Facture d’acompte',balance:'Facture finale',credit:'Avoir',delivery:'Bon de livraison',accept:'PV de recette'}
const prefixes={full:'FAC',advance:'FAC',balance:'FAC',credit:'AVR',delivery:'BL',accept:'PV'}
const methods=['Autre autorisé','Lien Revolut','Stripe','Virement Revolut']
export class FinanceError extends Error{}
const check=(condition,msg)=>{if(!condition)throw new FinanceError(msg)}
function field(s,n=140){
 check(typeof s==='string'&&s.trim()&&s.length<=n&&!/[\x00-\x1f]/.test(s),'Référence ou information manquante ou invalide.')
 return s.trim()
}
const validDate=(s,today)=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&s<=today
const invoice=d=>['full','advance','balance'].includes(d.kind)
const gross=t=>t.type==='confirmed'?t.cents:t.type==='refund'?-t.cents:0
export function info(b,d,today){
 const paid=d.ref?sum(b.flows.filter(t=>t.invoice===d.ref),gross):0
 const credit=d.ref?sum(b.docs.filter(x=>x.ref&&x.parent===d.ref&&x.kind==='credit'),x=>x.cents):0
 const due=invoice(d)&&d.ref?d.cents-credit-paid:0
 const flags=b.flags[d.ref]||{}
 const disputed=flags.dispute||b.flows.some(t=>t.invoice===d.ref&&t.type==='dispute'&&!b.flows.some(u=>u.parent===t.id&&u.type==='resolved'))
 const status=!d.ref?d.review?'À valider':'Brouillon':!invoice(d)?flags.sent?'Envoyée':'Émise':disputed?'Contestée':credit===d.cents?'Rectifiée par avoir':due<=0?'Réglée':paid>0?'Partiellement réglée':today>(d.dueDate||d.date)?'Échue et non réglée':flags.sent?'En attente de règlement':'Émise'
 return {...d,paid,credit,due,status,pdp:flags.pdp,sent:flags.sent,late:due>0&&today>(d.dueDate||d.date)}
}
function number(b,kind,today){
 check(!b.last||today>=b.last,'Chronologie invalide.')
 const series=prefixes[kind]+'-'+today.slice(0,4)
 const n=(b.series[series]||0)+1
 const ref=series+'-'+String(n).padStart(4,'0')
 check(!b.docs.some(x=>x.ref===ref),'Numéro déjà utilisé.')
 b.series[series]=n;b.last=today
 return ref
}
export function change(b,a,r,now,source){
 const id=r.id,today=day(now),event=randomUUID()
 check(!r.deleted&&!r.archived&&['Signé','Terminé'].includes(r.stage)&&a.confirm===true,'Vérifie les signatures, le dossier et la confirmation.')
 let job=b.jobs[id],d=b.docs.find(x=>x.id===a.doc&&x.job===id)
 const old=rights(b,id),messages=[]
 function draft(kind,cents,parent='',reason=''){
  const x={id:randomUUID(),job:id,kind,cents,parent,reason,created:today}
  b.docs.push(x);return x
 }
 if(a.op==='bind'){
  check(!job&&source?.kind==='Contrat'&&source.parent&&source.ref===a.contract&&source.parent===a.quote,'Contrat et devis liés requis.')
  check(!Object.values(b.jobs).some(j=>j.contract===source.ref||j.quote===source.parent),'Devis ou contrat déjà rapproché.')
  check(!source.monthly&&source.lines?.length&&!source.lines.some(l=>l.rate[6])&&!Object.keys(r.payments||{}).length,'Récurrence, commission ou paiement historique à rapprocher séparément.')
  check(validDate(a.date,today)&&a.date>=source.date,'Date de double signature invalide.')
  check(a.customerType==='Pro'||a.customerType==='Particulier','Type de client requis.')
  const siren=String(a.siren??r.registry?.siren??'').replace(/\s/g,'')
  check(a.customerType!=='Pro'||validIdentifier(siren),'SIREN professionnel français invalide. Vérifie les neuf chiffres.')
  check([source.client,source.address].every(s=>typeof s==='string'&&s.trim()),'Nom et adresse du client requis.')
  const billingAddress=a.billingAddress?field(a.billingAddress,400):''
  let parts
  try{parts=schedule(source)}catch(e){throw new FinanceError(e.message)}
  check(!/\b(?:30|60|90)\s*(?:j(?:ours?)?|days?)\b/i.test([source.terms,source.clauses].join(' ')),'Échéancier historique incompatible. Vérifier le contrat.')
  job=b.jobs[id]={parts,total:source.net,quote:source.parent,contract:source.ref,client:source.client,service:r.service||source.lines[0].label||source.lines[0].rate[1],proof:field(a.proof),signed:a.date,customerType:a.customerType,billingAddress,siren:a.customerType==='Pro'?siren:'',order:a.order?field(a.order):'',source}
  d=draft(parts.length===2?'advance':'full',parts[0])
  messages.push('Devis et contrat signés')
 }else{
  check(job,'Confirme les deux signatures.')
  if(a.op==='finish'){
   check(old.start&&!job.finished,'Premier règlement requis ou projet déjà finalisé.')
   check(!b.docs.some(x=>x.job===id&&x.kind==='credit'&&!x.ref),'Vérifie l’avoir en cours.')
   job.finished=today
   if(job.parts.length===2){
    d=draft('balance',job.parts[1],b.docs.find(x=>x.job===id&&x.kind==='advance'&&x.ref)?.ref)
    check(d.parent,'Acompte introuvable.')
    messages.push('Solde attendu')
   }
  }else if(a.op==='delivery'||a.op==='accept'){
   check(old.deliver&&!b.docs.some(x=>x.job===id&&x.kind===a.op),'Livraison bloquée ou document déjà créé.')
   d=draft(a.op,0,'',field(a.reason,800))
  }else{
   check(d,'Document introuvable.')
   if(a.op==='review'){
    check(!d.ref&&!d.review,'Déjà validé.')
    d.review=true;messages.push(invoice(d)?'Facture prête à être émise':'Document à valider')
   }else if(a.op==='issue'){
    check(d.review&&!d.ref,'Validation préalable requise.')
    if(['delivery','accept'].includes(d.kind))check(old.deliver,'Livraison bloquée.')
    if(d.kind==='balance')check(old.start&&old.paid===job.parts[0],'Acompte à contrôler.')
    if(d.kind==='credit')check(!b.docs.some(x=>x.kind==='balance'&&x.job===id&&x.parent===d.parent&&(!x.ref||info(b,x,today).credit!==x.cents)),'Corriger la facture finale en priorité.')
    d.ref=number(b,d.kind,today);d.date=today
    if(invoice(d))d.dueDate=d.kind==='balance'?job.finished:job.signed
    messages.push(names[d.kind]+' · émission')
   }else{
    check(d.ref,'Émission préalable requise.')
    const state=info(b,d,today)
    if(a.op==='sent'&&['delivery','accept'].includes(d.kind))check(old.deliver,'Livraison bloquée.')
    const flags=b.flags[d.ref]??={}
    if(a.op==='sent'){
     check(!flags.sent&&!flags.pdp,'Envoi déjà enregistré.')
     flags.sent=now;flags.evidence=field(a.proof)
     messages.push(invoice(d)?'Facture envoyée':'Document envoyé')
    }else if(a.op==='credit'){
     check(invoice(d)&&Number.isSafeInteger(a.cents)&&a.cents>0&&a.cents<=d.cents-state.credit&&!b.docs.some(x=>x.parent===d.ref&&(!x.ref||x.kind==='balance'&&info(b,x,today).credit!==x.cents)),'Montant ou référence de l’avoir à contrôler.')
     d=draft('credit',a.cents,d.ref,field(a.reason,500))
    }else{
     check(invoice(d)&&['confirmed','failed','refund','dispute','resolved'].includes(a.op),'Opération inconnue.')
     check(validDate(a.date,today)&&a.date>=job.signed&&methods.includes(a.method)&&a.currency==='EUR','Vérifie la date, le moyen et la devise.')
     const bank=field(a.bank).normalize('NFKC').toUpperCase()
     check(!b.flows.some(t=>t.bank===bank),'Transaction déjà enregistrée.')
     const {cents,fee}=a
     if(d.kind==='balance')check(a.date>=job.finished,'Le solde ne peut précéder la finalisation.')
     check(Number.isSafeInteger(cents)&&cents>0&&cents<=d.cents&&Number.isSafeInteger(fee)&&fee>=0&&fee<=cents,'Montant ou frais incorrects.')
     if(a.method==='Autre autorisé')check(a.proof,'Justificatif requis pour ce moyen.')
     if(a.op==='confirmed')check(cents<=state.due&&state.status!=='Contestée','Encaissement supérieur au reste dû ou contesté.')
     if(['refund','dispute','resolved'].includes(a.op)){
      const p=b.flows.find(t=>t.id===a.parent&&t.invoice===d.ref)
      check(p&&p.type===(a.op==='resolved'?'dispute':'confirmed')&&a.date>=p.date&&p.method===a.method,'Opération initiale requise.')
      const linked=b.flows.filter(t=>t.parent===p.id)
      if(a.op==='refund')check(cents<=p.cents-sum(linked.filter(t=>t.type==='refund'),t=>t.cents),'Remboursement excessif.')
      else check(!linked.some(t=>t.type===a.op)&&cents===p.cents,'Contestation déjà traitée ou montant incorrect.')
     }
     const net=a.op==='confirmed'?cents-fee:a.op==='refund'?-cents-fee:-fee
     b.flows.push({id:event,invoice:d.ref,job:id,client:job.client,currency:'EUR',type:a.op,method:a.method,date:a.date,cents,fee,net,bank,parent:['refund','dispute','resolved'].includes(a.op)?a.parent:null,proof:a.proof?field(a.proof,300):'',at:now})
     messages.push({confirmed:d.kind==='advance'?'Acompte encaissé':'Paiement confirmé',failed:'Paiement échoué',refund:'Remboursement effectué',dispute:'Paiement contesté',resolved:'Contestation levée'}[a.op])
    }
   }
  }
 }
 const access=rights(b,id)
 if(access.start&&!old.start)messages.push('Projet autorisé à démarrer')
 if(access.deliver&&!old.deliver)messages.push('Projet autorisé à être livré')
 b.version++
 const slack=messages.map((text,i)=>({key:event+'-'+i,text:'Finance · '+text+' · '+(d?.ref||job.contract)}))
 b.audit.push({id:event,at:now,job:id,op:a.op,doc:d?.id,messages,slack})
 return d
}
const digest=s=>createHash('sha256').update(s).digest('hex')
const eur=n=>(n/100).toFixed(2).replace('.',',')+' €'
export function documentData(b,d,today,terms){
 const job=b.jobs[d.job],q=job.source,parent=b.docs.find(x=>x.ref===d.parent)
 const record=['delivery','accept'].includes(d.kind)
 const reason=d.reason||''
 const pro=job.customerType==='Pro'
 const dueDate=d.dueDate||(d.kind==='balance'?job.finished:job.signed)
 const notes=[job.contract+' · '+job.quote,'Signature : '+job.signed,
  'Opération : prestation de services · '+job.service,
  job.billingAddress?'Adresse de facturation : '+job.billingAddress:'',
  pro?'SIREN client : '+job.siren:'',job.order?'Bon de commande : '+job.order:'',
  d.parent?'Référence initiale : '+d.parent+' du '+parent.date:'',
  d.kind==='balance'?'Acompte encaissé à déduire : '+eur(job.parts[0]):'',
  d.kind==='credit'?'Motif : '+reason:'',
  job.finished?'Finalisation : '+job.finished:'Prestation à réaliser selon le contrat signé.']
 const conditions=record?[reason,'Observations et réserves : ______________________________','Date et signature du client : _____________________________']:
 d.kind==='credit'?['Correction de la facture référencée. Cet avoir ne constate pas un remboursement.']:
 ['Exigible au comptant le '+dueDate+'.',terms.payment,terms.discount,pro?terms.penalty:'',pro?recovery:'']
 return {...q,lang:'FR',kind:names[d.kind],ref:d.ref||'BROUILLON',date:d.date||today,finance:{...d,record,dueDate},
  invoice:true,scope:notes.filter(Boolean).join('\n'),terms:conditions.filter(Boolean).join('\n'),clauses:'',type:'',parent:'',lines:record?[]:d.kind==='credit'?[{label:reason,qty:1,sub:d.cents,price:d.cents/100,rate:[]}]:q.lines,
  rebate:d.kind==='credit'?0:q.rebate,net:d.kind==='credit'?d.cents:q.net}
}
export async function finance(db,a,now,pdf,session){
 const entry=await db.getWithMetadata(key,{type:'json'}),b=entry?.data||blank()
 const today=day(now),{ready,terms,seller,checks}=legalSettings()
 if(a.op==='list')return {ready,terms,seller,checks,today,version:b.version,jobs:Object.fromEntries(Object.entries(b.jobs).map(([id,{source,proof,...j}])=>[id,{...j,...rights(b,id)}])),docs:b.docs.map(d=>info(b,d,today)),flows:b.flows,audit:b.audit}
 if(a.op==='pdf'){
  const d=b.docs.find(x=>x.id===a.doc)
  check(d,'Document introuvable.')
  if(!d.ref)return {pdf:pdf(documentData(b,d,today,terms))}
  const data=await db.get('finance/pdf/'+d.hash)
  check(data&&digest(data)===d.hash,'Archive indisponible ou altérée.')
  return {pdf:data}
 }
 check(ready||a.op==='preview','Émission et écritures désactivées. Valider le profil fiscal et les séquences.')
 check(a.version===b.version,'Registre modifié. Actualise la vue.')
 check(/^[a-f0-9]{64}$/.test(a.id),'Identifiant incorrect.')
 const leadKey='lead/'+a.id,lead=await db.getWithMetadata(leadKey,{type:'json'}),r=lead?.data
 check(r&&r.id===a.id&&(r.revision||0)===a.revision,'Actualise le dossier.')
 let source
 const preview=a.op==='preview'
 if(preview)a={...a,op:'bind'}
 if(a.op==='bind'){
  const meta=r.docs?.find(x=>x.kind==='Contrat'),quote=r.docs?.find(x=>x.kind==='Devis')
  check(meta&&quote&&quote.ref===a.quote&&meta.ref===a.contract,'Versions obsolètes.')
  source=(await db.get('doc/'+r.id+'/'+meta.key,{type:'json'}))?.doc
  if(r.signature?.mode==='live'&&r.signature.status==='Completed'){
   const env=await db.get('sw/env/'+r.signature.env,{type:'json'})
   if(env?.mode==='live'&&env.lead===r.id&&env.remote?.status==='Completed'&&env.signedAt&&[meta,quote].every(m=>env.docs.some(v=>v.source==='crm'&&v.key===m.key&&v.ref===m.ref))){
    a={...a,proof:'SignWell '+env.id,date:day(env.signedAt)}
   }
  }
 }
 const d=change(b,a,r,now,source)
 if(preview)return {pdf:pdf(documentData(b,d,today,terms))}
 b.audit.at(-1).actor=digest(session).slice(0,16)
 if(a.op==='issue'){
  const encoded=pdf(documentData(b,d,today,terms))
  d.hash=digest(encoded)
  await db.set('finance/pdf/'+d.hash,encoded,{onlyIfNew:true})
 }
 check(Buffer.byteLength(JSON.stringify(b))<3500000,'Registre à migrer avant nouvelle écriture.')
 // Réserve la fiche avant publication pour invalider toute modification concurrente.
 const leadWrite=await db.setJSON(leadKey,{...r,financeLocked:true,financeEvent:b.audit.at(-1).id,revision:(r.revision||0)+1},{onlyIfMatch:lead.etag})
 check(leadWrite.modified,'Dossier modifié. Recharge.')
 const result=await db.setJSON(key,b,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true})
 check(result.modified,'Conflit de registre. Recharge avant toute nouvelle validation.')
 return {ok:true}
}
export async function guard(db,r,a){
 const b=r.financeLocked?await db.get(key,{type:'json'}):null
 if(r.financeLocked&&!b?.audit.some(e=>e.id===r.financeEvent&&e.job===r.id))throw Error('Dossier financier en cours de rapprochement. Actualise avant de continuer.')
 const access=b?rights(b,r.id):{}
 gate(r,a,access)
 if(r.financeLocked&&(a.action==='generate'||a.action==='approve'||a.action==='save'&&(!['Signé','Terminé'].includes(a.stage)||a.amount!==r.amount)))throw Error('Dossier financier verrouillé. Vérifie le contrat et le montant.')
}

// Projection en lecture seule. Ne jamais copier le registre dans les fiches.
export async function financeRows(db,rows){
 if(!rows.some(r=>r.financeLocked))return rows
 const b=await db.get(key,{type:'json'})
 if(!b)return rows
 return rows.map(r=>{
  if(!r.financeLocked||!b.jobs[r.id]||!b.audit.some(e=>e.id===r.financeEvent&&e.job===r.id))return r
  const receipts=b.flows.filter(t=>t.job===r.id&&gross(t)).map(t=>({date:t.date,cents:gross(t)}))
  return {...r,finance:{...rights(b,r.id),receipts,total:b.jobs[r.id].total}}
 })
}

// Séries commerciales indépendantes. Les anciennes références à suffixe V restent intactes.
export async function commercialNumber(db,prefix,date,preview){
 check(['DEV','CTR'].includes(prefix),'Série inconnue.')
 const series=prefix+'-'+date.slice(0,4)
 if(preview)return series+'-APERÇU'
 const path='finance/commercial/'+series
 for(let retry=0;retry<5;retry++){
  const entry=await db.getWithMetadata(path,{type:'json'})
  const next=(entry?.data?.last||0)+1
  const result=await db.setJSON(path,{last:next},entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true})
  if(result.modified)return series+'-'+String(next).padStart(4,'0')
 }
 throw new FinanceError('Numérotation en cours. Actualise le dossier.')
}
