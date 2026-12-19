// Client SignWell minimal, côté serveur uniquement. Endpoints vérifiés dans la documentation officielle
// (developers.signwell.com, consultée le 2026-12-19) :
//  POST   /api/v1/documents                   création (draft, test_mode, files[], recipients[], metadata…)
//  GET    /api/v1/documents/{id}              lecture du statut
//  POST   /api/v1/documents/{id}/send         envoi d'un brouillon (test_mode ne se propage pas : à repréciser)
//  POST   /api/v1/documents/{id}/remind       relance des signataires
//  POST   /api/v1/documents/{id}/cancel       annulation (Sent, Viewed, Pending, Bounced, Expired)
//  GET    /api/v1/documents/{id}/completed_pdf PDF signé (audit_page=true : page d'audit incluse)
//  GET    /api/v1/me                          compte et espace (aucun compteur de quota documenté)
// La clé n'est jamais renvoyée, journalisée ni placée dans le corps d'une requête.
export const SIGNWELL_BASE='https://www.signwell.com/api/v1'
export const STATUSES=['Draft','Created','Sending','Sent','Pending','Viewed','Completed','Manually completed','Declined','Canceled','Bounced','Blocked','Error','Expired']
export const CANCELLABLE=['Sent','Viewed','Pending','Bounced','Expired']
export const REMINDABLE=['Sent','Viewed','Pending']
export const FINAL=['Completed','Manually completed','Declined','Canceled','Expired']

export class SignWellError extends Error{
 // uncertain : la requête a pu être exécutée chez SignWell (délai dépassé, 5xx, coupure réseau).
 constructor(status,message,uncertain=false){super(message);this.status=status;this.uncertain=uncertain}
}
export function signwellMessage(status){
 if(status===-1)return 'SIGNWELL_API_KEY absente : connexion SignWell non configurée.'
 if(status===401)return 'Clé SignWell refusée (HTTP 401). Vérifie SIGNWELL_API_KEY dans Netlify.'
 if(status===403)return 'Accès refusé par SignWell (HTTP 403). Fonction non incluse dans l’offre ou droit manquant.'
 if(status===404)return 'Document introuvable chez SignWell (HTTP 404).'
 if(status===409)return 'Document pas encore prêt chez SignWell (HTTP 409). Réessaie dans un instant.'
 if(status===422)return 'Requête refusée par SignWell (HTTP 422). Vérifie les documents et signataires.'
 if(status===429)return 'Limite de requêtes SignWell atteinte (HTTP 429). Réessaie dans une minute.'
 if(status>=500)return 'SignWell indisponible (HTTP '+status+'). État incertain : vérifie avant toute nouvelle tentative.'
 if(status===0)return 'SignWell n’a pas répondu dans le délai imparti. État incertain : vérifie avant toute nouvelle tentative.'
 return 'Réponse SignWell inattendue (HTTP '+status+').'
}
// Ne conserver ni texte fournisseur, ni valeurs des champs, ni identifiants client.
async function draftDiagnostic(res,test){
 const prefix='Brouillon '+(test?'TEST':'réel')+' · POST /documents · HTTP '+res.status
 const fallback=res.status===401?'Authentification refusée pour cette opération.':res.status===403?'Accès refusé pour cette opération.':signwellMessage(res.status)
 const reasons=[
  [/invalid.api.key|api.key.is.invalid/i,'Clé API indiquée comme invalide'],
  [/missing.api.key|api.key.is.missing/i,'Clé API signalée absente'],
  [/not.verified|verify.your.email|unverified/i,'Vérification du compte requise'],
  [/payment.required|billing|subscription|upgrade.your.plan/i,'Restriction liée à la facturation ou à l’offre'],
  [/permission|forbidden|not.authorized|unauthorized/i,'Autorisation refusée'],
  [/quota|limit.exceeded/i,'Limite atteinte'],
  [/required|missing|blank/i,'Champ obligatoire manquant'],
  [/invalid/i,'Valeur invalide']
 ]
 const fields=new Set(), hints=new Set()
 // Noms des paramètres envoyés par le CRM (documentation SignWell « Create Document ») : seuls eux peuvent être cités.
 // « message » en est exclu : c'est aussi la clé où SignWell écrit son texte d'erreur (faux signal).
 const allowed=['recipients','email','name','files','file_base64','file_url','fields','test_mode','draft','with_signature_page','text_tags','apply_signing_order','reminders','subject','metadata','id']
 function visit(v,depth=0){
  if(depth>6)return
  if(typeof v==='string'){
   const hint=reasons.find(([pattern])=>pattern.test(v))
   if(hint)hints.add(hint[1])
  }else if(v&&typeof v==='object'){
   for(const [k,value] of Object.entries(v).slice(0,30)){
    for(const part of k.split(/[^a-z_]+/))if(allowed.includes(part))fields.add(part)
    visit(value,depth+1)
   }
  }
 }
 const reader=res.body?.getReader?.()
 try{
  if(reader && res.status<500){
   let size=0,raw=''
   const decoder=new TextDecoder()
   while(true){
    const {done,value}=await reader.read()
    if(done){visit(JSON.parse(raw+decoder.decode()));break}
    if((size+=value.length)>16384)break
    raw+=decoder.decode(value,{stream:true})
   }
  }
 }catch{}finally{await reader?.cancel().catch(()=>{})}
 const detail=[...hints].slice(0,2).join(' · ')||fallback
 return [prefix,detail,fields.size?'Champs '+[...fields].slice(0,4).join(', '):'',new Date().toISOString()].filter(Boolean).join(' · ')
}

// write : une requête POST qui crée ou modifie quelque chose chez SignWell. Pour elle, toute réponse
// autre qu'un refus explicite 4xx est traitée comme incertaine.
export async function signwell(path,{method='GET',body,query,binary=false,key=process.env.SIGNWELL_API_KEY,fetchImpl=fetch,timeout=20000}={}){
 if(!key)throw new SignWellError(-1,signwellMessage(-1))
 const write=method!=='GET'
 const url=SIGNWELL_BASE+path+(query?'?'+new URLSearchParams(query):'')
 let res
 try{
  res=await fetchImpl(url,{method,redirect:'error',signal:AbortSignal.timeout(timeout),headers:{'X-Api-Key':key,Accept:binary?'application/pdf':'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})})
 }catch{throw new SignWellError(0,signwellMessage(0),write)}
 if(!res.ok){
  if(method==='POST'&&path==='/documents'&&body?.draft===true){
   throw new SignWellError(res.status,await draftDiagnostic(res,body.test_mode),res.status>=500)
  }
  await res.body?.cancel?.().catch(()=>{})
  throw new SignWellError(res.status,signwellMessage(res.status),write&&res.status>=500)
 }
 if(res.status===204)return null
 try{
  if(binary)return Buffer.from(await res.arrayBuffer())
  return await res.json()
 }catch{throw new SignWellError(res.status,'Réponse SignWell illisible. État incertain : vérifie avant toute nouvelle tentative.',write)}
}
// Extrait uniquement les champs utiles d'un document SignWell (aucune réponse brute stockée).
export function pickDocument(x){
 if(!x||typeof x!=='object')return null
 const s=v=>v==null?'':String(v).slice(0,300)
 return {
  id:s(x.id),status:STATUSES.includes(x.status)?x.status:s(x.status)||'Inconnu',
  testMode:x.test_mode===true,
  metadata:x.metadata&&typeof x.metadata==='object'?{cdb_envelope:s(x.metadata.cdb_envelope),cdb_lead:s(x.metadata.cdb_lead)}:{},
  recipients:Array.isArray(x.recipients)?x.recipients.slice(0,10).map(r=>({id:s(r.id),email:s(r.email),status:s(r.status),signedAt:s(r.signed_at||r.completed_at)})):[],
  updated:s(x.updated_at),completed:s(x.completed_at)
 }
}
export const signwellApi={
 me:o=>signwell('/me',o),
 create:(body,o)=>signwell('/documents',{...o,method:'POST',body}),
 get:(id,o)=>signwell('/documents/'+encodeURIComponent(id),o),
 send:(id,body,o)=>signwell('/documents/'+encodeURIComponent(id)+'/send',{...o,method:'POST',body}),
 remind:(id,o)=>signwell('/documents/'+encodeURIComponent(id)+'/remind',{...o,method:'POST',body:{}}),
 cancel:(id,reason,o)=>signwell('/documents/'+encodeURIComponent(id)+'/cancel',{...o,method:'POST',body:reason?{reason}:{}}),
 completedPdf:(id,o)=>signwell('/documents/'+encodeURIComponent(id)+'/completed_pdf',{...o,binary:true,query:{audit_page:'true'}})
}
